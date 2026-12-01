// node hearing.test.mjs: calibration sessions, the live use of a calibration, and how main switches between the two hearings
// (no window, no microphone, no network, no models)
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
import { createVoiceCal, createLive } from './voicecal.js';
import { valid, rmsOf, createHearing } from './hearing.js';
import { STEPS } from './calibrate-steps.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)), R = f => fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\r\n/g, '\n');
let bad = 0, n = 0;
const check = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const part = async (name, f) => { try { await f(); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.stack}`); } };
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error(`cannot find ${i < 0 ? a : b}`); return s.slice(i, j); };
const good = { config: { window: 1, gate: 0, enter: 0.34, leave: 0.29, ease: 0.15, pause: 0.9 }, print: Array(192).fill(0.07), measured: {}, at: 'x' };
const fr = amp => Int16Array.from({ length: 1600 }, (_, i) => Math.sin(i / 8) * amp * 32767), loud = fr(0.3), none = fr(0);

await part('a calibration that makes sense', () => {
  check('good', valid(good), true);
  for (const [k, v] of [['enter', 1.19], ['enter', 0], ['enter', NaN], ['enter', '0.3'], ['leave', 0.5], ['leave', -1], ['window', 0], ['pause', 0.1], ['pause', 60], ['gate', 0.5], ['ease', 1], ['enter', undefined]]) check(`${k} ${v}`, valid({ ...good, config: { ...good.config, [k]: v } }), false);
  check('print', [[], null, undefined, 'x', Array(192).fill('a'), Array(192).fill(NaN), Array(3).fill(0.1)].map(print => valid({ ...good, print })), Array(7).fill(false));
  check('nothing', [null, undefined, {}, { config: good.config }, { print: good.print }].map(valid), Array(5).fill(false));
});
// a session with a fake clock: every frame is 100 ms
const session = (o = {}) => {
  const s = { t: 0, mic: [], kept: [], saved: null };
  s.cal = createVoiceCal({ mic: on => s.mic.push(on), keep: r => { s.kept.push(r); s.saved = r; }, saved: () => s.saved, fit: async () => ({ ...good, good: true, after: {}, real: [], warn: [] }), now: () => s.t,
    hear: { ready: () => true, valid, rmsOf, createDetector: () => () => true, createHearing: () => () => ({ send: [], commit: false, state: 'me', speech: true, score: 0.5 }) }, ...o });
  s.feed = (f, k = 1) => { for (let i = 0; i < k; i++) { s.t += 100; s.cal.frame(f); } };
  s.take = (id, f = loud, k = 30) => { s.cal.rec(id); s.feed(f, 2 + k); const st = STEPS.find(x => x.id === id); return st.secs ? s.cal.status().done : s.cal.stop(); };
  s.all = () => { s.cal.start(1); s.feed(none, 13); for (const st of STEPS) { const r = st.secs ? s.take(st.id, loud, st.secs * 10 + 5) : s.take(st.id); if (!r?.ok) throw new Error(`${st.id}: ${r?.error}`); } };
  return s;
};
await part('a session', async () => {
  let s = session(); check('not open', [s.cal.active, s.cal.status(), s.cal.rec('e1').ok, s.cal.stop().ok], [false, { open: false }, false, false]); s.feed(loud, 5);
  check('opens the microphone once', [s.cal.start(1).ok, s.cal.start(1).ok, s.mic], [true, true, [true]]);
  check('one tab at a time', s.cal.start(2).ok, false); s.cal.end(2); check('another tab cannot close it', s.cal.active, true); s.cal.end(1); check('closing gives the microphone back', [s.cal.active, s.mic], [false, [true, false]]);
  s.cal.end(1); check('closing twice', s.mic.length, 2);
  s = session({ hear: { ready: () => false } }); check('no models', [s.cal.start(1).ok, s.mic], [false, []]);
  s = session(); s.cal.start(1); s.cal.rec('e1'); s.feed(loud, 12); check('waits for the microphone to settle', s.cal.status().phase, 'wait'); s.feed(loud, 3); check('then records', s.cal.status().phase, 'rec');
  s.feed(loud, 28); check('a take', s.cal.stop(), { id: 'e1', ok: true }); check('kept', s.cal.status().have, ['e1']);
  check('muted microphone', /almost no sound/.test(s.take('e2', none).error), true); check('a bad take is not kept', s.cal.status().have, ['e1']);
  check('a bad retake does not replace a good one', [s.take('e1', none).ok, s.cal.status().have], [false, ['e1']]);
  let threw = ''; try { s.cal.rec('../x'); } catch (e) { threw = e.message; } check('unknown step', [threw, s.cal.status().phase], ['unknown step', 'idle']);
  s.cal.rec('t1'); check('one at a time', s.cal.rec('t2').ok, false); s.cal.stop();
  s.t += 5000; check('no sound arriving', s.cal.status().silent, true); s.cal.rec('t1'); s.feed(loud, 10); check('settles again after a break', s.cal.status().phase, 'wait');
  s = session(); s.cal.start(1); s.feed(none, 13); s.cal.rec('room'); s.feed(none, 2 + 60); check('a timed step ends itself', [s.cal.status().phase, s.cal.status().done], ['idle', { id: 'room', ok: true }]);
  s.cal.rec('e1'); s.feed(loud, 2000); check('a forgotten take ends', [s.cal.status().phase, s.cal.status().done.ok], ['idle', true]);
  s = session(); s.cal.start(1); s.feed(none, 13); const f = Int16Array.from(loud); s.cal.rec('e1'); for (let i = 0; i < 32; i++) s.feed(f); f.fill(0); check('frames are copied', s.cal.stop().ok, true);
});
await part('working it out', async () => {
  let got; let s = session({ fit: async t => { got = t; return { ...good, good: true, after: { missed: 0 }, real: [], warn: [] }; } }); s.all();
  const r = await s.cal.run(); check('every take goes in', Object.keys(got).length, STEPS.length); check('good: kept and on', [r.ok, r.used, s.kept.length, Object.keys(s.kept[0]).sort()], [true, true, 1, ['at', 'config', 'measured', 'print']]);
  check('the print is not given to the page', JSON.stringify(r).includes('print'), false); check('recordings are dropped', s.cal.status().have, []);
  s = session({ fit: async () => ({ ...good, good: false, after: {}, real: [], warn: [] }) }); s.all(); const r2 = await s.cal.run(); check('not good: not switched on', [r2.ok, r2.used, s.kept.length], [true, false, 0]); check('unless asked', [s.cal.use().ok, s.kept.length], [true, 1]);
  s = session({ fit: async () => ({ ...good, config: { ...good.config, enter: 1.19 }, good: true }) }); s.all(); const r3 = await s.cal.run(); check('nonsense is refused', [r3.ok, s.kept.length, s.cal.use().ok], [false, 0, false]);
  s = session({ fit: async () => { throw new Error('boom'); } }); s.all(); check('a failure is told', await s.cal.run(), { ok: false, error: 'boom' }); check('and can be tried again', s.cal.status().phase, 'idle');
  let done; s = session({ fit: () => new Promise(ok => { done = ok; }) }); s.all(); const p = s.cal.run(); check('busy', [s.cal.status().phase, s.cal.rec('e1').ok, (await s.cal.run()).ok], ['busy', false, false]);
  s.cal.end(1); done({ ...good, good: true }); check('closed meanwhile: nothing is kept', [(await p).ok, s.kept.length], [false, 0]);
  s = session(); s.all(); await s.cal.run(); s.take('e1'); check('a new take forgets the last result', s.cal.use().ok, false);
});
await part('trying it', () => {
  let s = session(); s.cal.start(1); check('nothing to try yet', s.cal.try(true).ok, false); s.saved = good; check('on', s.cal.try(true).ok, true); s.feed(loud); check('shows', [s.cal.status().phase, s.cal.status().try.state, s.cal.status().try.needs], ['try', 'me', 0.34]);
  check('no recording meanwhile', s.cal.rec('e1').ok, false); s.cal.try(false); check('off', s.cal.status().try, null);
});
await part('live', () => {
  const make = (o = {}) => { const s = { t: 0, saved: good, on: true, sent: [], ends: 0, failed: 0, built: 0 }; let boom = false; s.boom = () => { boom = true; };
    s.live = createLive({ saved: () => s.saved, on: () => s.on, send: p => s.sent.push(p), end: () => s.ends++, failed: () => s.failed++, now: () => s.t, hear: { ready: () => true, valid, createDetector: () => Object.assign(() => true, { reset() {} }),
      createHearing: () => { s.built++; return pcm => { if (boom) throw new Error('x'); return { send: [{ pcm }], commit: pcm[0] === 7, state: 'me' }; }; } }, ...o }); s.feed = (p = loud) => { s.t += 100; s.live.frame(p); }; return s; };
  let s = make(); s.feed(); const end = Int16Array.from(loud); end[0] = 7; s.feed(end); check('frames and ends pass on', [s.sent.length, s.ends, s.built], [2, 1, 1]);
  s.saved = { ...good }; s.feed(); check('a new calibration is picked up', s.built, 2); s.t += 2000; s.feed(); check('starts clean after the microphone was off', s.built, 3);
  check('off', [(s.on = false, s.live.on), (s.on = true, s.saved = null, s.live.on), (s.saved = { ...good, config: { ...good.config, enter: 2 } }, s.live.on)], [false, false, false]);
  s = make(); check('on', s.live.on, true); s.boom(); s.feed(); check('an error hands back to the usual hearing, and says so', [s.live.on, s.failed], [false, 1]);
  check('no models', make({ hear: { ready: () => false, valid } }).live.on, false);
});
// the real 'pcm' and 'utterance-end' handlers from main.js
await part('main: which hearing is used', () => {
  const M = R('main.js'), src = cut(M, 'let wake = null;\n', '// ---------- first-run setup') + cut(M, 'function gateOpen()', 'function enrolCancel()');
  const make = () => { const h = {}, sent = [], c = vm.createContext({ ears: { on: true, ready: true, ws: { readyState: 1, send: () => sent.push('commit') }, send: () => sent.push('pcm'), flush() {} }, areas: { local: { talkMode: 'open' } }, area: () => ({ set() {} }), setupLive: () => false, storageListeners: [], shell: null, process: { env: {} }, Buffer, Int16Array, Date, setTimeout: () => 0, clearTimeout() {}, log() {}, ipcMain: { on: (k, f) => { h[k] = f; } }, voiceid: { available: () => true, join: f => new Int16Array(f.length * 1600), embed: () => [1], similarity: () => 1, THRESHOLDS: { normal: 0.65 }, average: x => x[0] } }); vm.runInContext(src + '\nglobalThis.vid = vid;', c); return { c, h, sent, go: () => { h.pcm(null, loud.buffer.slice(0)); h['utterance-end'](); return sent.splice(0); } }; };
  let m = make(); check('calibration not there at all: as before', m.go(), ['pcm', 'commit']); m.c.vid.live = { on: false }; m.c.vid.cal = { active: false }; check('off: as before', m.go(), ['pcm', 'commit']);
  m.c.vid.live = { on: true }; check('on: the loudness detector sends nothing', m.go(), []); m.c.vid.live = { on: false }; check('failed or turned off: back at once', m.go(), ['pcm', 'commit']);
  m.c.vid.cal = { active: true }; check('while calibrating nothing is sent', m.go(), []);
  check('frames only from the shell, and only when asked for', /if \(e\.sender !== shell\?\.webContents\) return;\n  if \(!vid\.cal\.active && \(vid\.enrol \|\| !ears\.on \|\| !vid\.live\.on( \|\| ptt\.held)?\)\) return;/.test(M), true);
  check('pages never get the print by broadcast', /'voicePrint', 'voicePrintCal'(, '\w+')*\]\.includes/.test(M), true);
  check('pages never get phone numbers by broadcast', /'phone', 'guardian'\]\.includes/.test(M), true);
});
// long-running: a TV on all day must not grow memory or cost
await part('hours of it', () => { const h = createHearing({ print: [1], config: good.config, detect: () => true, embed: () => [0.1] }); let max = 0; for (let i = 0; i < 36000; i++) max = Math.max(max, h(loud).send.length); check('an hour of someone else', max, 0); });
console.log(bad ? `${bad} FAILED of ${n}` : `hearing ok (${n} checks)`);
process.exit(bad ? 1 : 0);
