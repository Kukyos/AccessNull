// node book.test.mjs: the user's own book (spending, health), without Electron
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { make, dayOf, shift } from './book.js';
import { parseMine } from '../extension/mine.js';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-book-')), file = path.join(dir, 'me.bin');
let bad = 0, clock = new Date(2026, 11, 2, 15, 0).getTime(), pushes = 0, sealable = true;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const x = b => Buffer.from(b).map(v => v ^ 0x5a), mk = (f = file) => make({ file: () => f, seal: s => x(Buffer.from(s)), open: b => x(b).toString(), canSeal: () => sealable, now: () => ++clock, changed: () => pushes++ });
let B = mk();
const say = s => { const p = parseMine(s, { recent: true }); return p.op === 'add' ? B.add(p.list) : p.op === 'total' ? B.ask(p.kind || 'spend', p.period, p.cat) : p.op === 'goal' ? B.goal(p.kind, p.n, p.per) : p.op === 'strip' ? B.strip(p.kind, p.on) : B.undo(); };

// your own example, start to end
check('nothing yet', [B.chips(), say('how much have i spent today').text], [[], 'Nothing logged today.']);
check('on the strip', say('I wanna see my Spendings for today on the tab list bar space').text, "It's on your tab bar. Spent today: 0 rupees.");
check('lunch', say('I spent 250 on lunch').text, 'Logged 250 rupees on lunch.');
check('strip follows', B.chips().map(c => [c.value, c.tone, c.pct]), [['₹250', 'ok', 0]]);
check('budget', say('my budget is 500 a day').text, 'Okay, your budget is 500 rupees a day.');
check('second', [say('i spent 100 on the bus').text, B.chips()[0].tone], ['Logged 100 rupees on bus. 350 rupees today. 150 left today.', 'ok']);
let r = B.add([{ kind: 'spend', n: 60, what: 'chai', cat: 'food' }]); check('80% of the budget worries her, once', [r.mood, B.chips()[0].tone, B.add([{ kind: 'spend', n: 10, what: 'x' }]).mood], ['worried', 'warn', null]);
check('over', [say('i spent 1,200 on shoes').text, B.chips()[0].tone], ['Logged 1,200 rupees on shoes. 1,620 rupees today. 1,120 over your budget for today.', 'over']);
check('undo takes back the last one only', [say('undo that').text, B.chips()[0].value, say('undo that').text], ['Removed 1,200 rupees on shoes.', '₹420', 'There is nothing to undo.']);
check('several at once, undone together', [say('I spent 250 on lunch and 40 on the bus').text, say('undo that').text], ['Logged 250 rupees on lunch, and 40 rupees on bus. 710 rupees today. 210 over your budget for today.', 'Removed 250 rupees on lunch, and 40 rupees on bus.']);
check('by kind', [say('how much did i spend on food today').text, say('how much have i spent this week on travel').text], ['310 rupees on food today.', '100 rupees on travel in the last 7 days.']);
check('yesterday stays out of today', [say('i spent 900 on books yesterday').text, B.chips()[0].value, say('how much did i spend yesterday').text], ['Logged 900 rupees on books, for yesterday.', '₹420', '900 rupees yesterday.']);
// health
check('water', [say('my water goal is 2 glasses').text, say('i drank a glass of water').text], ['Okay, your water goal is 2 glasses of water a day.', 'Logged 1 glass of water. 1 glass of water to go.']);
r = B.add([{ kind: 'water', n: 1 }]); check('goal reached: she cheers, once', [r.text, r.mood, B.add([{ kind: 'water', n: 1 }]).mood], ["Logged 1 glass of water. That's your goal for today.", 'cheer', null]);
check('sleep', [say('I slept 7 and a half hours').text, say('how long did i sleep last night').text], ['Logged 7 hours 30 minutes of sleep.', '7 hours 30 minutes of sleep last night.']);
check('steps from a phone and a watch count once', [B.bulk([{ kind: 'steps', n: 8000, date: dayOf(clock) }], 'phone'), B.bulk([{ kind: 'steps', n: 7900, date: dayOf(clock) }], 'watch'), B.value('steps', B.today())].at(-1), 8000);
check('three chips at most, newest kept', [['water', 'steps', 'sleep'].forEach(k => B.strip(k, true)), B.chips().map(c => c.kind)].at(-1), ['water', 'steps', 'sleep']);
check('hide one, hide all', [(B.strip('water', false), B.chips().length), (B.strip(null), B.chips().length)], [2, 0]);
// what must never get in
for (const e of [{ kind: 'spend', n: -5 }, { kind: 'spend', n: NaN }, { kind: 'spend', n: Infinity }, { kind: 'spend', n: 0 }, { kind: 'spend', n: 1e9 }, { kind: 'mood', n: 9 }, { kind: 'mood', n: 0.5 }, { kind: 'sleep', n: 30 }, { kind: 'evil', n: 1 }, { kind: '__proto__', n: 1 }, { kind: 'constructor', n: 1 }, { kind: 'spend', n: 1, date: '2026-02-31' }, { kind: 'spend', n: 1, date: '2027-01-01' }, null]) check(`refused ${JSON.stringify(e)}`, B.add([e]).ok, false);
const n0 = B.view().count; B.add([{ kind: 'spend', n: 5, what: 'ok' }, { kind: 'spend', n: -1 }]); check('one bad one: none of them', B.view().count, n0);
B.add([{ kind: 'spend', n: 5, what: '<b>x</b>\n"; drop' + 'y'.repeat(200) }]); check('words are cleaned and short', [/[<>\n]/.test(B.view().entries[0].what), B.view().entries[0].what.length <= 60], [false, true]);
check('goals refused', [B.goal('__proto__', 1).ok, B.goal('spend', -1).ok, B.goal('spend', NaN).ok, B.strip('constructor', true).ok], [false, false, false, false]);
// importing twice adds nothing twice, but two equal coffees on one day are two
const rows = [{ kind: 'spend', n: 80, what: 'coffee', date: '2026-11-30' }, { kind: 'spend', n: 80, what: 'coffee', date: '2026-11-30' }, { kind: 'spend', n: 1, date: 'bad' }, { kind: 'nope', n: 1 }];
check('import', B.bulk(rows, 'bank'), { ok: true, added: 2, same: 0, skipped: 2 }); check('import again', B.bulk(rows, 'bank'), { ok: true, added: 0, same: 2, skipped: 2 });
// the file
check('on disk: not readable as text', /lunch|spend/.test(fs.readFileSync(file, 'latin1')), false);
const all = B.view().count; B = mk(); check('still there after a restart', [B.view().count, B.view().goals.spend], [all, 500]);
check('taken out whole', JSON.parse(B.export()).entries.length, all);
sealable = false; let threw = ''; try { B.add([{ kind: 'spend', n: 5 }]); } catch (e) { threw = e.message; } check('no encryption: nothing kept, and it says so', [/can't encrypt/.test(threw), B.view().count], [true, all]); sealable = true;
const f2 = path.join(dir, 'x.bin'); fs.writeFileSync(f2, 'garbage'); const C = mk(f2); C.add([{ kind: 'spend', n: 5 }]); check('a file that would not open is set aside', fs.readdirSync(dir).filter(f => /^x\.bin\.unreadable/.test(f)).length, 1);
const f3 = path.join(dir, 'y.bin'); fs.writeFileSync(f3, x(Buffer.from('{"entries":"no"}'))); check('a strange file does no harm', mk(f3).chips(), []);
const p0 = pushes; B.ask('spend', 'today'); B.chips(); B.view(); check('looking changes nothing', pushes, p0);
// midnight, and the end of a month
clock = new Date(2026, 11, 3, 0, 5).getTime(); B.strip('spend', true); check('a new day starts at 0', [B.chips()[0].value, B.ask('spend', 'yesterday').text.startsWith('425')], ['₹0', true]);
check('days', [shift('2026-03-01', -1), shift('2024-03-01', -1), shift('2026-12-31', 1)], ['2026-02-28', '2024-02-29', '2027-01-01']);
B.goal('spend', 0); B.goal('spend', 10000, 'month'); check('monthly budget on the strip', [B.chips()[0].pct > 0, B.chips()[0].of], [true, '']);
// what stands out, and what the AI may be given
B.erase(); const T = B.today(), rows2 = []; for (let i = 1; i <= 20; i++) { rows2.push({ kind: 'sleep', n: 5 + (i % 4), date: shift(T, -i) }, { kind: 'mood', n: 1 + (i % 4), date: shift(T, -i) }, { kind: 'spend', n: i <= 7 ? 400 : 200, what: 'zebrajuice', cat: 'zebracat', date: shift(T, -i) }, { kind: 'steps', n: 1000 + (i * 7919) % 5000, date: shift(T, -i) }); } B.bulk(rows2, 'f');
const ins = B.insights().map(i => i.text); check('a trend', ins.some(t => t.startsWith('Your spending is up 100% on the week before')), true); check('what goes together, not why', ins.some(t => /^More sleep and better mood often come together \(20 days\)\. That doesn't mean/.test(t)), true); check('no link out of noise', ins.some(t => /steps.*mood/i.test(t)), false);
const sum = JSON.stringify(B.summary()); check('the summary: totals only', [/zebra/.test(sum), /20\d\d-\d\d/.test(sum), /"entries"|"what"/.test(sum), sum.length < 4000], [false, false, false, true]); check('and it is written down', B.view().sent.length, 1);
check('passport given: written down too', [JSON.stringify(B.passportFor()), B.view().sent.length], ['[]', 2]); B.goal('spend', 500); check('streak', B.insights().some(i => i.text === '20 days in a row within your budget.'), true);
check('briefing', B.briefing().text, "Good morning. Yesterday you spent 400 rupees, within your budget. Today's budget is 500 rupees. " + `${(1000 + 7919 % 5000).toLocaleString('en-IN')} steps yesterday.`); check('charts', B.view().charts.map(c => [c.kind, c.days.length]), [['spend', 14], ['steps', 14], ['sleep', 14], ['mood', 14]]);
B.erase(); check('nothing to say', [B.insights(), B.sayInsights().text.startsWith('Nothing stands out'), B.briefing().text], [[], true, 'Good morning. Nothing on your page yet.']);
// cards: spaced out, marked by what really happened
const q = (n, ok) => ({ q: 'Q' + n, choices: ['a', 'b'], answer: 0, why: '', quote: '', ok });
B.record({ topic: 'Plants', url: 'javascript:alert(1)', results: [q(1, true), q(2, false), q(3, true)] }); B.strip('cards', true);
check('nothing due today, no script address kept', [B.due().length, B.raw().cards[0].url, B.chips().at(-1).value], [0, '', '0']);
clock += 864e5; check('due tomorrow', [B.due().map(c => c.q), B.chips().at(-1).name], [['Q1', 'Q2', 'Q3'], '3 cards to review']);
B.graded(B.due().map(c => ({ ...c, ok: c.q !== 'Q3' }))); check('right moves a card on, wrong sends it back to tomorrow', B.raw().cards.map(c => c.box), [1, 1, 0]);
check('passport', B.passport().map(t => [t.topic, t.level, t.right, t.asked]), [['Plants', 'learning', 4, 6]]);
B.record({ topic: 'Maths', results: [q(1, true), q(2, true), q(3, true)] }); check('shown, not yet solid', B.passport().find(t => t.topic === 'Maths').level, 'shown');
clock += 864e5; B.graded(B.raw().cards.filter(c => c.topic === 'Maths').map(c => ({ ...c, ok: true }))); check('solid on another day', B.passport().find(t => t.topic === 'Maths').level, 'solid');
B.erase(); check('erased, on disk too', [B.view().count, mk().view().count, B.chips()], [0, 0, []]);
const big = Array.from({ length: 20000 }, (_, i) => ({ kind: 'spend', n: 1 + i % 900, what: 'w' + i, date: shift('2026-12-02', -(i % 700)) })), t0 = Date.now(); B.bulk(big, 'bank'); B.strip('spend', true); for (let i = 0; i < 50; i++) B.chips(); check('20,000 entries stay quick', Date.now() - t0 < 4000, true);
fs.rmSync(dir, { recursive: true, force: true });
console.log(bad ? `${bad} failed` : 'book ok'); process.exit(bad ? 1 : 0);
