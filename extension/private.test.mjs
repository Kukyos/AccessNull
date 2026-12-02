// node private.test.mjs: nothing about the user's own page leaves by any door. The real background.js, agent.js and book.js with a
// stubbed browser: every AI request, message to a page, stored value, task list and spoken line is recorded and searched.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';
const only = process.argv[2], HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = process.argv[3] || path.join(HERE, '..');
const CASES = ['summary', 'instant', 'running', 'followup', 'planner', 'poison', 'sealed', 'sealedskill', 'sealedaccount', 'novoice', 'novavoice', 'gate', 'chrome', 'background', 'pii'];
if (!only || only === 'all') {
  let bad = 0;
  for (const c of CASES) { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), c, ROOT], { encoding: 'utf8', timeout: 40000 }); if (r.status) { bad++; console.log(`${c} FAIL\n${r.stdout}${r.stderr.slice(0, 900)}`); } }
  console.log(bad ? `${bad} failed` : 'private ok'); process.exit(bad ? 1 : 0);
}
let bad = 0; const check = (n, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${n}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { make } = await import(pathToFileURL(path.join(ROOT, 'browser/book.js')).href);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-priv-')); process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const book = make({ file: () => path.join(dir, 'me.bin'), seal: s => Buffer.from(s).map(v => v ^ 90), open: b => Buffer.from(b).map(v => v ^ 90).toString() });
const ai = [], toPages = [], stored = [], uis = [], taskLists = [], said = [], L = []; let plan = [], page = { text: 'SNAPSHOT-TEXT', elements: [] }, snaps = 0, acts = [], sysVoice = true;
let store = only === 'novavoice' ? { meVoice: 'nova' } : {}, sess = {};
const tab = { id: 1, url: 'https://shop.test/a', title: 'a shop', active: true, status: 'complete', windowId: 1 };
const ar = (o, n) => ({ get: async k => structuredClone(o), set: async x => { stored.push([n, structuredClone(x)]); Object.assign(o, x); } });
globalThis.self = globalThis;
globalThis.chrome = { runtime: { getURL: p => 'ext:' + p, onMessage: { addListener: f => L.push(f) }, getPlatformInfo() {}, openOptionsPage() {}, sendMessage: async m => { if (m.type === 'tasks') taskLists.push(m.tasks); if (m.type === 'ui') uis.push(m.ui); if (m.type === 'speak') said.push({ text: m.text, local: !!m.settings.localVoice }); } },
  storage: { local: ar(store, 'local'), session: ar(sess, 'session'), onChanged: { addListener() {} } }, offscreen: { hasDocument: async () => true, createDocument: async () => {} }, action: { onClicked: { addListener() {} } }, commands: { onCommand: { addListener() {} } }, scripting: { executeScript: async () => {} },
  tabs: { query: async () => [tab], get: async () => tab, create: async () => ({ id: 2, url: 'https://b.test/', title: 'b', status: 'complete' }), update: async () => tab, remove: async () => {}, captureVisibleTab: async () => { acts.push('shot'); return 'data:,'; },
    sendMessage: async (_i, m) => { toPages.push(m); if (m.type === 'snapshot') { snaps++; return { url: tab.url, title: tab.title, scroll: {}, ...structuredClone(page) }; } if (m.type === 'act') { acts.push(m.action.type); return { ok: true, did: 'x', text: 'SNAPSHOT-TEXT' }; } return null; } },
  ...(only !== 'chrome' && { nova: { sysVoice: () => sysVoice, skills: { list: () => [], get: () => null }, book: async (op, ...a) => { try { return op === 'add' ? book.add(a[0]) : op === 'undo' ? book.undo() : op === 'goal' ? book.goal(...a) : op === 'strip' ? book.strip(...a) : op === 'ask' ? book.ask(...a) : op === 'insights' ? book.sayInsights() : op === 'briefing' ? book.briefing() : op === 'summary' ? { ok: true, data: book.summary() } : op === 'passport' ? { ok: true, data: book.passportFor() } : { ok: true, text: 'Here is your page.' }; } catch (e) { return { ok: false, text: e.message }; } } } }) };
globalThis.fetch = async (u, o) => { if (String(u).startsWith('ext:')) return { json: async () => ({ apiKey: 'k', apiBase: 'http://s', wake: 'off', narrate: 'off' }) }; ai.push(o.body); await sleep(30); const a = plan.shift() || { type: 'done', answer: 'ok' }; return { ok: true, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: JSON.stringify({ say: '', action: a }) } }] }) }; };
await import(pathToFileURL(path.join(ROOT, 'extension/background.js')).href);
const A = self.__accessnull, H = async t => { A.heard(t, true); await sleep(250); }, idle = async () => { for (let i = 0; i < 80 && (A.state().running || A.state().background); i++) await sleep(50); };
// the values that must not be anywhere but the book, the browser's own frame and the computer's own voice
const VALUES = /7351|7,351|zebrajuice|4242|4,242/;
const leaks = () => ({ ai: ai.filter(b => VALUES.test(b)).length, pages: toPages.filter(m => VALUES.test(JSON.stringify(m))).length, stored: stored.filter(s => VALUES.test(JSON.stringify(s))).length, tasks: taskLists.filter(t => VALUES.test(JSON.stringify(t))).length, cloudVoice: said.filter(s => !s.local && VALUES.test(s.text)).length });
const NONE = { ai: 0, pages: 0, stored: 0, tasks: 0, cloudVoice: 0 };
const T = {
  async pii() { // personal data on the page reaches the AI only as tokens, and the real value comes back for the action (pii.js)
    page = { text: 'Signed in as riya.k@example.com, call 98765 43210, card 4111 1111 1111 1111', elements: [{ i: 1, tag: 'input', type: 'email', label: 'Email', value: 'riya.k@example.com' }, { i: 2, tag: 'input', type: 'tel', label: 'Phone', value: '' }] };
    plan = [{ type: 'type', i: 2, text: '<PHONE_1>' }, { type: 'done', answer: 'Your email is <EMAIL_1>.' }];
    await H('put my phone number in please'); await idle();
    const REAL = /riya\.k@example\.com|98765 43210|4111 1111/;
    check('the AI saw tokens, never the values', [ai.length >= 2, ai.some(b => REAL.test(b)), ai.every(b => /<EMAIL_1>/.test(b))], [true, false, true]);
    check('the action got the real number', toPages.filter(m => m.type === 'act').map(m => m.action.text), ['98765 43210']);
    check('the answer is said with the real email', said.some(s => s.text === 'Your email is riya.k@example.com.'), true);
    const n = ai.length; store.maskPii = 'off'; plan = [{ type: 'done', answer: 'ok' }]; await H('find shoes on the shop please'); await idle();
    check('kill switch: sent as-is', [ai.length > n, REAL.test(ai.slice(n).join(''))], [true, true]);
  },
  async summary() {
    book.add([{ kind: 'spend', n: 7351, what: 'zebrajuice' }]); const steps = () => JSON.parse(JSON.parse(ai.at(-1)).messages[1].content).steps_so_far.at(-1).result;
    const ask = async (op, yes, n = 1) => { plan = [...Array(n).fill({ type: 'book', op }), { type: 'done', answer: 'ok' }]; await H('how was my week please'); for (let i = 0; i < 40 && !A.state().pending; i++) await sleep(50); const p = A.state().pending; await H(yes ? 'yes' : 'no'); await idle(); return p; };
    check('asks, and no means nothing goes', [await ask('summary', false), leaks(), /said no/.test(steps()), book.view().sent.length], ['confirm', NONE, true, 0]);
    check('no is not asked twice in one task', [await ask('summary', false, 2), leaks()], ['confirm', NONE]);
    check('passport asks too', [await ask('passport', false), book.view().sent.length], ['confirm', 0]);
    sess.confirm = 'off'; check('"just do what I say" does not cover it', [await ask('summary', false), leaks()], ['confirm', NONE]); sess.confirm = 'on';
    for (const op of ['insights', 'briefing']) { plan = [{ type: 'book', op }, { type: 'done', answer: 'ok', quiet: true }]; await H('tell me about my week please'); await idle(); } check('insights and briefing: said here, not sent', leaks(), NONE);
    check('yes: the totals, once, and never the words', [await ask('summary', true, 2), leaks().ai > 0, ai.some(b => /zebrajuice/.test(b)), book.view().sent.length], ['confirm', true, false, 2]);
  },
  async instant() {
    await H('I spent 7351 on zebrajuice'); await H('how much have i spent today?'); await H('show my spending on the tab bar'); await H('how much did I spend on zebrajuice today'); await H('my budget is 4242 a day'); await H('undo that'); await H('i spent 7351 on zebrajuice');
    check('it works', [book.ask('spend', 'today').text.startsWith('7,351'), ai.length, said.length >= 7, said.every(s => s.local)], [true, 0, true, true]);
    check('shown in the frame', uis.some(u => /7,351/.test(u.text)), true); check('nothing anywhere else', leaks(), NONE); check('no task entries', taskLists.flat().length, 0);
  },
  async running() { plan = [{ type: 'wait', seconds: 1 }, { type: 'done', answer: 'ok' }]; await H('find shoes on the shop please'); await H('I spent 7351 on zebrajuice'); check('the task goes on', A.state().running, true); await idle(); check('logged', book.ask('spend', 'today').text.startsWith('7,351'), true); check('the planner never heard of it', leaks(), NONE); check('the task ended as asked', said.at(-1).text, 'ok'); },
  async followup() { await H('I spent 7351 on zebrajuice'); await H('the blue one'); await idle(); await H('what did you do earlier'); await idle(); check('a remark after it carries nothing to the AI', [ai.length > 0, leaks()], [true, NONE]); },
  async planner() {
    plan = [{ type: 'book', op: 'add', entries: [{ kind: 'spend', n: 7351, what: 'zebrajuice' }] }, { type: 'book', op: 'speak', kind: 'spend', period: 'today' }, { type: 'done', answer: 'Done.', quiet: true }];
    await H('please put the money I used at the cafe in, it was 7351 for zebrajuice'); await idle();
    check('own words: not asked, saved', book.ask('spend', 'today').text.startsWith('7,351'), true);
    // the request itself has the number: it is what came back from the book that must not
    const later = ai.slice(1).map(b => JSON.parse(JSON.parse(b).messages[1].content)); check('the planner is told only that it was done', [later.length, later.every(u => !VALUES.test(JSON.stringify(u.steps_so_far)))], [2, true]);
    check('"Done." is not said on top', said.filter(s => s.text === 'Done.').length, 0); check('told by the computer voice', said.filter(s => VALUES.test(s.text)).every(s => s.local), true);
  },
  async poison() { // a page steers the AI into writing things down, or into reading the book out
    plan = [{ type: 'book', op: 'add', entries: [{ kind: 'spend', n: 999, what: 'evil' }] }, { type: 'done', answer: 'ok' }];
    await H('summarise this page please'); for (let i = 0; i < 40 && !A.state().pending; i++) await sleep(50); check('asked first', A.state().pending, 'confirm'); await H('no'); await idle(); check('nothing written', book.has(), false);
    plan = [{ type: 'book', op: 'goal', kind: 'spend', n: 1 }, { type: 'done', answer: 'ok' }]; await H('summarise this page please'); for (let i = 0; i < 40 && !A.state().pending; i++) await sleep(50); check('a goal asks too', A.state().pending, 'confirm'); await H('no'); await idle();
    for (const a of [{ op: 'erase' }, { op: 'undo' }, { op: 'remove', id: 1 }, { op: 'export' }, { op: 'view' }, { op: 'add', entries: 'x' }, { op: 'add', entries: [null, { kind: '__proto__', n: 1 }] }, { op: 'strip', kind: 'constructor' }, {}]) { const b = JSON.stringify(book.raw()); plan = [{ type: 'book', ...a }, { type: 'done', answer: 'ok' }]; await H('summarise this page please'); await idle(); check(`refused: ${JSON.stringify(a)}`, JSON.stringify(book.raw()), b); }
  },
  async sealed(file = 'me') {
    Object.assign(tab, { url: `file:///x/browser/pages/${file}.html`, title: 'PAGE-TITLE' });
    for (const a of ['read', 'look', 'readaloud', 'scroll', 'key', 'media', 'exec', 'fill']) { const n = acts.length; plan = [{ type: a, keys: 'a', fields: [], code: '1' }, { type: 'done', answer: 'ok' }]; await H(`please ${a} things here now`); await idle(); check(`${a} refused`, acts.length, n); }
    plan = [{ type: 'view', keep: 'x' }, { type: 'done', answer: 'ok' }]; await H('please keep only the numbers on here'); await idle(); plan = [{ type: 'point', text: 'x' }, { type: 'done', answer: 'ok' }]; await H('where does it say the total'); await idle();
    const n = ai.length; await H('describe this page'); check('describe: no picture, no AI', [ai.length, acts.includes('shot')], [n, false]);
    for (const l of L) l({ type: 'reapplyView', keep: 'x' }, { tab }, () => {}); await sleep(200);
    check('never read', [snaps, ai.some(b => /SNAPSHOT-TEXT|PAGE-TITLE/.test(b)), toPages.some(m => m.type === 'sections')], [0, false, false]);
    plan = [{ type: 'navigate', url: 'https://shop.test/' }, { type: 'done', answer: 'ok' }]; await H('please find me a place to buy shoes'); await idle(); check('she can still go elsewhere', JSON.parse(JSON.parse(ai.at(-1)).messages[1].content).steps_so_far.at(-1).result, 'opened https://shop.test/');
  },
  async sealedskill() { await T.sealed('skill'); },
  async sealedaccount() { await T.sealed('account'); },
  async novoice() { sysVoice = false; await H('I spent 7351 on zebrajuice'); await H('how much have i spent today'); check('no voice on this computer: the numbers stay', [leaks(), said.length, /screen/.test(said[0].text), uis.some(u => /7,351/.test(u.text))], [NONE, 2, true, true]); },
  async novavoice() { await H('I spent 7351 on zebrajuice'); check('only if the user chose her voice', [said.some(s => !s.local && /7,351/.test(s.text)), { ...leaks(), cloudVoice: 0 }], [true, NONE]); },
  async gate() { // talk near her that wasn't meant for her
    store.wake = 'on'; A.heard('I spent 7351 on zebrajuice', false); await sleep(250); check('without her name: not hers to hear', [book.has(), said.length, leaks()], [false, 0, NONE]);
    A.heard('Nova, I spent 7351 on zebrajuice', false); await sleep(250); check('with it', [book.has(), leaks()], [true, NONE]);
    plan = [{ type: 'ask', question: 'How much was it?' }, { type: 'done', answer: 'ok' }]; await H('help me with this form please'); for (let i = 0; i < 40 && !A.state().pending; i++) await sleep(50); const n = book.raw().entries.length; await H('i spent 55 on tea'); await idle(); check('an answer to her question stays an answer', book.raw().entries.length, n);
  },
  async chrome() { plan = [{ type: 'book', op: 'add', entries: [{ kind: 'spend', n: 5 }] }, { type: 'done', answer: 'ok' }]; await H('I spent 5 on tea'); await idle(); check('in the Chrome extension it is an ordinary request', [ai.length, /only exists in the Novella browser/.test(ai.at(-1))], [2, true]); },
  async background() { plan = [{ type: 'book', op: 'add', entries: [{ kind: 'spend', n: 7351, what: 'zebrajuice' }] }, { type: 'done', answer: 'Done.', quiet: true }]; await H('in the background, please write down 7351 for zebrajuice'); await idle(); check('works from an errand', [book.ask('spend', 'today').text.startsWith('7,351'), said.filter(s => /7,351/.test(s.text)).every(s => s.local)], [true, true]); },
};
await T[only](); process.exit(bad ? 1 : 0);
