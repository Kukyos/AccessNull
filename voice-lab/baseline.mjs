// Nova's hearing exactly as it ships: the detector is cut out of browser/shell.js, and the wake gate and Voice ID out of browser/main.js,
// then run on a fake clock with the window, the socket and storage stubbed. Nothing is retyped: if that code moves, this fails.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as voiceid from '../browser/voiceid.js';
import { createWake } from '../browser/wake.js';
import { LAB, RATE, FRAME } from './store.mjs';

const source = f => fs.readFileSync(path.join(LAB, '..', 'browser', f), 'utf8').replace(/\r\n/g, '\n');
export function cut(s, a, b) {
  const i = s.indexOf(a), j = s.indexOf(b, i + a.length);
  if (i < 0 || j < 0) throw new Error(`baseline: cannot find "${i < 0 ? a : b}" in Nova's code. It moved, so fix the cut before trusting any number`);
  if (s.indexOf(a, i + 1) >= 0) throw new Error(`baseline: "${a}" is in Nova's code more than once`);
  return s.slice(i, j);
}
const SHELL = source('shell.js'), MAIN = source('main.js');
const DETECTOR = cut(SHELL, 'let floor = 0.01, talking', '  } catch (e) {\n    novaLine.className');
const GATE = cut(MAIN, 'let wake = null;\n', '// ---------- first-run setup') + cut(MAIN, 'function gateOpen()', 'function enrolCancel()');

export function frames(pcm) {
  const out = [];
  for (let i = 0; i + FRAME <= pcm.length; i += FRAME) {
    const f = pcm.slice(i, i + FRAME); let s = 0;
    for (const v of f) s += (v / 32768) ** 2;
    out.push({ pcm: f.buffer, rms: Math.sqrt(s / FRAME) });
  }
  return out;
}

// opts: voiceId 'off'|'relaxed'|'normal'|'strict', wake (false = the gate is open), enrol: [Int16Array],
// connect = s for the socket to open, busy = s the brain works after a command (it holds the gate open), tail = s of quiet added at the end
export function createBaseline({ voiceId = 'off', wake = true, enrol = [], connect = 0.4, busy = 3, learn = true, fakeVoice = null, fakeWake = null } = {}) {
  let now = 0, busyUntil = -1, timers = [];
  const sent = [], commits = [], dropped = [], handlers = {}, at = new WeakMap(), local = { name: 'Nova', wake: wake ? 'on' : 'off', voiceIdOn: 'off', voiceIdStrict: voiceId === 'off' ? 'normal' : voiceId, voicePrint: [] };
  const later = (fn, ms) => { timers.push({ t: now + ms, fn }); return timers.at(-1); };
  const tick = () => { for (let due; (due = timers.filter(x => x.t <= now).sort((a, b) => a.t - b.t)[0]);) { timers = timers.filter(x => x !== due); due.fn(); } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-lab-'));
  const record = b => sent.push({ frame: at.get(b.buffer), t: now / 1000, n: commits.length });
  const ears = {
    on: true, ws: null, ready: false, backlog: [],
    send: record,
    open() {
      if (this.ws) return;
      const ws = (this.ws = { readyState: 0, send: m => { if (JSON.parse(m).commit) { commits.push({ t: now / 1000 }); busyUntil = now + busy * 1000; } } });
      later(() => { if (this.ws !== ws) return; ws.readyState = 1; this.ready = true; for (const b of this.backlog.splice(0)) this.send(b); }, connect * 1000);
    },
    close() { this.ws = null; this.ready = false; }, flush() {},
  };
  const area = name => ({ get: async () => ({}), set: o => { if (name === 'local') Object.assign(local, o); } });
  const main = vm.createContext({
    ears, areas: { local }, area, persist() {}, log() {}, caption() {}, setupLive: () => false, storageListeners: [], shell: null, process: { env: {} }, Buffer, Int16Array, Float32Array, JSON, Math, Array,
    Date: { now: () => now }, setTimeout: later, clearTimeout: x => { timers = timers.filter(t => t !== x); },
    app: { getPath: () => tmp }, ipcMain: { on: (n, f) => { handlers[n] = f; } },
    voiceid: fakeVoice || voiceid, createWake: fakeWake || createWake, __accessnull: { busy: () => now < busyUntil, state: () => ({}) },
  });
  vm.runInContext(`${GATE}\nglobalThis.vidState = vid; globalThis.go = { startWake, enrolStart, missing: () => wakeMissing };`, main);

  let detector, spoken = [];
  const newDetector = () => {
    const node = { port: {} };
    vm.runInContext(`{${DETECTOR}}`, vm.createContext({
      node, Math, console: { log() {} }, document: { documentElement: { style: { setProperty() {} } } }, audio: null, playingId: 0, userTalking: false,
      nova: { pcm: p => { spoken.push(at.get(p)); handlers.pcm(null, p); }, utteranceEnd: () => handlers['utterance-end']() },
    }));
    detector = node.port.onmessage;
  };
  const play = (pcm, offset = 0) => frames(pcm).forEach((f, i) => { now += 100; tick(); at.set(f.pcm, offset + i); detector({ data: f }); });
  const quiet = s => new Int16Array(Math.round(s * RATE));
  let offset = 0;
  try {
    newDetector();
    if (voiceId !== 'off') {
      main.go.enrolStart();
      for (const take of enrol) { if (!main.vidState.enrol) break; play(take); play(quiet(1)); }
      if (!local.voicePrint.length) throw new Error('enrolment failed: it needs 3 takes of 1.8 s or more that sound like one voice');
    }
    if (wake) { main.go.startWake(); if (main.go.missing()) throw new Error('the wake word model is not installed: run npm run fetch-model in browser/'); }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const enrolled = JSON.stringify(local.voicePrint);
  return {
    // each clip starts fresh, so the order clips are scored in can't change the numbers
    run(pcm, tail = 1.5) {
      newDetector(); spoken.length = sent.length = commits.length = dropped.length = 0; timers = []; now += 60000; busyUntil = -1;
      ears.close(); ears.backlog = [];
      const v = main.vidState; v.frames = []; v.state = 'listen'; v.log = [];
      local.voicePrint = JSON.parse(enrolled);
      vm.runInContext('gate.until = 0; gate.ring = []; gate.wasOpen = false', main);
      if (!wake) { ears.open(); now += connect * 1000; tick(); }
      const t0 = now, c0 = process.cpuUsage(); offset = 0;
      play(quiet(0.5), -5); // the room before anyone speaks
      play(pcm, offset); play(quiet(tail), Math.floor(pcm.length / FRAME));
      const cpu = process.cpuUsage(c0), rel = x => ({ ...x, t: +(x.t - t0 / 1000 - 0.5).toFixed(2) });
      return { sent: sent.map(rel), commits: commits.map(rel), detected: [...spoken], judged: v.log.map(l => ({ ...l, t: +((l.t - t0) / 1000 - 0.5).toFixed(2) })), cpu: (cpu.user + cpu.system) / 1e6 };
    },
  };
}
// the sound that would have gone to Scribe, one piece per commit (the last piece may have no commit)
export function pieces(pcm, result) {
  const by = new Map();
  for (const s of result.sent) {
    if (!by.has(s.n)) by.set(s.n, []);
    const i = s.frame * FRAME;
    const f = new Int16Array(FRAME); // frames outside the clip are the added quiet
    if (s.frame >= 0 && i + FRAME <= pcm.length) f.set(pcm.subarray(i, i + FRAME));
    by.get(s.n).push(f);
  }
  return [...by].filter(([n]) => n < result.commits.length).map(([n, fs_]) => ({ n, t: result.commits[n].t, pcm: Int16Array.from(fs_.flatMap(f => [...f])), frames: result.sent.filter(s => s.n === n).map(s => s.frame) }));
}
