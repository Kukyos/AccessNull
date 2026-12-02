// Self-check for the parts that don't need a browser: node test.mjs
import assert from 'node:assert/strict';
import { matchLabel, needsConfirm, parseDecision } from './agent.js';

const els = [
  { i: 1, tag: 'a', label: 'Log in' },
  { i: 2, tag: 'button', label: 'Add to Basket' },
  { i: 3, tag: 'a', label: 'Contact us' },
  { i: 4, tag: 'button', label: 'Place your order' },
  { i: 5, tag: 'input', label: 'Search Amazon.in' },
  { i: 6, tag: 'a', label: 'Electronics' },
];
const m = q => matchLabel(q, els)?.i;
assert.equal(m('sign in'), 1, 'synonym sign in -> log in');
assert.equal(m('cart'), 2, 'cart -> basket');
assert.equal(m('contact'), 3);
assert.equal(m('electrnics'), 6, 'one typo tolerated');
assert.equal(m('search'), 5);
assert.equal(m('weather forecast'), undefined, 'no false match');

assert.equal(needsConfirm({ type: 'click' }, els[3]), true, 'place order is gated');
assert.equal(needsConfirm({ type: 'click' }, els[0]), false);
assert.equal(needsConfirm({ type: 'type', risky: true }, els[4]), true, 'model can flag risk too');

const d = parseDecision('sure! {"thought":"x","say":"ok","action":{"type":"click","i":2},"risky":true}');
assert.equal(d.action.i, 2);
assert.equal(d.action.risky, true, 'top-level risky copied onto action');
assert.throws(() => parseDecision('no json here'));
console.log('all agent checks passed');

import { compact } from './agent.js';
const line = compact([{ i: 7, tag: 'select', label: 'Size', options: ['S', 'L'], offscreen: true }, { i: 8, tag: 'input', type: 'email', label: 'Email', value: 'a@b.c' }]);
assert.equal(line, '7 select "Size" [S|L] (offscreen)\n8 input:email "Email" ="a@b.c"');
console.log('compact format ok');
assert.equal(parseDecision('{"say":"x","action":"done","answer":"42"}').action.answer, '42', 'string action shape');
assert.equal(parseDecision('{"type":"scroll","dir":"down"}').action.dir, 'down', 'top-level shape');
console.log('parser shapes ok');

import { isEcho } from './agent.js';
const q = 'everything is filled in. should i continue?';
assert.equal(isEcho('should i continue', q, false, 5000, true), true, 'our own question is echo');
assert.equal(isEcho('yes go for it', q, false, 5000, true), false, 'a real yes is not echo');
assert.equal(isEcho('yes', q, true, 0, true), true, 'while confirming, anything during our speech is echo');
assert.equal(isEcho('should i', q, false, 600, true), true, 'late transcript right after the question is echo');
assert.equal(isEcho('yeah continue', 'closing all the tabs now. should i continue?', false, 900, true), false, 'a yes just after the question has words she never said: the user');
assert.equal(isEcho('stop', q, true, 0, true), false, 'stop always gets through');
assert.equal(isEcho('order a large pizza for armaan', "i'm listening.", true, 0, false), false, 'a command right after the greeting is heard');
console.log('echo guard ok');

assert.equal(needsConfirm({ type: 'click', risky: true }, { label: 'Add to Cart' }), false, 'add to cart is never gated');
assert.equal(needsConfirm({ type: 'click', risky: true }, { label: 'Proceed to Buy' }), true, 'model risk still gates other buttons');
assert.equal(needsConfirm({ type: 'click' }, { label: 'Place your order' }), true);
console.log('safe list ok');

import { STOP } from './agent.js';
for (const s of ['stop', 'रुको', 'बस करो', 'स्टॉप', 'நிறுத்து', 'ఆపు']) assert.ok(STOP.test(s), `stop: ${s}`);
assert.equal(STOP.test('bastille day facts'), false, 'stop needs a whole word');
console.log('stop words ok');
assert.equal(isEcho('what is on the screen right now', 'checking reddit discussions about the results now.', true, 0, false), false, 'a real question while we talk is not echo');
assert.equal(isEcho('checking reddit discussions about the results', 'checking reddit discussions about the results now.', true, 0, false), true, 'our own line is echo');
assert.equal(isEcho('yes always skip them', 'should i always skip ads for you from now on?', false, 8000, false), false, 'the user reusing her words later is the user');
assert.equal(isEcho('exit full screen', 'the video is now in full screen.', false, 5000, false), false);
console.log('echo words ok');

import { goalLang } from './agent.js';
assert.match(goalLang('YouTube pe Arijit Singh ka latest gaana chalao'), /^Hindi/);
assert.equal(goalLang('ताजमहल किसने बनवाया'), 'Hindi');
assert.equal(goalLang('play the latest video from Marques Brownlee'), null, 'English stays English');
assert.equal(goalLang('add a kurta to my cart and check out'), null, 'one Hindi-looking word is not Hinglish');
console.log('goal language ok');

import { viewCommand } from './agent.js';
assert.deepEqual(viewCommand('make the text bigger').style, ['bigger']);
assert.deepEqual(viewCommand('much bigger text and dark mode').style, ['huge', 'dark']);
assert.equal(viewCommand('keep only the article and the search box').keep, 'the article and the search box');
assert.equal(viewCommand('simplify this page').keep, 'the main content only');
assert.equal(viewCommand('always show amazon like this').save, true);
assert.deepEqual(viewCommand('show the original page').style, ['original']);
assert.equal(viewCommand('play the latest video from marques brownlee'), null, 'tasks are not view commands');
assert.equal(viewCommand('find a bigger water bottle on amazon and add it to my cart please'), null, 'a task saying bigger is not a restyle');
console.log('view commands ok');
import { addressed } from './agent.js';
assert.equal(addressed('Nova, play the latest video'), 'play the latest video');
assert.equal(addressed('Hey Noah play some music'), 'play some music', 'a common mishearing');
assert.equal(addressed('so close your eyes and try to buy a water bottle'), null, 'talking to the judges is not a request');
assert.equal(addressed('the innovation here is'), null, 'innovation is not her name');
console.log('name gate ok');

assert.equal(addressed('Noah, play music'), 'play music', 'Nova misheard as Noah');
assert.equal(addressed('Aria, open YouTube', 'Aria'), 'open YouTube', 'a renamed assistant');
assert.equal(addressed('Arya open YouTube', 'Aria'), 'open YouTube', 'one letter off');
assert.equal(addressed('Jarvis, play music', 'Jarvis'), 'play music');
assert.equal(addressed('Jar vis play music', 'Jarvis'), 'play music', 'a name heard as two words');
assert.equal(addressed('area of a circle', 'Aria'), null, 'a word close to the name, not addressed to her');
assert.equal(addressed('Also Sarah, can you open youtube in the background', 'Sara'), 'can you open youtube in the background', 'a second request: "also" before her name');
assert.equal(addressed('and also Nova play music'), 'play music');
{
  const { splitConcurrent: sc } = await import('./agent.js');
  assert.deepEqual(sc('can you open youtube and search for a hindi song in a tab, while opening wikipedia in this tab'), { bg: 'open youtube and search for a hindi song in a tab', here: 'open wikipedia in this tab' }, 'one sentence, two tasks');
  assert.deepEqual(sc('can you also open YouTube in another tab, also while opening Wikipedia'), { bg: 'open YouTube in another tab', here: 'open Wikipedia' }, 'as heard on 1 Dec');
  assert.deepEqual(sc('open wikipedia while playing some edm on youtube in a new tab'), { bg: 'play some edm on youtube in a new tab', here: 'open wikipedia' }, 'the tab half goes to the background, whichever side it is on');
  assert.deepEqual(sc('find cheap flights to goa, at the same time check my mail'), { bg: 'find cheap flights to goa', here: 'check my mail' });
  assert.equal(sc('play some music while I cook'), null, '"while I…" is one task');
  assert.equal(sc('open youtube and search for a hindi song'), null, '"and" stays one plan');
  const { looksLikeRequest: lr } = await import('./agent.js');
  assert.equal(lr('in the background can you open wikipedia page'), true, '"in the background" first is still a request');
  assert.equal(wantsBackground('in the background can you open wikipedia page'), true);
}
assert.equal(addressed('also I think so'), null, '"also" alone is not her name');
assert.equal(wantsBackground('also can you open youtube in the background and play some edm'), true, '"also" plus "in the background" is a new errand');
assert.equal(addressed('Nova play music', 'Aria'), null, 'the old name stops working');
console.log('renamed gate ok');


import { unspell } from './agent.js';
assert.equal(unspell('search for K U K Y O S on github'), 'search for kukyos on github');
assert.equal(unspell('my username is K-U-K-Y-O-S'), 'my username is kukyos');
assert.equal(unspell('K for kite, U for umbrella, K for kite, Y for yak, O for orange, S for sun'), 'kukyos');
assert.equal(unspell('email a r m a a n at the rate g m a i l dot com'), 'email armaan@gmail.com');
assert.equal(unspell('flights to the U S A'), 'flights to the USA', 'short acronyms stay capitals');
assert.equal(unspell('I want a bottle'), 'I want a bottle', 'ordinary words untouched');
assert.equal(unspell('play the latest video'), 'play the latest video');
assert.equal(unspell('k u k y o s at the rate g m a i l dot com'), 'kukyos@gmail.com');
console.log('spelling ok');

import { wantsBackground, stripBackground, besideMedia } from './agent.js';
const yt = { url: 'https://www.youtube.com/watch?v=abc', audible: true };
assert.equal(wantsBackground('open my mail and check for job applications', yt), true, 'watching a video: errands go to the background');
assert.equal(wantsBackground('open my mail and check for job applications', { url: 'https://en.wikipedia.org/wiki/X' }), false, 'nothing playing: foreground');
assert.equal(wantsBackground('check my mail in the background', {}), true, 'said so');
assert.equal(wantsBackground('find the cheapest flight without leaving this page', {}), true);
assert.equal(wantsBackground('open my mail and switch to it', yt), false, 'asked to be shown');
assert.equal(wantsBackground('what is this video about', yt), false, 'about the page in front');
assert.equal(wantsBackground('pause the video', yt), false);
assert.equal(wantsBackground('summarise this page', yt), false);
assert.equal(wantsBackground('search amazon for a lunch box', { url: 'https://www.amazon.in/s?k=x' }), false, 'shopping page stays foreground');
assert.equal(stripBackground('check my gmail for job replies in the background'), 'check my gmail for job replies');
assert.equal(stripBackground('find train times to Chennai while I watch this'), 'find train times to Chennai');
assert.equal(stripBackground('in the background, open my mail and check for job replies'), 'open my mail and check for job replies');
assert.equal(wantsBackground('youtube pe arijit singh ka latest gaana chalao', yt), false, 'a new song replaces the video, in front');
assert.equal(wantsBackground('open youtube and play the latest video from marques brownlee', yt), false);
assert.equal(wantsBackground('play some lofi in the background', yt), true, 'unless they say background');
console.log('background routing ok');
// from the real 26 Nov transcript: these stay in front
const spotify = { url: 'https://open.spotify.com/' };
assert.equal(wantsBackground("i've logged in. can you play a hindi song? or just play whatever playlist i have", spotify), false, 'follow-up on the Spotify page');
assert.equal(wantsBackground('my library is not empty', yt), false, 'a remark is not an errand');
assert.equal(wantsBackground('can you check my gmail for replies to my job applications', yt), true, 'the real errand still goes');
assert.equal(wantsBackground('check my gmail for job replies', spotify), false, 'a music site that is not playing is not "watching"');
assert.equal(wantsBackground('check my gmail for job replies', { ...spotify, audible: true }), true, 'unless it is playing');
console.log('transcript cases ok');
import { isStop } from './agent.js';
for (const s of ['stop', 'Stop.', 'can you stop—', 'can you be quiet?', 'Okay, now what can you stop talking?', 'please stop talking', 'just shut up', 'enough', 'Nova, stop', 'ruko'])
  assert.ok(isStop(s), `stop: ${s}`);
for (const s of ['search for bus stops near me', 'find a stopwatch on amazon', 'what time does the store close'])
  assert.ok(!isStop(s), `not stop: ${s}`);
console.log('stop phrasings ok');
import { isDashboard, isNovellaAccount } from './agent.js';
for (const s of ['just open my dashboard', 'No, the dashboard to see my costs.', 'open just my dashboard', 'show me my costs', 'how much have I spent', 'open the cost dashboard', 'show my speko balance', 'open your settings'])
  assert.ok(isDashboard(s), `dashboard: ${s}`);
for (const s of ['open my aws billing dashboard', 'search amazon for a dashboard camera', 'open youtube'])
  assert.ok(!isDashboard(s), `not dashboard: ${s}`);
console.log('dashboard phrasings ok');

import { keyNeedsConfirm, typesText } from './agent.js';
const key = keys => ({ type: 'key', keys }), pay = { label: 'Place your order', button: true };
assert.ok(keyNeedsConfirm(key('Enter'), 'https://x.in/checkout', null), 'Enter on checkout, as before');
for (const k of ['Enter', 'Return', 'Space', 'Control+Enter']) assert.ok(keyNeedsConfirm(key(k), 'https://x.in/a', pay), `${k} on a pay button`);
for (const k of ['Tab Enter', 'Tab Tab Space']) assert.ok(keyNeedsConfirm(key(k), 'https://x.in/a', null), `${k}: unknown landing place`);
assert.ok(!keyNeedsConfirm(key('Space'), 'https://youtube.com/watch', { label: '', button: false }), 'space pauses a video');
assert.ok(!keyNeedsConfirm(key('Enter'), 'https://x.in/a', { label: 'Search', button: true }));
assert.ok(!keyNeedsConfirm(key('Tab Tab'), 'https://x.in/checkout', pay) && !keyNeedsConfirm({ type: 'click' }, 'https://x.in/checkout', pay));
for (const k of ['a', '5', 'Shift+A', 'Space', 'num1', 'numadd', '+', 'é']) assert.ok(typesText(k), `${k} types`);
for (const k of ['Enter', 'Tab', 'ArrowLeft', 'Escape', 'PageDown', 'F5', 'Backspace']) assert.ok(!typesText(k), `${k} does not type`);
console.log('key gate ok');

import { submitNeedsConfirm } from './agent.js';
const typed = { type: 'type', submit: true };
assert.ok(submitNeedsConfirm(typed, 'https://x.in/checkout', { label: 'Coupon', type: 'text' }));
assert.ok(!submitNeedsConfirm({ type: 'type' }, 'https://x.in/checkout', { label: 'Name' }), 'typing alone submits nothing');
for (const el of [{ type: 'search' }, { label: 'Search orders' }, { role: 'searchbox' }]) assert.ok(!submitNeedsConfirm(typed, 'https://x.in/orders', el));
assert.ok(!submitNeedsConfirm(typed, 'https://x.in/', { label: 'Search' }));
console.log('submit gate ok');

// group D: everyday sentences that were taken for commands
let dbad = 0; const D = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { dbad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
for (const s of ['cancel my amazon order', 'cancel my booking on redbus', 'quiet cafes near me', 'silence of the lambs movie', 'hush puppies shoes price', 'bas stand in chennai', 'enough money for a car', 'abort mission movie cast', 'stopover flights to delhi', 'bass guitar lessons'])
  D(`not stop: ${s}`, isStop(s), false);
for (const s of ['stop', 'Stop!', 'nova stop', 'stop now', 'stop it', 'stop everything', 'stop the task', 'stop that search right now', 'please stop', 'cancel', 'cancel that', 'cancel it please', 'cancel everything', 'cancel the task', 'cancel the order', 'cancel this payment', 'abort', 'abort now', 'quiet', 'quiet please', 'be quiet', 'shut up', 'shut up nova', 'enough', "that's enough", 'enough now', 'enough talking', 'silence', 'silence please', 'hush', 'hush now', 'bas', 'bas karo', 'bas ab', 'ruko', 'ruko zara', 'रुको', 'बस', 'बस करो', 'நிறுத்து', 'ನಿಲ್ಲಿಸು', 'ఆపు', 'wait stop', 'no stop', 'okay stop', 'stop stop stop'])
  D(`stop: ${s}`, isStop(s), true);
for (const s of ['the giant panda', 'who invented dark mode', 'is there a dark mode in gmail', 'what is calm mode', 'huge discount on phones', 'how do i get larger text in word']) D(`not a restyle: ${s}`, viewCommand(s), null);
for (const [s, want] of [['make the text bigger', ['bigger']], ['dark mode', ['dark']], ['make it dark', ['dark']], ['i need larger text', ['bigger']], ['huge text', ['huge']], ['make it huge', ['huge']], ['huge', ['huge']], ['hide the images', ['calm']], ['can you make the text bigger', ['bigger']], ['much bigger text and dark mode', ['huge', 'dark']], ['high contrast', ['contrast']]]) D(`restyle: ${s}`, viewCommand(s)?.style, want);
for (const s of ['show my account on amazon', 'open settings on this page', 'check my balance in paytm', 'my credits on udemy', 'open the settings of youtube']) D(`not her dashboard: ${s}`, isDashboard(s), false);
for (const s of ['open the settings', 'show my costs in here', 'open settings in nova', 'how much have i spent']) D(`her dashboard: ${s}`, isDashboard(s), true);
for (const s of ['open my account', 'sign in to novella', 'nova log me out of my novella account', 'show my novella profile', 'log into novella']) D(`novella account: ${s}`, isNovellaAccount(s), true);
for (const s of ['open my account on amazon', 'sign in', 'log out', 'sign in to gmail', 'open my account in netflix', 'show my profile on github']) D(`not novella account: ${s}`, isNovellaAccount(s), false);
for (const [s, want] of [['plan a for today', 'plan a for today'], ['double a battery', 'double a battery'], ['double o seven', 'double o seven'], ['vitamin c for skin', 'vitamin c for skin'], ['K for kite, U for umbrella, K for kite', 'kuk'], ['g double o g l e', 'google'], ['s c double o l', 'scool']]) D(`spelling: ${s}`, unspell(s).toLowerCase(), want);
for (const [q, labels, want] of [['close', ['Close account', '×'], '×'], ['close', ['Close account', '✕'], '✕'], ['close', ['Close account'], 'Close account'], ['sign in', ['Sign in with Google', 'Sign in'], 'Sign in']]) D(`click ${q}`, matchLabel(q, labels.map((label, i) => ({ i, label })))?.label, want);
if (dbad) { console.log(`${dbad} failed`); process.exit(1); }
console.log('everyday sentences ok');

// 1 Dec: ElevenLabs session, small talk became tasks ("From the background: yes, I can hear you")
import { smallTalk, yesNo as yn } from './agent.js';
assert.equal(smallTalk('can you hear me'), 'Yes, I can hear you.');
assert.equal(smallTalk('hello, hello, hello'), 'Hi! What can I do for you?');
assert.equal(smallTalk("i'm good"), 'Glad to hear it. What can I do for you?');
for (const s of ['oh, what can you tell me', 'open two tabs', 'hello can you open youtube', 'can you hear the video']) assert.equal(smallTalk(s), null, s);
assert.equal(yn('Yeah, continue.'), true);
console.log('small talk ok');
{ // turn-taking: "open X" over a video is shown beside it, never hidden; play and page commands stay as said
  const yt = { url: 'https://www.youtube.com/watch?v=x' };
  assert.equal(wantsBackground('open gmail', yt), false, '"open gmail" over a video is not a background errand');
  assert.match(besideMedia('open wikipedia', yt), /new tab/, '"open wikipedia" over a video opens a new tab');
  assert.equal(besideMedia('play lofi', yt), 'play lofi', 'play replaces the video');
  assert.equal(besideMedia('open wikipedia', { url: 'https://en.wikipedia.org/wiki/X' }), 'open wikipedia', 'no video: as said');
  console.log('turn-taking ok');
}
{ // personal data leaves as tokens and comes back for the action (pii.js)
  const { vault, redact, luhn, verhoeff } = await import('./pii.js');
  assert.ok(luhn('4111111111111111') && !luhn('4111111111111112'));
  assert.ok(verhoeff('234123412346') && !verhoeff('234123412345'));
  const v = vault();
  const s = 'Mail riya.k@example.com or +91 98765 43210, UPI riya@okaxis, card 4111-1111-1111-1111, Aadhaar 2341 2341 2346, PAN ABCPE1234F';
  const m = v.mask(s);
  assert.equal(m, 'Mail <EMAIL_1> or <PHONE_1>, UPI <UPI_1>, card <CARD_1>, Aadhaar <AADHAAR_1>, PAN <PAN_1>');
  assert.equal(v.unmask(m), s, 'round trip');
  assert.equal(v.mask('again riya.k@example.com'), 'again <EMAIL_1>', 'same value, same token');
  for (const keep of ['₹1,299 only', '02/12/2026', 'PIN 560001', 'card 4111 1111 1111 1112', 'Aadhaar 2341 2341 2345', 'order 1234567890123', 'step 3 of 12', 'call 12345 67890'])
    assert.equal(v.mask(keep), keep, keep);
  assert.equal(v.mask('1234 5678 9012 3456'), '1234 5678 9012 3456', 'no Aadhaar cut out of a longer number');
  assert.deepEqual(v.unmask({ say: 'Typing <PHONE_1>', action: { type: 'fill', fields: [{ i: 2, value: '<EMAIL_1>' }] }, n: 3 }),
    { say: 'Typing +91 98765 43210', action: { type: 'fill', fields: [{ i: 2, value: 'riya.k@example.com' }] }, n: 3 });
  assert.equal(v.unmask('<EMAIL_9> stays'), '<EMAIL_9> stays', 'unknown tokens are left alone');
  assert.deepEqual(v.mask({ a: ['x 9876543210'], b: 5, c: null }), { a: ['x <PHONE_2>'], b: 5, c: null });
  assert.equal(redact('me: a@b.co, 9876543210'), 'me: <EMAIL>, <PHONE>');
  console.log('pii ok');
}
