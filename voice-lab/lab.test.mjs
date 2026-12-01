// node lab.test.mjs: the lab itself (no window, no microphone, no network, no keys)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { EventEmitter } from 'node:events';
import { openStore, findSpeech, readWav, wavBytes, RATE, FRAME, LAB } from './store.mjs';
import { createBaseline, pieces, cut } from './baseline.mjs';
import { wer, scoreClip, total } from './score.mjs';
import { mix, level } from './mix.mjs';
import { transcribe, url, NOVA } from './stt.mjs';
import { baselineReport } from './report.mjs';
import { createServer } from './server.mjs';
import { PROMPTS } from './prompts.mjs';
import { createHearing, runClip, createDetector } from './pipeline.mjs';
import { openCalib, calibrate, lowest } from './calibrate.mjs';
import { STEPS } from './steps.mjs';
import * as voiceid from '../browser/voiceid.js';
let bad = 0, n = 0;
const check = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const part = async (name, f) => { try { await f(); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.stack}`); } };
const fails = async f => { try { await f(); return ''; } catch (e) { return e.message; } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-lab-test-'));
// a "voice" is a steady tone; the fake Voice ID tells them apart by pitch
const tone = (secs, hz, amp = 0.2) => Int16Array.from({ length: Math.round(secs * RATE) }, (_, i) => Math.sin(i * 2 * Math.PI * hz / RATE) * amp * 32767);
const quiet = s => new Int16Array(Math.round(s * RATE)), seq = (...a) => Int16Array.from(a.flatMap(x => [...x]));
const ME = 200, OTHER = 900, crossings = p => { let c = 0; for (let i = 1; i < p.length; i++) if ((p[i] >= 0) !== (p[i - 1] >= 0)) c++; return c; };
const fakeVoice = { THRESHOLDS: { relaxed: 0.55, normal: 0.65, strict: 0.75 }, available: () => true, join: f => { const b = Buffer.concat(f); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, embed: p => { const me = p.slice(p.length - Math.floor(p.length / 2)), c = crossings(me) / me.length * RATE / 2; return c < 500 ? [1, 0] : [0, 1]; }, similarity: (a, b) => a[0] * b[0] + a[1] * b[1], average: l => l[0] };
const base = o => createBaseline({ wake: false, fakeVoice, enrol: [1, 2, 3].map(() => seq(quiet(0.5), tone(2.5, ME))), ...o });
const span = (r, a, b) => r.sent.filter(s => s.frame * 0.1 >= a && s.frame * 0.1 < b).length / ((b - a) * 10);

await part('words', () => {
  check('same', wer('Nova, open YouTube!', 'nova open youtube'), { errors: 0, words: 3 });
  check('one of each', wer('a b c d', 'a x d e'), { errors: 3, words: 4 });
  check('nothing heard', wer('a b', ''), { errors: 2, words: 2 });
  check('only extra', wer('', 'a b'), { errors: 2, words: 0 });
});
await part('wav', () => { const f = path.join(tmp, 'a.wav'), p = tone(0.3, 300); fs.writeFileSync(f, wavBytes(p)); check('round trip', [...readWav(f)].join() === [...p].join(), true); });
await part('finding speech', () => check('two stretches', findSpeech(seq(quiet(1), tone(1, ME), quiet(1), tone(0.5, ME), quiet(1))).map(s => [s.start, s.end]), [[1, 2], [3, 3.5]]));
await part('mixing', () => {
  for (const db of [10, 5, 0, -5]) { const u = seq(tone(1, ME, 0.1), quiet(1)), o = seq(quiet(1), tone(1, OTHER, 0.3)), m = mix(u, o, db); check(`${db} dB`, Math.round(20 * Math.log10(level(m.pcm, [{ start: 0.1, end: 0.9 }]) / level(m.pcm, [{ start: 1.1, end: 1.9 }])) * 10) / 10, db); }
  const loud = mix(tone(1, ME, 0.9), tone(1, OTHER, 0.9), 0); check('no wrap-around', Math.max(...loud.pcm.map(Math.abs)) <= 32767 && loud.scale < 1, true);
  check('silent clip refused', /silent/.test(await0(() => mix(quiet(1), tone(1, ME), 0))), true);
});
function await0(f) { try { f(); return ''; } catch (e) { return e.message; } }
await part('cutting Nova code', () => { check('moved', /cannot find/.test(await0(() => cut('abc', 'x', 'c'))), true); check('twice', /more than once/.test(await0(() => cut('a b a b', 'a', 'b'))), true); });

await part('baseline: the detector', () => {
  const b = base({});
  check('0.5 s pause is one sentence', b.run(seq(quiet(1), tone(1, ME), quiet(0.5), tone(1, ME), quiet(1))).commits.length, 1);
  check('0.7 s pause is two', b.run(seq(quiet(1), tone(1, ME), quiet(0.7), tone(1, ME), quiet(1))).commits.length, 2);
  check('it ends 0.6 s after', b.run(seq(quiet(1), tone(1, ME), quiet(1))).commits.map(c => c.t), [2.6]);
  check('quiet speech is missed', b.run(seq(quiet(1), tone(1, ME, 0.02), quiet(1))).sent.length, 0);
  check('0.3 s lead-in', Math.min(...b.run(seq(quiet(1), tone(1, ME))).sent.map(s => s.frame)), 7);
  check('silence', b.run(quiet(5)).sent.length, 0);
  const a = seq(quiet(1), tone(1, ME)), strip = r => JSON.stringify([r.sent, r.commits]); const first = strip(b.run(a)); b.run(tone(30, OTHER)); check('clips do not affect each other', strip(b.run(a)) === first, true);
});
await part('baseline: Voice ID', () => {
  const b = base({ voiceId: 'normal' }), me = seq(quiet(1), tone(2, ME), tone(3, OTHER), quiet(1)), other = seq(quiet(1), tone(2, OTHER), tone(3, ME), quiet(1));
  const r = b.run(me); check('user first: the bystander gets through', [span(r, 1, 3), span(r, 3, 6)], [1, 1]);
  check('bystander first: the user is dropped', b.run(other).sent.length, 0);
  check('bystander alone is dropped', b.run(seq(quiet(1), tone(3, OTHER), quiet(1))).sent.length, 0);
  check('Voice ID off: bystander is sent', base({}).run(seq(quiet(1), tone(3, OTHER), quiet(1))).commits.length, 1);
  check('enrolment too short', /enrolment failed/.test(await0(() => base({ voiceId: 'normal', enrol: [tone(0.5, ME)] }))), true);
});
await part('baseline: the wake gate', () => {
  let hit; const fakeWake = ({ onHit }) => { hit = onHit; return { feed: p => { if (crossings(p) / p.length * RATE / 2 > 500) hit('NOVA'); }, setName() {} }; };
  const b = base({ wake: true, fakeWake });
  check('no name, nothing sent', b.run(seq(quiet(1), tone(2, ME), quiet(1))).sent.length, 0);
  const r = b.run(seq(quiet(1), tone(0.5, OTHER), tone(1, ME), quiet(5), tone(1, ME), quiet(1))); check('name opens it, and it stays open for anyone', r.commits.length, 2);
  check('it shuts again', b.run(seq(quiet(1), tone(0.5, OTHER), quiet(25), tone(1, ME), quiet(1))).commits.length, 1);
});
await part('scoring', () => {
  const clip = { kind: 'scene', secs: 6, lines: [{ who: 'a', text: 'Nova open YouTube' }, { who: 'b', text: 'hello there' }], segments: [{ who: 'a', line: 0, start: 0, end: 2 }, { who: 'b', line: 1, start: 3, end: 5 }] };
  const R = (list, commits = [2.6]) => ({ sent: list.flatMap(([a, b, n = 0]) => Array.from({ length: Math.round((b - a) * 10) }, (_, i) => ({ frame: Math.round(a * 10) + i, n, t: 0 }))), commits: commits.map(t => ({ t })), cpu: 0 });
  const s = (r, ps) => scoreClip(clip, r, 'a', ps), state = r => s(r).phrases[0].state;
  check('perfect', [state(R([[0, 2]])), +s(R([[0, 2]])).leak.toFixed(2), s(R([[0, 2]])).leakCommands], ['ok', 0, 0]);
  check('dropped', state(R([])), 'dropped'); check('clipped', state(R([[0, 1]])), 'clipped'); check('split', state(R([[0, 1, 0], [1, 2, 1]], [1, 2])), 'split'); check('no end', state(R([[0, 2]], [])), 'no end');
  const l = s(R([[0, 2, 0], [3, 5, 1]], [2.6, 5.6])); check('leak', [+l.leak.toFixed(2), +l.them.toFixed(2), l.leakCommands, l.theirPhrases], [2, 2, 1, 1]);
  check('the bystander as user', scoreClip(clip, R([[0, 2]]), 'b').phrases[0].state, 'dropped');
  check('delay', +s(R([[0, 2]])).phrases[0].delay.toFixed(2), 0.6);
  check('words', s(R([[0, 2]]), [{ text: 'Nova open YouTube' }]).words.exact, 1);
  check('a bystander’s words count against', s(R([[0, 2]]), [{ text: 'Nova open YouTube hello there' }]).words.errors, 2);
  check('totals', [total([s(R([])), s(R([[0, 2]]))]).all.dropped, total([]).clips], [1, 0]);
  const over = { ...clip, segments: [{ who: 'a', line: 0, start: 0, end: 2 }, { who: 'b', line: 1, start: 1, end: 3 }] }, o = scoreClip(over, R([[0, 2]]), 'a'); check('overlap is counted apart', [+o.overlap.toFixed(1), +o.leak.toFixed(1)], [1, 0]);
});

const store = openStore(path.join(tmp, 'data'));
await part('recordings and consent', async () => {
  check('consent is needed', await fails(() => store.addSpeaker({ code: 'a', consent: true })), 'both consents are needed');
  check('odd code', /code/.test(await fails(() => store.addSpeaker({ code: '../x', consent: true, upload: true }))), true);
  for (const code of ['a', 'b']) store.addSpeaker({ code, consent: true, upload: true });
  check('unknown speaker', await fails(() => store.addClip({ kind: 'command', speaker: 'z' }, tone(1, ME))), 'z has not consented');
  check('a scene with a stranger', await fails(() => store.addClip({ kind: 'scene', speaker: 'a', lines: [{ who: 'z', text: 'x' }] }, tone(1, ME))), 'z has not consented');
  const c = store.addClip({ kind: 'scene', speaker: 'a', lines: [{ who: 'a', text: 'x' }, { who: 'b', text: 'y' }] }, seq(quiet(1), tone(3, ME)));
  check('a scene starts unchecked', c.checked, false);
  check('both lines need times', await fails(() => store.setSegments(c.id, [{ who: 'a', line: 0, start: 0, end: 1 }])), 'every line of a scene needs a time');
  check('time past the end', /wrong speaker or time/.test(await fails(() => store.setSegments(c.id, [{ who: 'a', line: 0, start: 0, end: 99 }]))), true);
  check('checked', store.setSegments(c.id, [{ who: 'a', line: 0, start: 0, end: 1 }, { who: 'b', line: 1, start: 1, end: 2 }]).checked, true);
  check('id cannot leave the folder', await fails(() => store.wav('../../x')), 'bad clip id');
  const own = store.addClip({ kind: 'command', speaker: 'b', lines: [{ who: 'b', text: 'y' }] }, tone(1, OTHER));
  store.cachePut('f'.repeat(64), { text: 'y', clips: [c.id] }); store.cachePut('e'.repeat(64), { text: 'y', clips: [own.id] }); store.report('r', {});
  store.deleteSpeaker('a');
  check('deleting a speaker', [store.speakers().map(s => s.code), store.clips().map(x => x.id), fs.existsSync(path.join(store.root, 'clips', c.id + '.wav')), store.cacheGet('f'.repeat(64)), store.cacheGet('e'.repeat(64)).text, fs.existsSync(path.join(store.root, 'reports'))], [['b'], [own.id], false, null, 'y', false]);
  store.addSpeaker({ code: 'a', consent: true, upload: true });
  store.addClip({ kind: 'scene', speaker: 'a', lines: [{ who: 'a', text: 'x' }, { who: 'b', text: 'y' }] }, tone(1, ME));
  store.deleteSpeaker('b'); check('the second person in a scene', [store.clips().length, store.speakers().map(s => s.code)], [0, ['a']]);
  store.deleteSpeaker('a'); check('nothing left', fs.readdirSync(store.root).flatMap(d => fs.readdirSync(path.join(store.root, d))), []);
});
await part('Scribe', async () => {
  const KEY = 'sk_test_secret_123'; let opened = 0, got = 0, mode = 'ok';
  class WS extends EventEmitter { constructor(u, o) { super(); opened++; this.h = o.headers; setImmediate(() => mode === 'fail' ? this.emit('error', new Error('refused ' + KEY)) : this.say({ message_type: 'session_started' })); } say(m) { this.emit('message', JSON.stringify(m), false); } send(s) { const m = JSON.parse(s); got += Buffer.from(m.audio_base_64, 'base64').length; if (!m.commit) return; if (mode === 'hang') return; setImmediate(() => { this.say({ message_type: 'partial_transcript', text: 'nova op' }); this.say({ message_type: 'committed_transcript', text: mode === 'empty' ? '' : 'Nova open YouTube' }); }); } close() { this.emit('close', 1000); } }
  const go = (p, o) => transcribe(store, p, { WebSocket: WS, key: KEY, pace: 0, clips: ['c1'], ...o }), a = tone(0.55, ME);
  check('text', (await go(a)).text, 'Nova open YouTube'); check('all the sound, once', got, a.length * 2);
  check('paid for once', [(await go(a, { clips: ['c2'] })).cached, opened], [true, 1]);
  check('both clips remembered', Object.values(fs.readdirSync(path.join(store.root, 'cache')).map(f => JSON.parse(fs.readFileSync(path.join(store.root, 'cache', f))).clips))[0], ['c1', 'c2']);
  await go(a, { config: { ...NOVA, keyterms: ['Nova', 'Swiggy'] } }); check('other settings, asked again', opened, 2);
  mode = 'empty'; check('empty final means the preview', (await go(tone(0.4, ME))).text, 'nova op');
  mode = 'fail'; const e = await fails(() => go(tone(0.3, ME))); check('the key is not in errors', [e.includes(KEY), e], [false, 'refused [key]']);
  mode = 'hang'; check('no answer is an error, not silence', /no answer/.test(await fails(() => go(tone(0.2, ME), { timeout: 50 }))), true);
  check('the key is not on disk', fs.readdirSync(path.join(store.root, 'cache')).some(f => fs.readFileSync(path.join(store.root, 'cache', f), 'utf8').includes(KEY)), false);
  check('failures are not cached', fs.readdirSync(path.join(store.root, 'cache')).length, 3);
  const main = fs.readFileSync(path.join(LAB, '../browser/main.js'), 'utf8'); check('same address as Nova', main.includes(url(NOVA).split('&language_code')[0]), true);
});
await part('server', async () => {
  const srv = createServer(store); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const ask = (method, p, headers = {}, body) => new Promise((ok, no) => { const q = http.request({ port, host: '127.0.0.1', method, path: p, headers: { host: `localhost:${port}`, ...headers } }, r => { const b = []; r.on('data', c => b.push(c)); r.on('end', () => ok([r.statusCode, Buffer.concat(b)])); }); q.on('error', no); q.end(body); });
  const H = { 'x-voice-lab': '1' }, code = async (...a) => (await ask(...a))[0];
  try {
    check('page', await code('GET', '/'), 200); check('worklet is Nova’s own', (await ask('GET', '/mic-worklet.js'))[1].equals(fs.readFileSync(path.join(LAB, '../browser/mic-worklet.js'))), true);
    check('another host name', await code('GET', '/api/state', { host: 'evil.com' }), 403); check('another site', await code('GET', '/api/state', { origin: 'http://evil.com' }), 403);
    check('no header', await code('DELETE', '/api/speakers/a'), 403);
    check('keys cannot be fetched', [await code('GET', '/../extension/keys.local.json'), await code('GET', '/extension/keys.local.json'), await code('GET', '/%2e%2e/extension/keys.local.json')], [404, 404, 404]);
    check('add', await code('POST', '/api/speakers', H, JSON.stringify({ code: 'a', consent: true, upload: true })), 200);
    const pcm = tone(1, ME), [c, b] = await ask('POST', '/api/clips', { ...H, 'x-meta': encodeURIComponent(JSON.stringify({ kind: 'command', speaker: 'a', lines: [{ who: 'a', text: 'ಹಲೋ …' }] })) }, Buffer.from(pcm.buffer)), clip = JSON.parse(b);
    check('save', [c, clip.lines[0].text, [...store.pcm(clip.id)].join() === [...pcm].join()], [200, 'ಹಲೋ …', true]);
    check('wav back', (await ask('GET', `/api/clips/${clip.id}/wav`))[0], 200); check('bad json', await code('POST', '/api/speakers', H, '{'), 500); check('bad id', await code('GET', '/api/clips/x/wav'), 400);
    check('delete', [await code('DELETE', '/api/speakers/a', H), store.clips().length], [200, 0]);
  } finally { srv.close(); }
});
await part('prompts', () => { const ids = PROMPTS.map(p => p.id); check('ids are unique', new Set(ids).size, ids.length); check('no dots in what is compared', PROMPTS.some(p => p.lines.some(l => l.text.includes('...'))), false); check('counts', ['enrol', 'slow', 'scene'].map(k => PROMPTS.filter(p => p.kind === k).length), [3, 10, 10]); });
// the real models on the two wavs that come with the wake word
await part('smoke: real models', async () => {
  const dir = path.join(LAB, '../browser/models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01/test_wavs'), a = readWav(path.join(dir, '0.wav')), b = readWav(path.join(dir, '1.wav'));
  const st = openStore(path.join(tmp, 'smoke')); st.addSpeaker({ code: 'a', consent: true, upload: true });
  // one long wav, cut into 3 takes of 2.5 s for enrolment; the other wav as a command
  for (let k = 0; k < 3; k++) st.addClip({ kind: 'enrol', prompt: `enrol${k + 1}`, speaker: 'a', session: '1', lines: [{ who: 'a', text: 'x' }] }, b.slice(k * 2.5 * RATE, (k + 1) * 2.5 * RATE));
  st.addClip({ kind: 'command', speaker: 'a', session: '2', lines: [{ who: 'a', text: 'x' }] }, a);
  const run = async () => JSON.stringify(await baselineReport(st, { log() {}, modes: ['off', 'normal'] }), (k, v) => k === 'cpu' ? 0 : v), one = await run(), rows = JSON.parse(one);
  check('four rows', rows.map(r => [r.voiceId, r.wake]), [['off', true], ['off', false], ['normal', true], ['normal', false]]);
  check('no name in it, so nothing leaves', rows[0].total.all.dropped, 1); check('gate off: it is sent', rows[1].total.all.dropped, 0);
  check('the same twice', await run() === one, true);
  const real = createBaseline({ wake: false }), r = real.run(a); check('pieces match the commits', pieces(a, r).length, new Set(r.sent.map(s => s.n)).size);
  console.log('  smoke:', rows.map(x => `${x.voiceId}/${x.wake ? 'wake' : 'open'} lost=[${x.lost}] dropped ${x.total.all.dropped}/${x.total.all.n}`).join('; '));
});

await part('new hearing: rules', () => {
  const cfg = { window: 1, enter: 0.6, leave: 0.5, ease: 0.1, pause: 0.8, gate: 0 }, go = (p, c = {}) => runClip(p, { print: [1, 0], config: { ...cfg, ...c }, detect: f => Math.max(...f) > 500, embed: (_k, x) => fakeVoice.embed(x) });
  const alone = go(seq(quiet(1), tone(2, ME), quiet(2)));
  check('the user is sent, with a lead-in', [span(alone, 1, 3), Math.min(...alone.sent.map(s => s.frame)), alone.commits.length], [1, 6, 1]);
  check('never the same frame twice, in order', alone.sent.every((s, i) => !i || s.frame > alone.sent[i - 1].frame), true);
  const me = go(seq(quiet(1), tone(2, ME), tone(4, OTHER), quiet(1))); check('user first: the bystander is cut off', [span(me, 1, 3), span(me, 4.5, 7), me.commits.length], [1, 0, 1]);
  const other = go(seq(quiet(1), tone(3, OTHER), tone(3, ME), quiet(2))); check('bystander first: the user still gets through', [span(other, 1, 2.5), span(other, 5, 7)], [0, 1]);
  check('bystander alone', go(seq(quiet(1), tone(3, OTHER), quiet(2))).sent.length, 0);
  check('a short word', go(seq(quiet(1), tone(0.4, ME), quiet(2))).commits.length, 1); check('a short word from someone else', go(seq(quiet(1), tone(0.4, OTHER), quiet(2))).sent.length, 0);
  check('the pause is a setting', [0.8, 1.2].map(pause => go(seq(quiet(1), tone(1, ME), quiet(1), tone(1, ME), quiet(2)), { pause }).commits.length), [2, 1]);
  for (const n of [0.5, 0.6, 0.7, 0.9, 1.0]) check(`a ${n} s answer just under the bar`, runClip(seq(quiet(1), tone(n, ME), quiet(2)), { print: [1, 0], config: cfg, detect: f => Math.max(...f) > 500, embed: () => [0.55, 0] }).commits.length, 1);
  check('a long stretch just under the bar gets no allowance', runClip(seq(quiet(1), tone(4, OTHER), quiet(2)), { print: [1, 0], config: cfg, detect: f => Math.max(...f) > 500, embed: () => [0.55, 0] }).sent.length, 0);
  check('too faint to be the user', go(seq(quiet(1), tone(2, ME, 0.05), quiet(2)), { gate: 0.1 }).sent.length, 0);
});
await part('calibration: checks on each take', async () => {
  const c = openCalib(path.join(tmp, 'takes'));
  check('muted', /almost no sound/.test(await fails(() => c.save('t1', quiet(3)))), true); check('too short to enrol', /whole line/.test(await fails(() => c.save('e1', seq(quiet(1), tone(0.5, ME), quiet(1))))), true);
  check('no background voices', /barely heard/.test(await fails(() => c.save('bg', quiet(20)))), true); check('unknown step', await fails(() => c.save('../x', tone(1, ME))), 'unknown step'); check('nothing kept', c.have(), []);
  check('not finished', /still missing/.test(await fails(() => calibrate(c))), true);
});
await part('calibration: the threshold never locks the user out', () => {
  check('far apart: just above the background', +lowest([0.05, 0.1, 0.2], [0.6, 0.7, 0.8]).toFixed(2), 0.18 < 0.2 ? 0.2 : 0.18);
  check('a background like the user', lowest([0.8, 0.9, 0.95], [0.55, 0.7, 0.8]) < 0.55, true);
  check('no voices found', lowest([], []) <= 0.6, true);
  for (let k = 0; k <= 10; k++) for (let m = 4; m <= 10; m++) if (lowest([k / 10], [m / 10]) > m / 10 - 0.09 || lowest([k / 10], [m / 10]) > 0.6) check(`background ${k / 10}, user ${m / 10}`, 'locked out', 'passes');
});
await part('calibration: old takes lose the switch-on noise, new ones are whole', () => {
  const c = openCalib(path.join(tmp, 'old')), p = seq(quiet(1), tone(2, ME), quiet(1)), f = path.join(tmp, 'old', 'calibration', 't1.wav');
  c.save('t1', p); check('new', c.pcm('t1').length, p.length); fs.rmSync(f + '.ok'); check('old', c.pcm('t1').length, p.length - 0.75 * RATE); check('both files deleted', (c.clear(), fs.existsSync(f)), false);
});
await part('calibration: two real voices', async () => {
  const dir = path.join(LAB, '../browser/models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01/test_wavs'), bg = readWav(path.join(dir, '0.wav')), me = readWav(path.join(dir, '1.wav')), c = openCalib(path.join(tmp, 'calib'));
  const bit = (a, n) => seq(quiet(0.6), me.slice(a * RATE, (a + n) * RATE), quiet(0.6)), at = { e1: [0, 3.5], e2: [3.5, 3.5], e3: [7, 3], e4: [10, 2.5], t1: [1, 2], t2: [4.2, 0.6], t3: [8, 2], t4: [5, 1.5], h1: [12.5, 2], h2: [14.6, 0.6], h3: [13.5, 2.5], h4: [14.5, 1.8] };
  for (const [id, a] of Object.entries(at)) c.save(id, bit(...a));
  let hiss = 1; const room = Int16Array.from({ length: 6 * RATE }, () => ((hiss = (hiss * 16807) % 2147483647) % 41) - 20); c.save('room', room);
  const loop = new Int16Array(20 * RATE); for (let i = 0; i < loop.length; i++) loop[i] = bg[i % bg.length] * 0.5; c.save('bg', loop);
  for (const [id, like] of [['n1', 'h1'], ['n2', 'h4']]) { const p = c.pcm(like); c.save(id, Int16Array.from(p, (v, i) => Math.max(-32768, Math.min(32767, v + loop[i])))); }
  const t = Date.now(), r = calibrate(c), took = (Date.now() - t) / 1000, show = s => s && `missed ${s.missed}/${s.lines} (alone ${s.aloneMissed}), split ${s.split}, no end ${s.noEnd}, leak ${s.leak.toFixed(1)}/${s.them.toFixed(1)} s`;
  console.log(`  calibrated in ${took.toFixed(0)} s:`, JSON.stringify(r.config), JSON.stringify(r.measured), r.warn); for (const k of ['off', 'today', 'after']) console.log(`  ${k.padEnd(6)}`, show(r[k]), JSON.stringify(r[k]?.byScene)); console.log('  noisy takes', r.real.map(x => x.heard));
  check('lets in less than today without Voice ID', r.after.leak < r.off.leak * 0.5, true);
  check('saved', c.result().config, r.config); const again = calibrate(c); check('the same twice', JSON.stringify([again.config, again.after]) === JSON.stringify([r.config, r.after]), true);
  // changing what it is tested on must not change what it chose
  c.save('h1', bit(2, 3)); check('held-out lines do not steer it', JSON.stringify(calibrate(c).config) === JSON.stringify(r.config), true);
  c.save('t1', bit(2, 2)); check('a new take forgets the old result', c.result(), null);
  c.clear(); check('deleting leaves nothing', [c.have(), c.result(), fs.readdirSync(path.join(tmp, 'calib', 'calibration'))], [[], null, []]);
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED of ${n}` : `ALL PASS (${n} checks)`);
process.exit(bad ? 1 : 0);
