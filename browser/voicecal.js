// A calibration session (nova://calibrate) and the live use of its result. Recordings come from the shell's own microphone, so they are
// what Nova really hears, and stay in memory: they're gone when the page closes or the result is kept. Nothing is sent anywhere.
import { FRAME } from './pcm.js';
import { STEPS, checkTake, stepOf } from './calibrate.js';
import * as hearing from './hearing.js';
const SETTLE = 12, SKIP = 2, TAIL = 2; // frames: the microphone settling after it opens; the key press that starts a take; the one that ends it
const join = l => { const o = new Int16Array(l.length * FRAME); l.forEach((f, i) => o.set(f, i * FRAME)); return o; };

// mic(on): open the microphone for this, or give it back. keep(result): save it. fit(takes): Promise of a result (the worker).
export function createVoiceCal({ mic, keep, fit, saved, now = Date.now, hear = hearing }) {
  let s = null; // the session
  const fresh = owner => ({ owner, takes: {}, rec: null, frames: 0, at: now(), level: 0, result: null, busy: false, trial: null });
  const api = {
    get active() { return !!s; },
    steps: () => STEPS,
    start(owner) {
      if (!hear.ready()) return { ok: false, error: 'The voice models are not installed. Run npm run fetch-model in browser.' };
      if (s && s.owner !== owner) return { ok: false, error: 'Calibration is already open in another tab.' };
      if (!s) { s = fresh(owner); mic(true); }
      return { ok: true };
    },
    end(owner) { if (!s || (owner !== undefined && s.owner !== owner)) return; s.rec = null; s = null; mic(false); },
    // every frame from the microphone while a session is open
    frame(pcm) {
      if (!s) return;
      s.frames = now() - s.at > 1500 ? 1 : s.frames + 1; // the microphone was off for a while: it has to settle again
      s.at = now(); s.level = hear.rmsOf(pcm);
      if (s.trial) {
        const t = s.trial, r = t.hear(pcm); t.state = r.state; t.speech = r.speech; t.score = r.score;
        t.sent += r.send.length; if (r.commit) { t.heard.push(+(t.sent / 10).toFixed(1)); t.heard.splice(0, t.heard.length - 8); t.n++; t.sent = 0; }
        return;
      }
      const r = s.rec;
      if (!r || s.frames <= SETTLE) return;
      if (r.skip-- > 0) return;
      r.got.push(Int16Array.from(pcm));
      const secs = r.step.secs || 58;
      if (r.got.length >= secs * 10) api.stop();
    },
    rec(id) {
      if (!s || s.busy || s.rec || s.trial) return { ok: false, error: 'Not ready to record.' };
      s.rec = { step: stepOf(id), got: [], skip: SKIP }; s.done = null;
      return { ok: true };
    },
    stop() {
      if (!s?.rec) return { ok: false, error: 'Nothing is being recorded.' };
      const { step, got } = s.rec; s.rec = null;
      if (!step.secs) got.splice(-TAIL);
      try { const pcm = join(got); checkTake(step.id, pcm); s.takes[step.id] = pcm; s.result = null; s.done = { id: step.id, ok: true }; }
      catch (e) { s.done = { id: step.id, ok: false, error: e.message }; }
      return s.done;
    },
    cancelTake() { if (s) s.rec = null; return { ok: true }; },
    async run() {
      if (!s || s.busy || s.rec) return { ok: false, error: 'Not ready.' };
      const mine = s; mine.busy = true;
      try {
        const r = await fit(mine.takes);
        if (s !== mine) return { ok: false, error: 'Calibration was closed.' };
        if (!hear.valid(r)) throw new Error('The result made no sense, so it was not used. Try again somewhere quieter.');
        mine.result = r;
        if (r.good) api.use();
        return { ok: true, used: !!r.good, after: r.after, real: r.real, warn: r.warn, config: r.config };
      } catch (e) { return { ok: false, error: e.message }; } finally { mine.busy = false; }
    },
    // keep a result that didn't look good enough to switch on by itself
    use() {
      if (!s?.result) return { ok: false, error: 'Nothing to use yet.' };
      keep({ print: s.result.print, config: s.result.config, measured: s.result.measured, at: s.result.at }); s.takes = {};
      return { ok: true };
    },
    // listen with the saved calibration and show what it makes of it, without Nova acting on anything
    try(on) {
      if (!s || s.rec || s.busy) return { ok: false, error: 'Not ready.' };
      if (!on) { s.trial = null; return { ok: true }; }
      const c = saved(); if (!hear.valid(c)) return { ok: false, error: 'Calibrate first.' };
      s.trial = { hear: hear.createHearing({ print: Float32Array.from(c.print), config: c.config, detect: hear.createDetector() }), state: 'unknown', speech: false, score: null, sent: 0, n: 0, heard: [] };
      return { ok: true };
    },
    status() {
      if (!s) return { open: false };
      const t = s.trial, c = saved();
      return { open: true, have: Object.keys(s.takes), phase: s.rec ? (s.frames > SETTLE && s.rec.skip <= 0 ? 'rec' : 'wait') : s.busy ? 'busy' : t ? 'try' : 'idle', level: s.level,
        silent: now() - s.at > 2500, secs: s.rec?.step.secs ? Math.max(0, Math.ceil(s.rec.step.secs - s.rec.got.length / 10)) : null, done: s.done || null,
        try: t && { state: t.state, speech: t.speech, score: t.score, n: t.n, heard: t.heard, needs: c?.config?.enter } };
    },
  };
  return api;
}

// The result at work: each frame in, the user's frames and sentence ends out. Any error switches it off for good (until a restart),
// and main goes back to the hearing it had before: a Nova who can't hear leaves a blind user with nothing.
export function createLive({ saved, on, send, end, failed, now = Date.now, hear = hearing }) {
  let h = null, det = null, used = null, at = 0, dead = false, ready = null, last = 'unknown';
  const stats = { passed: 0, ignored: 0 };
  return {
    stats,
    get on() { return !dead && on() && hear.valid(saved()) && (ready ??= hear.ready()); },
    frame(pcm) {
      try {
        const c = saved();
        if (!h || used !== c || now() - at > 1500) { // a new calibration, or the microphone was off: nothing half-heard is kept
          det ||= hear.createDetector(); det.reset();
          h = hear.createHearing({ print: Float32Array.from(c.print), config: c.config, detect: det }); used = c; last = 'unknown';
        }
        at = now();
        const r = h(pcm);
        if (r.state !== last) { if (r.state === 'me') stats.passed++; else if (r.state === 'other' && last !== 'me') stats.ignored++; last = r.state; }
        for (const f of r.send) send(f.pcm);
        if (r.commit) end();
      } catch (e) { dead = true; h = null; failed(e); }
    },
  };
}
