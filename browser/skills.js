// Nova's skills, Claude-style: a folder per skill with a SKILL.md (a short header, then instructions). Her prompt lists every
// skill's name and description; she reads a skill's instructions only when she decides she needs it. Built-in skills ship in
// browser/skills; the ones she or the user makes live in userData/skills. Nothing loads from anywhere else.
// Header: `name:`, `description:`, `examples:` and `triggers:` (both lists of "- " lines), and for the shelf on nova://skills
// `category:` (apps, self, learn, browser), `sees:` (what it can look at, one line) and `needs:` (avatar, app). Triggers are suggestions shown on
// nova://skills (off until the user turns them on): "every 15m", "every 2h", "daily 08:00", "startup", "site example.com", "download".
import fs from 'node:fs';
import path from 'node:path';

export const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const WHEN = /^(every \d{1,4}[mh]|daily ([01]\d|2[0-3]):[0-5]\d|startup|download|site [a-z0-9.-]+\.[a-z]{2,})$/;

const CATEGORIES = ['apps', 'self', 'learn', 'browser'], NEEDS = ['avatar', 'app'];

export function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(text));
  if (!m) return null;
  const head = {};
  let list = null;
  for (const line of m[1].split(/\r?\n/)) {
    const item = /^\s*-\s+(.+)$/.exec(line), kv = /^([a-z]+):\s*(.*)$/.exec(line);
    if (item && list) head[list].push(item[1].trim());
    else if (kv) { list = kv[2] ? null : kv[1]; head[kv[1]] = kv[2] ? kv[2].trim() : []; }
  }
  if (!NAME.test(head.name || '') || typeof head.description !== 'string' || !head.description) return null;
  return {
    name: head.name, description: head.description.slice(0, 400),
    examples: [].concat(head.examples || []).slice(0, 6), triggers: [].concat(head.triggers || []).filter(t => WHEN.test(t)).slice(0, 4),
    category: CATEGORIES.includes(head.category) ? head.category : 'browser', sees: typeof head.sees === 'string' ? head.sees.slice(0, 200) : '',
    needs: [].concat(head.needs || []).filter(n => NEEDS.includes(n)), body: m[2].trim(),
  };
}

// off(): the names the user took away on nova://skills. They cost her prompt nothing and she can't load them
export function make(dirs, off = () => []) {
  const [builtIn, own] = dirs;
  const read = (dir, origin) => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return []; }
    return names.flatMap(n => {
      try { const s = parse(fs.readFileSync(path.join(dir, n, 'SKILL.md'), 'utf8')); return s && s.name === n ? [{ ...s, origin }] : []; } catch { return []; }
    });
  };
  // read fresh every time: a skill made a moment ago shows up on her next step, no restart
  const list = () => { const own_ = read(own, 'made'); return [...read(builtIn, 'built-in').filter(s => !own_.some(o => o.name === s.name)), ...own_]; };
  const isOff = name => [].concat(off() || []).includes(name);
  return {
    list: () => list().filter(s => !isOff(s.name)).map(({ body, ...s }) => s),
    all: () => list().map(({ body, ...s }) => ({ ...s, off: isOff(s.name) })),
    get: name => list().find(s => s.name === name && !isOff(name)) || null,
    // only through her "skill save" step, which the user confirms: exec can't write here
    save({ name, description, body, examples = [], triggers = [] }) {
      if (!NAME.test(name || '')) return { ok: false, error: 'a skill name is lowercase letters, digits and dashes, e.g. morning-news' };
      if (!description || !body) return { ok: false, error: 'a skill needs a description (what it does and when to use it) and a body (the instructions)' };
      if (list().some(s => s.name === name && s.origin === 'built-in')) return { ok: false, error: `${name} is a built-in skill; pick another name` };
      const line = s => String(s).replace(/[\r\n]+/g, ' ').trim();
      const md = `---\nname: ${name}\ndescription: ${line(description)}\n${[].concat(examples).length ? `examples:\n${[].concat(examples).map(e => `  - ${line(e)}`).join('\n')}\n` : ''}${[].concat(triggers).filter(t => WHEN.test(t)).length ? `triggers:\n${[].concat(triggers).filter(t => WHEN.test(t)).map(t => `  - ${t}`).join('\n')}\n` : ''}---\n${String(body).trim()}\n`;
      if (!parse(md)) return { ok: false, error: 'that skill could not be read back' };
      fs.mkdirSync(path.join(own, name), { recursive: true });
      fs.writeFileSync(path.join(own, name, 'SKILL.md'), md);
      return { ok: true, did: `saved the skill ${name}` };
    },
    remove(name) {
      if (!NAME.test(name || '') || !fs.existsSync(path.join(own, name, 'SKILL.md'))) return { ok: false, error: `there is no skill called ${name} that you or the user made (built-in skills can't be removed)` };
      fs.rmSync(path.join(own, name), { recursive: true, force: true });
      return { ok: true, did: `removed the skill ${name}` };
    },
    dir: own,
  };
}
