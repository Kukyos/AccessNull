// Where recordings live: data/speakers/<code>.json (consent), data/clips/<id>.wav + .json (what was said, by whom, when), data/cache (Scribe's answers).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

export const LAB = path.dirname(fileURLToPath(import.meta.url));
export const RATE = 16000, FRAME = 1600;
const CODE = /^[a-z0-9]{1,12}$/, ID = /^[a-f0-9-]{36}$/;
const bad = m => { throw Object.assign(new Error(m), { status: 400 }); };

export function wavBytes(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(pcm[i], 44 + i * 2);
  return b;
}
// 16 kHz mono 16-bit only: anything else would be silently wrong, so it's refused
export function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF') throw new Error(`${file} is not a wav`);
  let fmt = null;
  for (let p = 12; p + 8 <= b.length;) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4), at = p + 8;
    if (id === 'fmt ') fmt = [b.readUInt16LE(at), b.readUInt16LE(at + 2), b.readUInt32LE(at + 4), b.readUInt16LE(at + 14)];
    if (id === 'data') {
      if (String(fmt) !== '1,1,16000,16') throw new Error(`${file}: need 16 kHz mono 16-bit, got ${fmt}`);
      const bytes = Math.min(n, b.length - at), out = new Int16Array(bytes >> 1);
      for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(at + i * 2);
      return out;
    }
    p = at + n + (n & 1);
  }
  throw new Error(`${file}: no sound in it`);
}

// A first guess at when someone was talking, from loudness against this clip's own quiet. The page lets a person correct it.
export function findSpeech(pcm) {
  const hop = 320, e = [];
  for (let i = 0; i + hop <= pcm.length; i += hop) { let s = 0; for (let j = i; j < i + hop; j++) s += (pcm[j] / 32768) ** 2; e.push(Math.sqrt(s / hop)); }
  if (!e.length) return [];
  const sorted = [...e].sort((a, b) => a - b), quiet = sorted[Math.floor(sorted.length * 0.1)], loud = sorted[Math.floor(sorted.length * 0.95)];
  const thr = Math.max(0.002, quiet + (loud - quiet) * 0.12), runs = [];
  e.forEach((v, i) => {
    if (v < thr) return;
    const last = runs.at(-1);
    if (last && i - last[1] <= 15) last[1] = i + 1; else runs.push([i, i + 1]); // gaps up to 0.3 s are part of the word
  });
  return runs.filter(r => r[1] - r[0] >= 5).map(r => ({ start: +(r[0] * 0.02).toFixed(2), end: +(r[1] * 0.02).toFixed(2) }));
}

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
