// Recordings of one person → settings. Candidates are compared on the "tune" lines and the first half of the background;
// the numbers shown to the person come from lines and background the choice never saw.
import fs from 'node:fs';
import path from 'node:path';
import * as voiceid from '../browser/voiceid.js';
import { FRAME, RATE, findSpeech, readWav, wavBytes } from './store.mjs';
import { createDetector, runClip, rmsOf } from './pipeline.mjs';
import { createBaseline } from './baseline.mjs';
import { scoreClip, total } from './score.mjs';
import { STEPS } from './steps.mjs';
const join = (...a) => { const o = new Int16Array(a.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of a) { o.set(x, k); k += x.length; } return o; };
const repeat = (p, n) => { const o = new Int16Array(n); if (p.length) for (let i = 0; i < n; i++) o[i] = p[i % p.length]; return o; };
// speech by the detector, not by loudness: a click or the microphone switching on is loud but nobody is talking
export function findVoice(pcm) {
  const d = createDetector(0.4), runs = [], n = Math.floor(pcm.length / FRAME);
  for (let i = 0; i < n + 3; i++) {
    if (!d(i < n ? pcm.slice(i * FRAME, (i + 1) * FRAME) : new Int16Array(FRAME))) continue;
    const last = runs.at(-1); if (last && i - last[1] <= 2) last[1] = i + 1; else runs.push([i, i + 1]);
  }
  return runs.map(([a, b]) => ({ start: Math.max(0, a - 1) / 10, end: Math.min(n, b) / 10 })).filter(s => s.end > s.start); // it says yes about 0.1 s late
}
const cutTo = (p, s) => p.slice(0, Math.floor(p.length / FRAME) * FRAME).slice(0, Math.round(s * RATE));
const add = (a, b) => Int16Array.from(a, (v, i) => Math.max(-32768, Math.min(32767, v + (b[i] || 0))));
const shift = (segs, who, line, by) => segs.map(s => ({ who, line, start: s.start + by, end: s.end + by }));

export function openCalib(root) {
  const dir = path.join(root, 'calibration'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const step = id => { const s = STEPS.find(x => x.id === id); if (!s) throw Object.assign(new Error('unknown step'), { status: 400 }); return s; }, file = id => path.join(dir, step(id).id + '.wav'), result = path.join(dir, 'result.json');
  return {
    have: () => STEPS.filter(s => fs.existsSync(path.join(dir, s.id + '.wav'))).map(s => s.id),
    save(id, pcm) {
      const s = step(id), refuse = m => { throw Object.assign(new Error(m), { status: 400 }); };
      if (pcm.length > RATE * 60) refuse('That was over a minute. Try again.');
      if (s.kind === 'line') {
        let peak = 0; for (const v of pcm) peak = Math.max(peak, Math.abs(v));
        const secs = findSpeech(pcm).reduce((n, x) => n + x.end - x.start, 0);
        if (peak < 300) refuse('The microphone gave almost no sound. Check that the right one is picked and not muted.');
        if (secs < (s.use === 'enrol' ? 1.8 : 0.15)) refuse("I couldn't hear the whole line. Try again, a little closer.");
      } else if (pcm.length < (s.secs - 1) * RATE) refuse('That was too short. Try again.');
      if (s.kind === 'bg' && findSpeech(pcm).reduce((n, x) => n + x.end - x.start, 0) < 5) refuse('I barely heard any voices. Turn the phone up or bring it closer, and try again.');
      fs.writeFileSync(file(id), wavBytes(pcm), { mode: 0o600 }); fs.writeFileSync(file(id) + '.ok', ''); fs.rmSync(result, { force: true });
    },
    // takes made before the recorder waited for the microphone to settle: 0.6 s of switch-on noise, and the key press at the end
    pcm: id => { const p = readWav(file(id)); return fs.existsSync(file(id) + '.ok') ? p : p.slice(Math.round(0.6 * RATE), p.length - Math.round(0.15 * RATE)); },
    result: () => (fs.existsSync(result) ? JSON.parse(fs.readFileSync(result)) : null),
    saveResult: r => fs.writeFileSync(result, JSON.stringify(r), { mode: 0o600 }),
    clear: () => fs.rmSync(dir, { recursive: true, force: true }) || fs.mkdirSync(dir, { recursive: true, mode: 0o700 }),
  };
}
// where the search for a match threshold starts: above the background voice, but never so high that the user's own voice wouldn't pass.
// A background that sounds like the user must let some of it in, not lock the user out.
export function lowest(others, mine) {
  const q = (l, f) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * f)];
  return Math.max(0.2, Math.min((others.length ? q(others, 0.95) : 0.12) + 0.08, (mine.length ? q(mine, 0.1) : 0.6) - 0.1, 0.6));
}
// the longest silence inside a line, as the pipeline's own detector sees it
function longestGap(pcm) {
  const d = createDetector(); let last = -1, gap = 0;
  for (let i = 0; (i + 1) * FRAME <= pcm.length; i++) if (d(pcm.slice(i * FRAME, (i + 1) * FRAME))) { if (last >= 0) gap = Math.max(gap, i - last - 1); last = i; }
  return gap / 10;
}
// each line four ways: alone, then background after it, before it, and over it
export function scenes(lines, bg, room) {
  const pad = s => repeat(room, Math.round(s * RATE)), out = [];
  const them = (p, at) => shift(findVoice(p), 'them', 1, at), bgFrom = (k, s) => repeat(join(bg.slice((k * RATE * 2) % Math.max(1, bg.length)), bg), Math.round(s * RATE));
  const scene = (name, pcm, segments, text) => out.push({ name, pcm, clip: { kind: name, secs: pcm.length / RATE, lines: [{ who: 'me', text }, { who: 'them', text: '' }], segments } });
  lines.forEach(({ pcm, text }, k) => {
    // trimmed to the words: the quiet before pressing Done would put a gap between speakers that real rooms don't have
    const found = findVoice(pcm); if (!found.length) throw Object.assign(new Error(`No speech found in “${text}”. Redo it.`), { status: 400 });
    const from = Math.max(0, found[0].start - 0.1), p = cutTo(pcm.slice(Math.round(from * RATE), Math.round((found.at(-1).end + 0.15) * RATE)), 60), L = p.length / RATE;
    const me = at => shift(found.map(s => ({ start: s.start - from, end: Math.min(s.end - from, L) })).filter(s => s.end > s.start), 'me', 0, at), b = bgFrom(k, 4);
    scene('alone', join(pad(1), p, pad(1)), me(1), text);
    scene('then voices', join(pad(1), p, b), [...me(1), ...them(b, 1 + L)], text);
    scene('after voices', join(pad(0.5), b, p, pad(1)), [...them(b, 0.5), ...me(4.5)], text);
    const all = bgFrom(k, L + 4); scene('over voices', add(join(pad(2), p, pad(2)), all), [...them(all, 0), ...me(2)], text);
  });
  const whole = cutTo(bg, 30); scene('voices only', whole, them(whole, 0), ''); const r = cutTo(room, 30); scene('room only', r, [], '');
  return out;
}
// detection and voiceprints depend on the sound, not on thresholds, so each is worked out once per scene
export function prepare(list, newDetector = createDetector, embed = voiceid.embed) {
  const det = newDetector();
  return list.map(s => {
    det.reset(); const on = []; const n = Math.floor(s.pcm.length / FRAME);
    for (let i = 0; i < n + 25; i++) on.push(det(i < n ? s.pcm.slice(i * FRAME, (i + 1) * FRAME) : new Int16Array(FRAME)));
    const memo = new Map();
    return { ...s, detect: (_p, i) => on[i], embed: (k, p) => { if (!memo.has(k)) memo.set(k, embed(p)); return memo.get(k); } };
  });
}
export const summary = scored => { const t = total(scored.map(s => s.score)); return { missed: t.all.dropped + t.all.clipped, split: t.all.split, noEnd: t.all.noEnd, lines: t.all.n, leak: t.leak, them: t.them, noise: t.noise, aloneMissed: scored.filter(s => s.name === 'alone').reduce((n, s) => n + s.score.phrases.filter(p => p.state === 'dropped' || p.state === 'clipped').length, 0), byScene: Object.fromEntries(Object.entries(t.byKind).map(([k, m]) => [k, { missed: m.dropped + m.clipped, n: m.n }])) }; };
export const judge = (list, print, config) => list.map(s => ({ name: s.name, score: scoreClip(s.clip, runClip(s.pcm, { print, config, detect: s.detect, embed: s.embed }), 'me') }));

// The match threshold stays above what the background voice scores (floor). Above that, missing the user costs three times as much as
// letting a bystander in, and twice that in a quiet room. No hard limits: an impossible one once drove every threshold to its strictest.
export function choose(list, print, base) {
  const tried = [];
  for (const window of [1, 1.5]) for (const gate of base.gates) for (let enter = base.floor; enter <= Math.min(base.floor + 0.36, 0.75); enter += 0.05) for (const drop of [0.05, 0.15, 0.25]) for (const ease of [0.1, 0.15]) {
    const config = { window, gate, enter: +enter.toFixed(2), leave: +Math.max(0.1, enter - drop).toFixed(2), ease, pause: base.pause }, s = summary(judge(list, print, config));
    tried.push({ config, s, cost: 3 * s.aloneMissed / Math.max(1, s.lines) + 3 * (s.missed + 0.3 * (s.split + s.noEnd)) / Math.max(1, s.lines) + s.leak / Math.max(1, s.them) + 0.2 * s.noise / 10 });
  }
  const best = Math.min(...tried.map(t => t.cost)), near = tried.filter(t => t.cost <= best + 0.02).sort((a, b) => a.config.enter - b.config.enter);
  return near[near.length >> 1]; // the middle of the equally good ones, not an edge
}
export function calibrate(calib) {
  const missing = STEPS.filter(s => !calib.have().includes(s.id)); if (missing.length) throw Object.assign(new Error(`${missing.length} recordings are still missing.`), { status: 400 });
  const lines = use => STEPS.filter(s => s.use === use && !s.noisy).map(s => ({ id: s.id, text: s.text, pcm: calib.pcm(s.id) }));
  const enrol = lines('enrol'), room = calib.pcm('room'), bg = calib.pcm('bg'), half = Math.floor(bg.length / FRAME / 2) * FRAME;
  const voiced = p => join(...findVoice(p).map(s => p.slice(Math.floor(s.start * RATE), Math.floor(s.end * RATE))));
  // voiceprints from pieces as long as the ones compared later: whole sentences score much higher than the 1.5 s the pipeline has
  const bits = p => { const v = voiced(p), n = 1.5 * RATE, o = []; for (let i = 0; i + n <= v.length; i += n / 2) o.push(voiceid.embed(v.slice(i, i + n))); return o; };
  const prints = enrol.map(l => voiceid.average(bits(l.pcm).length ? bits(l.pcm) : [voiceid.embed(voiced(l.pcm))])), print = voiceid.average(prints), agree = Math.min(...prints.map(p => voiceid.similarity(print, p)));
  const others = bits(bg.slice(0, half)).map(p => voiceid.similarity(print, p)).sort((a, b) => a - b), floor = lowest(others, enrol.flatMap(l => bits(l.pcm)).map(p => voiceid.similarity(print, p)));
  const bgScore = voiceid.similarity(print, voiceid.embed(voiced(bg)));
  // how loud, how noisy, how long this person pauses: measured on enrolment and tuning lines only
  const known = [...enrol, ...lines('tune')], loud = known.flatMap(l => { const v = voiced(l.pcm), o = []; for (let i = 0; i + FRAME <= v.length; i += FRAME) o.push(rmsOf(v.subarray(i, i + FRAME))); return o; }).sort((a, b) => a - b);
  const level = loud[Math.floor(loud.length * 0.5)], noise = rmsOf(room), gaps = known.map(l => longestGap(l.pcm));
  const pause = Math.min(1.6, Math.max(0.8, Math.round((Math.max(0, ...gaps) + 0.4) * 10) / 10)); // 0.4 s spare: nobody pauses the same way twice
  const pick = choose(prepare(scenes(lines('tune'), bg.slice(0, half), room)), print, { pause, floor, gates: [0, level * 0.04] });
  const test = prepare(scenes(lines('test'), bg.slice(half), room)), after = summary(judge(test, print, pick.config)), rows = {};
  for (const voiceId of ['off', 'normal']) {
    try { const b = createBaseline({ voiceId, wake: false, enrol: enrol.map(l => l.pcm) }); rows[voiceId] = summary(test.map(s => ({ name: s.name, score: scoreClip(s.clip, b.run(s.pcm), 'me') }))); }
    catch (e) { if (!/enrolment/.test(e.message)) throw e; rows[voiceId] = null; }
  }
  // the real noisy takes: did about as much get sent as the same line took in the quiet?
  const det = createDetector(), real = STEPS.filter(s => s.noisy).map(s => { det.reset(); const r = runClip(calib.pcm(s.id), { print, config: pick.config, detect: det }), want = findVoice(calib.pcm(s.like)).reduce((n, x) => n + x.end - x.start, 0); return { text: s.text, heard: r.sent.length * 0.1 >= want * 0.6 && r.commits.length > 0 }; });
  const warn = [];
  if (agree < 0.6) warn.push('Your enrolment lines sounded unlike each other. Redo them somewhere quieter.');
  if (bgScore > 0.5) warn.push('The background voice sounds a lot like yours, so it is hard to tell apart. Try another video.');
  if (level < noise * 3) warn.push('You are barely louder than the room. Move closer to the microphone.');
  if (after.aloneMissed) warn.push('Some of your lines were missed even with nobody else talking.');
  const out = { at: new Date().toISOString(), config: pick.config, print: Array.from(print), measured: { level, noise, pause, agree, background: bgScore }, after, off: rows.off, today: rows.normal, real, warn };
  calib.saveResult(out);
  return out;
}
