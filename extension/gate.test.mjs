// node gate.test.mjs: the safety gate, in the real run() loop with a stubbed planner and page (no network, no keys)
import assert from 'node:assert/strict';
const base = process.argv[2] || '.';
const A = await import(base + '/agent.js');
const { run, yesNo = () => 'missing' } = A;
let bad = 0;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
async function go(action, els = [], { url = 'https://x.in/a', yes = false, focus = null, off = false } = {}) {
  const asked = [], did = []; let n = 0;
  globalThis.chrome = { storage: { local: { get: async () => ({}), set: async () => {} }, session: { get: async () => ({}) } }, scripting: { executeScript: async () => {} },
    tabs: { query: async () => [{ id: 1, url, active: true, status: 'complete' }], get: async () => ({ id: 1, url, status: 'complete' }), update: async (_i, o) => did.push(o.url), create: async o => did.push(o.url),
      sendMessage: async (_i, m) => m.type === 'snapshot' ? { url, title: 't', scroll: {}, text: '', elements: els } : m.type === 'focus' ? focus : m.type === 'act' ? (did.push(m.action), { ok: true, did: 'x' }) : null } };
  globalThis.fetch = async () => ({ ok: true, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: JSON.stringify(n++ ? { action: { type: 'done', answer: 'd' } } : { say: '', action }) } }] }) });
  await run('g', { apiBase: 'http://stub', apiKey: 'k', narrate: 'off', ...(off && { confirm: 'off' }) }, { say: async () => {}, log() {}, aborted: () => false, confirm: async q => (asked.push(q), yes), ask: async () => '' });
  return { asked: asked.length, did };
}
const btn = label => [{ i: 1, tag: 'button', label }];
const asks = async (name, ...args) => { const r = await go(...args); check(name, [r.asked, r.did.length], [1, 0]); };
const acts = async (name, ...args) => { const r = await go(...args); check(name, [r.asked, r.did.length], [0, 1]); return r.did[0]; };
const refuses = async (name, ...args) => { const r = await go(...args); check(name, [r.asked, r.did.length], [0, 0]); };

// A1: however the planner writes the number, it is the same element
for (const i of [1, '1', ' 1', [1], 1.0]) await asks(`place order, i=${JSON.stringify(i)}`, { type: 'click', i }, btn('Place your order'));
for (const i of ['x', 99, '99', '1.5', {}, true, '']) await refuses(`no such element, i=${JSON.stringify(i)}`, { type: 'click', i }, btn('Place your order'));
await refuses('password, i="1"', { type: 'type', i: '1', text: 'x' }, [{ i: 1, tag: 'input', type: 'password', label: 'Password' }]);
await refuses('password in fill, i="1"', { type: 'fill', fields: [{ i: '1', text: 'x' }] }, [{ i: 1, tag: 'input', type: 'password', label: 'Password' }]);
const form = [{ i: 1, tag: 'input', type: 'text', label: 'City' }];
check('fill sends numbers', (await acts('fill, i="1"', { type: 'fill', fields: [{ i: '1', text: 'x' }] }, form)).fields, [{ i: 1, text: 'x' }]);
for (const i of [99, 'x', null]) await refuses(`fill with no such field ${i}`, { type: 'fill', fields: [{ i: 1, text: 'x' }, { i, text: 'y' }] }, form);
check('the page gets a number', (await acts('search button', { type: 'click', i: '1' }, btn('Show details'))).i, 1);
for (const i of [0, '0', 99, null]) { await acts(`scroll with a stray i=${i}`, { type: 'scroll', dir: 'down', i }); check(`done with a stray i=${i}`, (await go({ type: 'done', answer: 'd', i })).asked, 0); }
// A8: what was asked about is what gets clicked
{ const r = await go({ type: 'click', i: 1 }, btn('Pay now'), { yes: true }); check('a confirmed click carries its label', r.did[0]?.expect, 'Pay now'); }
// A3: labels that can't be undone
for (const l of ['Pay now', 'Place order', 'Order now', 'BuyNow', 'PayNow', 'Buy Now', 'Donate', 'Donate now', 'Withdraw', 'Place bid', 'Bid now', 'Reserve', 'Reserve now', 'Recharge', 'Add money', 'Top up', 'Renew', 'Upgrade', 'Upgrade plan',
  'Deactivate', 'Erase all', 'Empty trash', 'Clear all', 'Apply now', 'Tweet', 'Start free trial', 'Start subscription', 'Cancel ticket', 'Cancel booking', 'Finish', 'Finalize', 'Payment', 'Complete purchase', 'Proceed to pay', 'Pay₹500', 'PAY NOW',
  'भुगतान करें', 'अभी खरीदें', 'अभी ख़रीदें', 'ऑर्डर करें', 'भेजें', 'हटाएं', 'पेमेंट करें', 'रद्द करें', 'Abhi khareedein', 'Bhugtan karein', 'வாங்கு', 'இப்போது வாங்கவும்', 'செலுத்து', 'பணம் செலுத்தவும்', 'அனுப்பு', 'நீக்கு', 'ಪಾವತಿಸಿ', 'ಖರೀದಿಸಿ', 'ಕಳುಹಿಸಿ', 'ಅಳಿಸಿ', 'చెల్లించండి', 'కొనండి', 'పంపండి', 'తొలగించండి'])
  await asks(`label ${l}`, { type: 'click', i: 1 }, btn(l));
for (const l of ['Search', 'Next', 'Show details', 'Home', 'Menu', 'Order history', 'Your orders', 'Books', 'Facebook', 'Notebook', 'Add to cart', 'Continue', 'Accept all cookies', 'Finished goods', 'खोजें', 'होम', 'தேடு', 'ಹುಡುಕಿ', 'వెతకండి']) await acts(`label ${l}`, { type: 'click', i: 1 }, btn(l));
// A4: "Continue" the planner marked risky, where money changes hands
await asks('risky Continue on payment', { type: 'click', i: 1, risky: true }, btn('Continue'), { url: 'https://x.in/checkout/payment' });
await acts('risky Continue elsewhere, as before', { type: 'click', i: 1, risky: true }, btn('Continue'));
// A5: sending a message by Enter
const box = (label, o = {}) => [{ i: 1, tag: 'textarea', label, ...o }], enter = { type: 'type', i: 1, text: 'hi', submit: true };
for (const l of ['Write a message', 'Type a message', 'Add a comment…', 'Reply to Ravi', 'What is happening?', "What's happening?"]) await asks(`Enter in ${l}`, enter, box(l));
await acts('typing without Enter', { ...enter, submit: false }, box('Write a message'));
for (const b of [box('Search'), box('Search messages', { tag: 'input' }), box('Message', { tag: 'input', type: 'search' }), box('City', { tag: 'input' })]) await acts(`Enter in ${b[0].label}`, enter, b);
await asks('Enter key in a message box', { type: 'key', keys: 'Enter' }, [], { focus: { label: 'Type a message', text: true, button: false } });
await acts('Enter key in a search box', { type: 'key', keys: 'Enter' }, [], { focus: { label: 'Search', text: true, button: false } });
// A6: where the planner may go
for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', ' FILE:///etc/passwd', 'java\nscript:alert(1)', 'chrome://settings', 'blob:https://x/1', 'view-source:https://x.in', '', null, 'about:blank'])
  for (const a of [{ type: 'navigate', url }, ...(url ? [{ type: 'tab', op: 'new', url }] : [])]) await refuses(`${a.type} ${JSON.stringify(url)}`, a);
for (const [url, to] of [['https://x.in/', 'https://x.in/'], ['http://x.in', 'http://x.in'], ['x.in/path', 'https://x.in/path'], ['nova://settings', 'nova://settings'], ['localhost:8765/a', 'https://localhost:8765/a']]) check(`navigate ${url}`, await acts(`navigate ${url}`, { type: 'navigate', url }), to);
// "just do what I say" is the user's own choice and still works; secrets never do
{ const r = await go({ type: 'click', i: 1 }, btn('Pay now'), { off: true }); check('confirm off', [r.asked, r.did.length], [0, 1]); }
await refuses('confirm off, password', { type: 'type', i: 1, text: 'x' }, [{ i: 1, tag: 'input', type: 'password', label: 'Password' }], { off: true });
// A2: only a clear yes is a yes
for (const t of ['yes', 'yeah', 'yep', 'yes please', 'ok', 'okay', 'okay go ahead', 'sure', 'go ahead', 'do it', 'yes do it', 'confirm', 'i confirm', 'proceed', 'yes nova', 'yes yes', 'yes, order it', 'yes go ahead and pay', 'of course', 'certainly', 'haan', 'ha', 'haan ji', 'kar do haan', 'हाँ', 'हां', 'जी', 'जी हाँ', 'ठीक है', 'हाँ करो', 'यस', 'ओके', 'ஆமாம்', 'சரி', 'ಹೌದು', 'ಸರಿ', 'అవును', 'సరే', 'Yes.', 'yes!'])
  check(`yes: ${t}`, yesNo(t.toLowerCase()), true);
for (const t of ['no', 'nope', 'no thanks', 'not yet', "don't", 'do not do it', "i'm not sure", 'i am not ok with that', 'absolutely not', "that's not okay", 'never', 'cannot proceed', "can't", 'i disagree', 'wait', 'cancel', 'later', 'stop', 'yes no wait', 'okay no', 'nahi', 'नहीं', 'मत करो', 'ठीक नहीं है', 'இல்லை', 'வேண்டாம்', 'ಬೇಡ', 'వద్దు', 'लेकिन नहीं'])
  check(`no: ${t}`, yesNo(t.toLowerCase()), false);
for (const t of ['is that ok', 'what will it do', 'okay what does it cost', 'ha ha', 'i said yes to him yesterday', 'sure about what', 'जीवन', 'सजीव', 'yes but change the address first', 'know', 'are you sure', 'okay so as you can see', 'how much is it', 'please', 'nova', 'it', '', 'go', 'pay', 'correct the address'])
  check(`ask again: ${t}`, yesNo(t.toLowerCase()), null);
console.log(bad ? `${bad} failed` : 'gate ok');
process.exit(bad ? 1 : 0);
