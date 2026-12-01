// Where recordings live: data/speakers/<code>.json (consent), data/clips/<id>.wav + .json (what was said, by whom, when), data/cache (Scribe's answers).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { RATE, findSpeech, readWav, wavBytes } from '../browser/pcm.js';

export const LAB = path.dirname(fileURLToPath(import.meta.url));
export * from '../browser/pcm.js';
const CODE = /^[a-z0-9]{1,12}$/, ID = /^[a-f0-9-]{36}$/;
const bad = m => { throw Object.assign(new Error(m), { status: 400 }); };

export function openStore(root = path.join(LAB, 'data')) {
  const dir = n => { const d = path.join(root, n); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d; };
  const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const write = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 1), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); };
  const all = n => fs.readdirSync(dir(n)).filter(f => f.endsWith('.json')).sort().map(f => json(path.join(dir(n), f)));
  const clipFile = (id, ext) => { if (!ID.test(id)) bad('bad clip id'); return path.join(dir('clips'), id + ext); };
  const segments = (list, codes, secs) => {
    if (!Array.isArray(list)) bad('segments must be a list');
    return list.map(s => {
      const start = Number(s.start), end = Number(s.end);
      if (!codes.includes(s.who) || !(start >= 0 && end > start && end <= secs + 0.05)) bad('a segment has a wrong speaker or time');
      return { who: s.who, line: Number.isInteger(s.line) ? s.line : 0, start, end };
    });
  };
  const api = {
    root,
    speakers: () => all('speakers'),
    clips: () => all('clips'),
    clip: id => json(clipFile(id, '.json')),
    wav: id => clipFile(id, '.wav'),
    pcm: id => readWav(clipFile(id, '.wav')),
    addSpeaker({ code, consent, upload, atypical }) {
      if (!CODE.test(code || '')) bad('a speaker code is 1-12 lowercase letters or numbers');
      if (consent !== true || upload !== true) bad('both consents are needed');
      if (fs.existsSync(path.join(dir('speakers'), code + '.json'))) bad('that code is taken');
      write(path.join(dir('speakers'), code + '.json'), { code, consent, upload, atypical: !!atypical, at: new Date().toISOString() });
    },
    addClip(meta, pcm) {
      const known = api.speakers().map(s => s.code), kinds = ['enrol', 'command', 'short', 'slow', 'bystander', 'scene', 'room', 'mic'];
      const lines = Array.isArray(meta.lines) ? meta.lines.map(l => ({ who: String(l.who), text: String(l.text) })) : [];
      const codes = [...new Set([meta.speaker, ...lines.map(l => l.who)])];
      if (!kinds.includes(meta.kind)) bad('unknown kind');
      for (const c of codes) if (!known.includes(c)) bad(`${c} has not consented`);
      if (pcm.length < RATE / 4 || pcm.length > RATE * 180) bad('a clip is 0.25 s to 3 minutes');
      const id = randomUUID(), secs = pcm.length / RATE;
      // one line: every stretch of sound is that line. Scenes need a person to say who is when, so they start unchecked
      const guess = meta.kind === 'room' ? [] : findSpeech(pcm).map(s => ({ ...s, who: meta.speaker, line: 0 }));
      const clip = { id, kind: meta.kind, prompt: String(meta.prompt || ''), speaker: meta.speaker, speakers: codes, session: String(meta.session || ''), variant: String(meta.variant || 'nova'),
        distance: meta.distance ? String(meta.distance) : null, acted: !!meta.acted, lines, settings: meta.settings || {}, secs, segments: guess, checked: meta.kind !== 'scene', at: new Date().toISOString() };
      fs.writeFileSync(clipFile(id, '.wav'), wavBytes(pcm), { mode: 0o600 });
      write(clipFile(id, '.json'), clip);
      return clip;
    },
    setSegments(id, list) {
      const c = api.clip(id), segs = segments(list, c.speakers, c.secs);
      if (c.kind === 'scene' && c.lines.some((l, i) => !segs.some(s => s.line === i && s.who === l.who))) bad('every line of a scene needs a time');
      c.segments = segs; c.checked = true;
      write(clipFile(id, '.json'), c);
      return c;
    },
    deleteClip(id) {
      // cached transcripts first: if this stops halfway, the recording is still listed and can be deleted again
      for (const f of fs.readdirSync(dir('cache'))) if (json(path.join(dir('cache'), f)).clips?.includes(id)) fs.rmSync(path.join(dir('cache'), f));
      fs.rmSync(clipFile(id, '.wav'), { force: true }); fs.rmSync(clipFile(id, '.json'), { force: true });
      fs.rmSync(path.join(root, 'reports'), { recursive: true, force: true }); // reports quote what was said
    },
    // everything they can be heard in goes, including scenes shared with someone else
    deleteSpeaker(code) {
      if (!CODE.test(code)) bad('bad code');
      for (const c of api.clips()) if (c.speakers.includes(code)) api.deleteClip(c.id);
      fs.rmSync(path.join(dir('speakers'), code + '.json'), { force: true });
    },
    cacheGet: k => { const f = path.join(dir('cache'), k + '.json'); return fs.existsSync(f) ? json(f) : null; },
    cachePut: (k, v) => write(path.join(dir('cache'), k + '.json'), v),
    report: (name, o) => { write(path.join(dir('reports'), name + '.json'), o); },
  };
  return api;
}
