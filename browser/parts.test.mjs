// node parts.test.mjs: pieces of the browser run on their own, with Electron, the network and the microphone stubbed (no window, no keys)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-parts-')), z = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const part = async (name, f) => { try { await f(); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message}`); } };
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error(`cannot find ${i < 0 ? a : b}`); return s.slice(i, j); };
const stub = path.join(tmp, 'electron.mjs');
fs.mkdirSync(path.join(tmp, 'extensions'));
fs.writeFileSync(stub, `export const app = { getPath: () => ${JSON.stringify(tmp)} }; export const all = []; export const safeStorage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => String(b) };
export const session = { fromPartition: () => ({ extensions: { getAllExtensions: () => [...all], removeExtension: id => all.splice(all.findIndex(e => e.id === id), 1) } }) };`);
const load = f => { const p = path.join(tmp, f.replace('.js', '.mjs')); fs.writeFileSync(p, R('browser/' + f).replace("'electron'", `'${pathToFileURL(stub).href}'`).replace(/'\.\/(safefile|unzip|platform)\.js'/g, (_m, n) => `'${pathToFileURL(path.join(ROOT, 'browser', n + '.js')).href}'`)); return import(pathToFileURL(p).href); };

await part('B1 forgetting a login', async () => {
  const V = await load('vault.js'), put = async () => { for (const o of ['https://x.com', 'https://netflix.com', 'https://fedex.com', 'https://www.mail.google.com', 'https://accounts.google.com']) await V.offer(o + '/', 'u', 'p', async () => true); };
  const left = async n => { await put(); const r = V.forget(n); return [r.ok, V.sites().sort().join(' ')]; };
  check('x.com', await left('x.com'), [true, 'accounts.google.com fedex.com mail.google.com netflix.com']);
  check('Netflix', await left('Netflix'), [true, 'accounts.google.com fedex.com mail.google.com x.com']);
  check('google (both)', await left('google'), [true, 'fedex.com netflix.com x.com']);
  check('a full address', await left('https://www.fedex.com/login'), [true, 'accounts.google.com mail.google.com netflix.com x.com']);
  for (const n of ['', 'com', 'ex', 'flix', '.']) check(`"${n}" forgets nothing`, await left(n), [false, 'accounts.google.com fedex.com mail.google.com netflix.com x.com']);
});
await part('B2 forgetting a memory', async () => {
  const src = cut(R('extension/background.js'), '  const fg = t.match(', '  // "bigger text"');
  const left = async (said, prefs) => { let kept = prefs, msg; const c = vm.createContext({ t: said, reply: m => (msg = m), chrome: { storage: { local: { get: async () => ({ prefs }), set: async o => { kept = o.prefs; } } } } }); await vm.runInContext(`(async () => {${src}})()`, c); return [...kept]; };
  const P = ['I like tea', 'I like indie music', 'always skip ads', 'I like window seats', 'my dog is called Tea'];
  check('i like tea', await left('forget that i like tea', P), ['I like indie music', 'always skip ads', 'I like window seats', 'my dog is called Tea']);
  check('window seats', await left('forget about window seats', P), P.filter(p => !/window/.test(p)));
  check('about the ads', await left('forget about the ads', P), P.filter(p => !/ads/.test(p)));
  for (const s of ['forget that i like', 'forget that', 'forget it', 'forget about coffee', 'forget a']) check(s, await left(s, P), P);
});
await part('B3 bookmarks and extensions', async () => {
  const F = await load('features.js'), st = {}; F.init(st, () => {});
  const left = async q => { st.bookmarks = ['Amazon', 'Maps', 'Gmail', 'Wikipedia', 'Amma recipes', 'Amma songs'].map(t => ({ title: t, url: `https://${t.toLowerCase().replace(/ /g, '')}.com/` })); const r = await F.run('unbookmark', q); return [r.ok, 6 - st.bookmarks.length]; };
  for (const [q, want] of [['ma', [false, 0]], ['maps', [true, 1]], ['Amazon', [true, 1]], ['amma recipes', [true, 1]], ['amma', [false, 0]], ['recipes', [true, 1]], ['https://gmail.com/', [true, 1]], ['com', [false, 0]]]) check(`remove bookmark ${q}`, await left(q), want);
  const X = await load('extensions.js'), { all } = await import(pathToFileURL(stub).href);
  const ext = async (q, o) => { all.splice(0, 9, { id: 'a', name: 'uBlock Origin', path: '/x/ubo' }, { id: 'b', name: 'uBlock Origin Lite', path: '/x/ubol' }, { id: 'c', name: 'Dark Reader', path: '/x/dark' }); const r = await X.remove(q, o); return [r?.ok ?? null, all.map(e => e.id).join('')]; };
  for (const [q, want] of [['uBlock Origin', [true, 'bc']], ['ublock origin lite', [true, 'ac']], ['ublock', [false, 'abc']], ['dark', [true, 'ab']], ['', [false, 'abc']]]) check(`remove extension ${q}`, await ext(q), want);
  check('installing over an old copy removes only that copy', await ext('ubo', { quiet: true }), [null, 'bc']);
  check('installing one whose file name is part of another name', await ext('dark reader', { quiet: true }), [null, 'abc']);
});
await part('B4 private downloads', async () => {
  const M = R('browser/main.js'), src = cut(M, M.includes('const taken = ') ? 'const taken = ' : 'function watchDownloads(', 'let getSettings, askUser;');
  const listed = priv => { const local = {}; let on; const c = vm.createContext({ features: { downloadDir: () => tmp }, fs, path, downloads: [], areas: { local }, area: () => ({ set: o => Object.assign(local, o) }), toBrain() {}, Date, Math, Map, Set }); vm.runInContext(src.replace('function watchDownloads', 'var watchDownloads = function'), c);
    c.watchDownloads({ on: (_e, f) => (on = f) }, priv); const item = { getFilename: () => 'a.pdf', setSavePath(p) { this.p = p; }, getURL: () => 'u', on() {}, once() {}, getTotalBytes: () => 1, getReceivedBytes: () => 1 }, two = { ...item }; on({}, item); on({}, two); return [(local.downloadList || []).length, item.p !== two.p]; };
  check('normal tab: listed, names differ', listed(false), [2, true]);
  check('private tab: not listed', listed(true)[0], 0);
  check('main passes it', /watchDownloads\(priv, true\)/.test(R('browser/main.js')), true);
});
await part('B5 and C3 microphone', async () => {
  const src = cut(R('browser/shell.js'), 'async function startMic() {', '// ---------- bookmarks: the bar'), head = 'var mic = null, micWanted = false, micStarting = null, playingId = null, userTalking = false, audio = null, ptt = { hold: false, held: false };';
  const make = () => { const s = { stopped: 0, opened: 0, ended: 0, pcm: 0, port: {} }; const el = { style: { setProperty() {} } };
    const c = vm.createContext({ navigator: { mediaDevices: { getUserMedia: async () => { s.opened++; await z(20); return { getTracks: () => [{ stop: () => s.stopped++ }] }; } } }, AudioContext: class { constructor() { this.audioWorklet = { addModule: () => z(5) }; } createMediaStreamSource() { return { connect() {} }; } close() {} }, AudioWorkletNode: class { constructor() { this.port = s.port; } },
      document: { documentElement: el }, console: { log() {} }, nova: { pcm: () => s.pcm++, utteranceEnd: () => s.ended++, on() {}, get: async () => ({}) }, novaLine: {}, Math }); vm.runInContext(head + src, c); return { s, c }; };
  let m = make(); m.c.startMic(); m.c.stopMic(); await z(60); check('off while starting: microphone closed', [m.s.opened - m.s.stopped, !!m.c.mic], [0, false]);
  m = make(); m.c.startMic(); m.c.startMic(); await z(60); check('started twice: one microphone', m.s.opened - m.s.stopped, 1);
  m = make(); m.c.startMic(); m.c.stopMic(); m.c.startMic(); await z(80); check('off and on while starting: one microphone, on', [m.s.opened - m.s.stopped, !!m.c.mic], [1, true]);
  m = make(); m.c.startMic(); await z(60); m.c.stopMic(); check('on, then off', [m.s.opened - m.s.stopped, !!m.c.mic], [0, false]);
  const feed = (m, levels) => { for (const rms of levels) m.s.port.onmessage({ data: { pcm: 0, rms } }); };
  m = make(); await m.c.startMic(); feed(m, Array(900).fill(0.05)); check('a fan for 90 s: the utterance ends, then it is ignored', [m.s.ended >= 1, m.s.pcm < 450], [true, true]);
  m = make(); await m.c.startMic(); feed(m, [...Array(20).fill(0.002), ...Array(30).fill(0.1), ...Array(10).fill(0.002)]); check('a normal sentence', m.s.ended, 1);
  m = make(); await m.c.startMic(); for (let k = 0; k < 60; k++) feed(m, [0.1, 0.12, 0.09, 0.1, 0.004, 0.1, 0.11, 0.1]); const before = m.s.pcm; feed(m, Array(8).fill(0.002)); feed(m, Array(5).fill(0.1)); check('after a 48 s speech she still hears', m.s.pcm > before + 4, true);
});
await part('hold Space to talk in the ticker and the pills', () => {
  const make = (pathname, takes = true) => { const h = {}, sent = []; const c = vm.createContext({ location: { pathname }, addEventListener: (k, f) => { (h[k] ||= []).push(f); }, require: () => ({ contextBridge: { exposeInMainWorld() {} }, ipcRenderer: { sendSync: (k, v) => { sent.push(k + v); return takes; }, send: k => sent.push(k), on() {}, invoke() {} } }) }); vm.runInContext(R('browser/shell-preload.cjs'), c);
    return { sent, n: Object.keys(h).length, key: (k, o = {}) => { let stopped = false; for (const f of h[k] || []) f({ code: 'Space', isTrusted: true, target: { tagName: 'DIV' }, preventDefault() { stopped = true; }, stopImmediatePropagation() {}, ...o }); return stopped; } }; };
  check('the shell keeps its own', make('/x/browser/shell.html').n, 0);
  let m = make('/x/browser/ticker.html'); check('held, repeated, let go', [m.key('keydown'), m.key('keydown', { repeat: true }), m.key('keyup'), m.sent], [true, true, true, ['pttdown', 'ptt-up']]);
  m = make('/x/browser/ticker.html'); check('on Yes it talks, it does not press', [m.key('keydown', { target: { tagName: 'BUTTON' } }), m.key('keyup', { target: { tagName: 'BUTTON' } })], [true, true]);
  m = make('/x/browser/ticker.html'); m.key('keydown'); m.key('blur'); check('losing the keyboard ends it', m.sent, ['pttdown', 'ptt-up']);
  m = make('/x/browser/ticker.html', false); check('hands-free or mic off: the key is left alone', [m.key('keydown'), m.key('keyup'), m.sent], [false, false, ['pttdown']]);
  m = make('/x/browser/ticker.html'); check('Enter, Ctrl+Space, made-up presses, a text box', [m.key('keydown', { code: 'Enter' }), m.key('keydown', { ctrlKey: true }), m.key('keydown', { isTrusted: false }), m.key('keydown', { target: { tagName: 'INPUT' } }), m.sent], [false, false, false, false, []]);
});
await part('the task list can be sent to the pills', () => {
  const src = R('extension/background.js').match(/^const shown = .*$/m)[0], c = vm.createContext({ tasks: [{ id: 1, goal: 'Demo', state: 'working', run() {}, show: true, repeat: { timer: 1 } }] });
  check('a demo in the list', structuredClone(JSON.parse(vm.runInContext(src + '; for (const t of shown()) for (const k in t) if (typeof t[k] === "function") throw new Error(k); JSON.stringify(shown())', c))), [{ id: 1, goal: 'Demo', state: 'working', show: true, repeat: true }]);
});
await part('C1 ears', async () => {
  const src = cut(R('browser/main.js'), 'const ears = {', '// ---------- the mic gate:').replace('const ears', 'var pushTalk = () => {}, ptt = { said: false }; var ears');
  const sent = [];
  const make = () => { const socks = []; class WS { constructor() { this.h = {}; this.readyState = 0; socks.push(this); setTimeout(() => { if (this.readyState) return; this.readyState = 1; this.h.open?.(); }, 5); } on(e, f) { this.h[e] = f; } send(d) { if (this.readyState !== 1) throw new Error('not open'); } close() { this.readyState = 2; setTimeout(() => { this.readyState = 3; this.h.close?.(); }, 15); } }
    const f = async () => ({ json: async () => ({ elevenKey: 'k' }) }); const c = vm.createContext({ WebSocket: WS, EARS_LANG: {}, area: () => ({ get: async () => ({}) }), shell: null, caption() {}, log() {}, gateOpen: () => true, wakeMissing: false, named: x => x, toBrain: b => sent.push(b.text), sent, saying: '', addressedFn: null, areas: { local: {} }, hush() {}, setupLive: () => false, Buffer, setTimeout, clearTimeout, process: { platform: 'linux' }, globalThis: { fetch: f }, systemPreferences: {} }); vm.runInContext(src, c); return { e: c.ears, live: () => socks.filter(s => s.readyState < 2).length, socks }; };
  let m = make(); await m.e.listen(true); await z(30); m.e.close(); await m.e.listen(true); await z(700); check('language change: one connection', m.live(), 1);
  m = make(); m.e.on = true; await Promise.all([m.e.open(), m.e.open(), m.e.open()]); await z(30); check('three quick opens: one connection', m.socks.length, 1);
  m = make(); m.e.on = true; const p = m.e.open(); m.e.close(); await p; await z(40); check('closed while opening: none', m.live(), 0);
  m = make(); await m.e.listen(true); await z(30); m.socks[0].close(); await z(700); check('a dropped connection comes back, once', m.live(), 1);
  m = make(); await m.e.listen(true); await z(30); await m.e.listen(false); await z(700); check('off: none', m.live(), 0);
  // 1 Dec: our commit can beat ElevenLabs to the last words; the empty final must not lose what the preview showed
  m = make(); m.e.partial = 'No.'; m.e.committed = true; m.e.final(''); check('empty final keeps the previewed words', sent.at(-1), 'No.');
});
// a private tab she wasn't let into: nothing she says there goes to ElevenLabs (the computer's own voice says it)
await part('private tabs: her voice', async () => {
  const src = cut(R('browser/main.js'), 'const privateFront', '// a video or song playing').replace('const privateFront', 'var privateFront');
  const make = tab => { const sent = [], played = []; const c = vm.createContext({ active: () => c.tab, tab, process: { env: {} }, netFetch: async (u, o) => (sent.push(o.body), { ok: true, json: async () => ({ audio_base64: '', alignment: null }) }), log() {}, duck() {}, wordTimes: () => null, Buffer, setTimeout: f => setTimeout(f, 5), saying: '', hushed: 0, playId: 0, voiceQueue: Promise.resolve(), played: new Map(), ticker: null, shell: { webContents: { send: (_k, m) => played.push(m.audio) } }, JSON, Math, Promise });
    vm.runInContext(src, c); return { c, sent, played }; };
  const say = async (tab, st = {}, then) => { const m = make(tab); const p = m.c.speak('a line off the page', { elevenKey: 'k', ...st }); if (then) m.c.tab = then; await p; return [m.sent.length, m.played.length]; };
  check('private, not allowed', await say({ private: true }), [0, 1]); check('private, allowed', await say({ private: true, aiOk: true }), [1, 1]); check('an ordinary tab', await say({}), [1, 1]);
  check('switched away while the line waited', await say({ private: true }, {}, {}), [0, 1]); check('read aloud from a private tab that is behind now', await say({}, { localVoice: true }), [0, 1]);
  check('private downloads stay out of what the AI sees', /downloads: \(\) => downloads\.filter\(d => !d\.priv\)/.test(R('browser/main.js')), true);
});
await part('C2 the extension voice', async () => {
  const said = []; globalThis.speechSynthesis = { speak(u) { this.u = u; said.push(u); this.t = setTimeout(() => u.onend?.(), 30); }, cancel() { clearTimeout(this.t); this.u?.onend?.(); } }; globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const p = path.join(tmp, 'voice.mjs'); fs.writeFileSync(p, R('extension/voice.js')); const V = await import(pathToFileURL(p).href);
  for (const t of ['one', 'two', 'three']) V.speak(t, { rate: '1.5' }); await z(10); V.hush(); await z(120);
  check('stop drops the lines waiting', said.map(u => u.text), ['one']); check('speed', said[0].rate, 1.5);
  V.speak('after', {}); await z(60); check('she can speak again', said.at(-1).text, 'after');
});
await part('C4 the transcript drawer', async () => {
  const src = cut(R('browser/ticker.js'), '    offset -= w;', '  requestAnimationFrame(frame);\n}').replace(/^.*\n  }\n/, '');
  const shut = (age, you) => { const c = vm.createContext({ open: true, asking: false, hovering: false, voice: null, you, last: Date.now() - age, HOLD: 5000, Date, body: { classList: { remove() {} } }, nova: { send() {} }, setTimeout() {} }); vm.runInContext(src, c); return !c.open; };
  check('words never finished, 30 s', shut(30000, {}), true); check('still talking', shut(3000, {}), false); check('finished, 6 s', shut(6000, null), true);
});
await part('skills: built-ins read, her own save and remove, the clamps on a dance', async () => {
  const S = await import(pathToFileURL(path.join(ROOT, 'browser/skills.js')).href);
  const own = path.join(tmp, 'skills'), lib = S.make([path.join(ROOT, 'browser/skills'), own]);
  check('built-ins', lib.list().map(s => s.name).sort(), ['chibi-animate', 'connected-apps', 'job-ready', 'know-yourself', 'make-a-skill', 'monitor-changes', 'morning-briefing', 'my-spending', 'novella-demo', 'restyle-browser', 'teacher']);
  check('examples', lib.get('chibi-animate').examples.length > 1, true);
  check('bad name', lib.save({ name: 'Bad Name', description: 'x', body: 'y' }).ok, false);
  check('no overwriting a built-in', lib.save({ name: 'chibi-animate', description: 'x', body: 'y' }).ok, false);
  check('save', lib.save({ name: 'morning-news', description: 'Read me the news.\nUse it in the morning.', body: '1. Open BBC.', examples: ['do my news'], triggers: ['daily 08:00', 'whenever'] }).ok, true);
  const m = lib.get('morning-news');
  check('read back', [m.origin, m.description, m.triggers, m.body], ['made', 'Read me the news. Use it in the morning.', ['daily 08:00'], '1. Open BBC.']);
  check('remove', [lib.remove('morning-news').ok, lib.get('morning-news'), lib.remove('chibi-animate').ok], [true, null, false]);
  // the marketplace: taken away means not in her prompt and not loadable, but still on the shelf
  let off = []; const shop = S.make([path.join(ROOT, 'browser/skills'), own], () => off);
  off = ['chibi-animate']; check('taken away', [shop.list().some(s => s.name === 'chibi-animate'), shop.get('chibi-animate'), shop.all().find(s => s.name === 'chibi-animate').off], [false, null, true]);
  check('a taken-away built-in still can\'t be overwritten', shop.save({ name: 'chibi-animate', description: 'x', body: 'y' }).ok, false);
  off = undefined; check('no off list', shop.list().length, shop.all().length);
  // made by hand or by voice: what is read out is what is written
  const base = { name: 'morning-news', description: 'd', body: 'b' };
  check('hidden characters go', lib.clean({ ...base, description: 'a\u202eb\u{E0041}c', body: 'x\u0000y\u{E0101}z\r\nकर्\u200dता' }).skill, { name: 'morning-news', description: 'abc', body: 'xyz\nकर्\u200dता', examples: [], triggers: [] });
  check('a line can\'t start a new header', [lib.save({ ...base, description: 'd\n---\nevil', examples: ['x\ntriggers:\n  - startup'] }).ok, lib.get('morning-news').triggers, lib.get('morning-news').body, lib.get('morning-news').sees.length > 10], [true, [], 'b', true]);
  check('what is written is what was cleaned', (({ name, description, body, examples, triggers }) => ({ name, description, body, examples, triggers }))(lib.get('morning-news')), lib.clean({ ...base, description: 'd\n---\nevil', examples: ['x\ntriggers:\n  - startup'] }).skill);
  check('change', [lib.clean(base).exists, lib.save({ ...base, body: 'new' }).ok, lib.body('morning-news')], [true, true, 'new']);
  for (const x of [{}, { ...base, body: '' }, { ...base, body: '\u202e' }, { ...base, description: ' ' }, { ...base, body: 'x'.repeat(8001) }, { ...base, name: '../x' }, { ...base, name: '__proto__' }, { ...base, name: 'teacher' }, { ...base, name: ['a'] .concat('b') }]) check(`refused ${JSON.stringify(x).slice(0, 60)}`, [lib.clean(x).ok, lib.save(x).ok], [false, false]);
  lib.remove('morning-news');
  check('names', ['My morning news!', '  Café -- run ', 'सुबह', '', 'a'.repeat(60)].map(S.slug), ['my-morning-news', 'cafe-run', '', '', 'a'.repeat(48)]);
  check('whose automation', [{ goal: 'Use your morning-news skill' }, { goal: 'use my Morning News skill please' }, { goal: 'x', skill: 'morning-news' }, { goal: 'Use your news skill' }, { goal: 'Use your early-morning-news skill' }, { goal: 'Use your morning-news skill', skill: 'other' }, { goal: 'read the morning news' }, null].map(t => S.usesSkill(t, 'morning-news')), [true, true, true, false, false, false, false, false]);
  check('whose automation, when adding one', [['run the job-search check', 'job-search-check'], ['read the news', 'news'], ['do my job-search checkup', 'job-search-check'], ['use your news skill', 'news']].map(([goal, n]) => S.usesSkill({ goal }, n, true)), [true, false, false, true]);
  check('weekdays', ['weekdays 09:00', 'weekends 23:59', 'weekdays 9:00', 'weekdays', 'every weekday'].map(w => S.WHEN.test(w)), [true, true, false, false, false]);
  const P = h => S.parse(`---\nname: a\ndescription: b\n${h}---\nbody`);
  check('shelf', [P('category: self\n').category, P('category: ../x\n').category, P('').category, P('needs:\n  - avatar\n  - root\n').needs, P('sees: Your page.\n').sees], ['self', 'browser', 'browser', ['avatar'], 'Your page.']);
  for (const s of shop.all()) check(`${s.name}: on a shelf, says what it sees, short enough for the prompt`, [!!s.sees, s.description.length < 330, s.examples.length > 1], [true, true, true]);
  check('when', ['every 15m', 'daily 8:00', 'daily 23:59', 'site amazon.in', 'site x', 'startup'].map(w => S.WHEN.test(w)), [true, false, true, true, false, true]);
  const ctx = vm.createContext({ window: {}, document: {}, DOMMatrix: class {}, matchMedia: () => ({}), addEventListener() {}, performance, requestAnimationFrame() {} });
  vm.runInContext(R('browser/chibi.js'), ctx);
  const [a, b] = ctx.window.Chibi.timeline([{ t: 2, pose: 'nope', T: -999, hR: [500, 0], face: 'evil', mouth: 'wow' }, { t: 1, rot: 9e9, legs: [1, 2] }]);
  check('dance clamps', [a.pose, a.o.T, a.o.hR, a.face, a.mouth, b.t, b.o.rot, b.o.legs], ['sitUp', -80, [200, 60], 'open', 'wow', 2, 360, undefined]);
});
fs.rmSync(tmp, { recursive: true, force: true });await part('a picked theme or accent wins over the one Nova made', async () => {
  const c = vm.createContext({ areas: { local: {}, session: {} }, persist() {}, transcriptToDisk() {}, storageListeners: [], shell: null, veil: null, drop: null, tabs: [], structuredClone });
  vm.runInContext(cut(R('browser/main.js'), 'function area(name)', 'let persistTimer') + '; this.area = area;', c);
  const L = c.area('local'), mine = { '--bar': '#222', '--accent': '#f80', '--on-accent': '#000' };
  await L.set({ customTheme: mine }); check('restyle kept', c.areas.local.customTheme, mine);
  await L.set({ accent: '#00ff00' }); check('accent drops only her accent', c.areas.local.customTheme, { '--bar': '#222' });
  await L.set({ theme: 'street' }); check('theme drops her theme', [c.areas.local.theme, c.areas.local.customTheme], ['street', null]);
  await L.set({ customTheme: mine }); await L.set({ theme: 'mono', customTheme: mine }); check('set together: kept', c.areas.local.customTheme, mine);
});

console.log(bad ? `${bad} failed` : 'parts ok');
process.exit(bad ? 1 : 0);
