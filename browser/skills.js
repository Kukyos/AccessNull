// Nova's skills, Claude-style: a folder per skill with a SKILL.md (a short header, then instructions). Her prompt lists every
// skill's name and description; she reads a skill's instructions only when she decides she needs it. Built-in skills ship in
// browser/skills; the ones she or the user makes live in userData/skills. Nothing loads from anywhere else.
// Header: `name:`, `description:`, `examples:` and `triggers:` (both lists of "- " lines), and for the shelf on nova://skills
// `category:` (apps, self, learn, browser), `sees:` (what it can look at, one line) and `needs:` (avatar, app). Triggers are suggestions shown on
// nova://skills (off until the user turns them on): "every 15m", "every 2h", "daily 08:00", "weekdays 09:00", "weekends 10:00", "startup", "site example.com", "download".
import fs from 'node:fs';
import path from 'node:path';

export const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const WHEN = /^(every \d{1,4}[mh]|(?:daily|weekdays|weekends) ([01]\d|2[0-3]):[0-5]\d|startup|download|site [a-z0-9.-]+\.[a-z]{2,})$/;

// a skill is only words, so one the user or she made can see whatever she can see while following them
const MADE_SEES = 'The pages she opens while she follows it, and what you tell her.';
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

// "My morning news" -> my-morning-news, for a skill the user writes by hand
export const slug = t => String(t || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
const MAX_BODY = 8000; // characters
// hidden characters (text direction, control codes, tags) could carry words the user never hears or sees. The two joiners stay: Indian scripts need them
const bare = t => String(t ?? '').replace(/\r\n?/g, '\n').replace(/[\p{Cf}--[\u200c\u200d]]|[\p{Co}\p{Cs}\p{Cn}\ufe00-\ufe0e\u{e0100}-\u{e01ef}]|[\p{Cc}--[\n\t]]/gv, '');
const line = t => bare(t).replace(/\s+/g, ' ').trim();
function cleaned({ name, description, body, examples, triggers } = {}, have) {
  const s = { name: String(name || ''), description: line(description).slice(0, 400), body: bare(body).trim(),
    examples: [].concat(examples ?? []).map(e => line(e).slice(0, 120)).filter(Boolean).slice(0, 6), triggers: [...new Set([].concat(triggers ?? []).map(line).filter(t => WHEN.test(t)))].slice(0, 4) };
  if (!NAME.test(s.name)) return { ok: false, error: 'a skill name is lowercase letters, digits and dashes, e.g. morning-news' };
  if (!s.description || !s.body) return { ok: false, error: 'a skill needs a description (what it does and when to use it) and a body (the instructions)' };
  if (s.body.length > MAX_BODY) return { ok: false, error: `the instructions are too long: ${MAX_BODY} characters at most` };
  const old = have.find(x => x.name === s.name);
  if (old?.origin === 'built-in') return { ok: false, error: `${s.name} is a built-in skill; pick another name` };
  return { ok: true, skill: s, exists: !!old };
}
// an automation that runs this skill: tagged with its name, or asking for it in words ("Use your morning-news skill").
// loose: a name of two words or more is enough without "skill" ("do my job-search check"), for tagging a new automation
export const usesSkill = (t, name, loose = false) => t?.skill ? t.skill === name
  : new RegExp(`(^|[^a-z0-9-])${name.replace(/-/g, '[ -]')}${loose && name.includes('-') ? '(?![a-z0-9-])' : ' skill\\b'}`, 'i').test(t?.goal || '');

// off(): the names the user took away on nova://skills. They cost her prompt nothing and she can't load them
export function make(dirs, off = () => []) {
  const [builtIn, own] = dirs;
  const read = (dir, origin) => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return []; }
    return names.flatMap(n => {
      try { const s = parse(fs.readFileSync(path.join(dir, n, 'SKILL.md'), 'utf8')); return s && s.name === n ? [{ ...s, origin, sees: s.sees || (origin === 'made' ? MADE_SEES : '') }] : []; } catch { return []; }
    });
  };
  // read fresh every time: a skill made a moment ago shows up on her next step, no restart
  const list = () => { const own_ = read(own, 'made'); return [...read(builtIn, 'built-in').filter(s => !own_.some(o => o.name === s.name)), ...own_]; };
  const clean = x => cleaned(x, list());
  const isOff = name => [].concat(off() || []).includes(name);
  return {
    list: () => list().filter(s => !isOff(s.name)).map(({ body, ...s }) => s),
    all: () => list().map(({ body, ...s }) => ({ ...s, off: isOff(s.name) })),
    get: name => list().find(s => s.name === name && !isOff(name)) || null,
    body: name => list().find(s => s.name === name)?.body || '', // for nova://skills, which shows what each one says
    // what a save would really write: the words she reads out for the yes are these, not the planner's own
    clean,
    // only through her "skill save" step (the user hears all of it and says yes) or the user's own hand on nova://skill: exec can't write here
    save(x) {
      const c = clean(x);
      if (!c.ok) return c;
      const { name, description, body, examples, triggers } = c.skill, lines = (k, l) => l.length ? `${k}:\n${l.map(v => `  - ${v}`).join('\n')}\n` : '';
      const md = `---\nname: ${name}\ndescription: ${description}\n${lines('examples', examples)}${lines('triggers', triggers)}---\n${body}\n`;
      if (!parse(md)) return { ok: false, error: 'that skill could not be read back' };
      try {
        fs.mkdirSync(path.join(own, name), { recursive: true });
        fs.writeFileSync(path.join(own, name, 'SKILL.md'), md);
      } catch { return { ok: false, error: 'that skill could not be written to the disk' }; } // a name Windows keeps for itself, a full disk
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
