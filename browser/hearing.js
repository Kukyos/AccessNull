// Calibrated hearing: a real speech detector, then "is this the enrolled voice?" asked again and again while someone talks,
// so only the stretches that are the user's are sent. One 100 ms frame in, what to do with it out.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as voiceid from './voiceid.js';
import { RATE, FRAME } from './pcm.js';
const VAD = path.join(path.dirname(fileURLToPath(import.meta.url)), 'models', 'vad', 'silero_vad.onnx'); // Silero, MIT: npm run fetch-model
export const ready = () => fs.existsSync(VAD) && voiceid.available();
export const rmsOf = p => { let s = 0; for (const v of p) s += (v / 32768) ** 2; return Math.sqrt(s / Math.max(1, p.length)); };
export function createDetector(threshold = 0.5) {
  const { Vad } = createRequire(import.meta.url)('sherpa-onnx-node');
  const v = new Vad({ sileroVad: { model: VAD, threshold, minSilenceDuration: 0.1, minSpeechDuration: 0.1, windowSize: 512 }, sampleRate: RATE, numThreads: 1, provider: 'cpu', debug: 0 }, 30);
  const detect = f => { v.acceptWaveform(Float32Array.from(f, x => x / 32768)); const on = v.isDetected(); while (!v.isEmpty()) v.pop(); return on; };
  detect.reset = () => { v.reset(); v.clear(); };
  return detect;
}
const glue = list => { const o = new Int16Array(list.length * FRAME); list.forEach((x, i) => o.set(x.pcm, i * FRAME)); return o; };

// a saved calibration that can be used: anything odd means today's hearing instead, never a Nova who can't hear
export function valid(c) {
  const n = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi, k = c?.config;
  return !!k && Array.isArray(c.print) && c.print.length > 100 && c.print.every(Number.isFinite) && n(k.window, 0.6, 3) && n(k.enter, 0.1, 0.8) && n(k.leave, 0, k.enter) && n(k.ease, 0, 0.3) && n(k.pause, 0.5, 3) && n(k.gate, 0, 0.1);
}
// config: { window s, enter, leave, ease (short words), pause s, gate (rms below this is not the user) }
export function createHearing({ print, config: c, detect, embed = (_k, p) => voiceid.embed(p) }) {
  const W = Math.round(c.window * 10), LEAD = 4, MIN = 6, RECENT = 8, PAUSE = Math.round(c.pause * 10);
  let i = -1, ring = [], sp = [], start = 0, since = 0, silent = 0, low = 0, state = 'unknown', last = -1, score = null;
  const of = l => voiceid.similarity(print, embed(l.map(x => x.i).join(), glue(l))), measure = () => of(sp), recent = () => of(sp.slice(-RECENT)); // the last 0.8 s notices a change of speaker sooner than the whole window
  return pcm => {
    i++;
    const f = { i, pcm }, send = []; let commit = false;
    const speech = detect(pcm, i) && rmsOf(pcm) >= c.gate;
    ring.push(f); if (ring.length > W + LEAD + 8) ring.shift();
    const release = from => { for (const x of ring) if (x.i >= from && x.i > last && x.i < i) { send.push(x); last = x.i; } };
    if (speech) { if (!sp.length) { start = i; score = null; } sp.push(f); if (sp.length > W) sp.shift(); since++; silent = 0; } else silent++;
    if (speech && since >= 3 && sp.length >= MIN) {
      since = 0; score = state === 'me' ? recent() : state === 'other' ? Math.max(measure(), recent()) : measure();
      // after someone else, only what is recent: further back is their voice
      if (state !== 'me' && score >= c.enter) { release(state === 'other' ? sp.at(-Math.min(sp.length, RECENT)).i : Math.max(start, sp[0].i) - LEAD); state = 'me'; low = 0; }
      else if (state === 'me') { low = score < c.leave ? low + 1 : 0; if (low >= 2) { state = 'other'; commit = true; low = 0; } } // twice running: one odd sound isn't a new person
      else state = 'other';
    }
    // a word or two, over before there was enough to judge well: short speech matches less closely, so it's allowed a little less
    if (state !== 'me' && silent === 3 && sp.length >= 2 && i - start <= 15) { score = measure(); if (score >= c.enter - c.ease) { release(start - LEAD); state = 'me'; low = 0; } }
    if (state === 'me') { send.push(f); last = i; if (silent >= PAUSE) { commit = true; state = 'unknown'; sp = []; since = 0; } }
    else if (silent >= 8) { state = 'unknown'; sp = []; since = 0; }
    return { send, commit, speech, score, state, rms: rmsOf(pcm) };
  };
}
// a whole clip, in the form score.mjs reads
export function runClip(pcm, { print, config, detect, embed, tail = 2.5 }) {
  const hear = createHearing({ print, config, detect, embed }), sent = [], commits = [], n = Math.floor(pcm.length / FRAME), c0 = process.cpuUsage();
  for (let i = 0; i < n + tail * 10; i++) {
    const r = hear(i < n ? pcm.slice(i * FRAME, (i + 1) * FRAME) : new Int16Array(FRAME));
    for (const f of r.send) sent.push({ frame: f.i, n: commits.length, t: i * 0.1 });
    if (r.commit) commits.push({ t: (i + 1) * 0.1 });
  }
  const c = process.cpuUsage(c0);
  return { sent, commits, cpu: (c.user + c.system) / 1e6 };
}
