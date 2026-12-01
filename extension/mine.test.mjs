// node mine.test.mjs: spending and health phrases, understood without the AI
import { parseMine, number, category } from './mine.js';
let bad = 0;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const brief = r => !r ? null : r.op === 'add' ? r.list.map(x => [x.kind, x.n, x.what || '', x.day].join(' ')).join(' + ') : r.op === 'total' ? `total ${r.kind} ${r.period}${r.cat ? ' ' + r.cat : ''}` : r.op === 'goal' ? `goal ${r.kind} ${r.n}/${r.per}` : r.op === 'strip' ? `strip ${r.kind} ${r.on}` : r.op;
const P = (s, want, o) => check(s, brief(parseMine(s, o)), want);

for (const [s, n] of [['250', 250], ['1,200', 1200], ['2k', 2000], ['1.5 lakh', 150000], ['two hundred and fifty', 250], ['a hundred', 100], ['seven and a half', 7.5], ['7 and a half', 7.5], ['half an', .5], ['twenty-five', 25], ['one thousand two hundred', 1200], ['a', 1]]) check(`number ${s}`, number(s), n);

// your sentence, and how people say the rest
P('I wanna see my Spendings for today on the tab list bar space', 'strip spend true');
for (const s of ['show my spending on the tab bar', 'show me my spendings on the tab strip.', 'put my spending in the tab bar', 'I want to see my spending today on the tab bar', 'pin my expenses to the top bar', 'show how much i spent today on the tab bar', "can i see today's spending on the tabs"]) P(s, 'strip spend true');
P('show my water on the tab bar', 'strip water true'); P('put my steps on the tab strip', 'strip steps true');
for (const s of ['hide my spending', 'hide my spending from the tab bar', 'remove my spending from the tab bar', 'take my spending off the tab bar']) P(s, 'strip spend false');
P('hide it', 'strip null false', { recent: true }); P('hide it', null);
P('I spent 250 on lunch', 'spend 250 lunch 0'); P('I spent ₹250 on lunch.', 'spend 250 lunch 0'); P('spent rs 40 on the bus', 'spend 40 bus 0'); P('i spent 250 rupees on lunch today', 'spend 250 lunch 0');
P('I just paid 1,200 for shoes', 'spend 1200 shoes 0'); P('I spent two hundred and fifty rupees on coffee', 'spend 250 coffee 0'); P('yesterday I spent 300 on petrol', 'spend 300 petrol -1'); P('i spent 300 on petrol yesterday', 'spend 300 petrol -1');
P('I spent 250 on lunch and 40 on the bus', 'spend 250 lunch 0 + spend 40 bus 0'); P('log an expense of 99 for recharge', 'spend 99 recharge 0'); P('add 60 rupees on chai', 'spend 60 chai 0'); P('lunch cost me 180', 'spend 180 lunch 0'); P('i bought a notebook for 80', 'spend 80 notebook 0'); P('I spent 500', 'spend 500  0');
P('I drank 2 glasses of water', 'water 2  0'); P('I had a glass of water', 'water 1  0'); P('log 500 ml of water', 'water 2  0'); P('i drank a litre of water', 'water 4  0');
P('I slept 7 and a half hours', 'sleep 7.5  0'); P('i slept for 6 hours and 30 minutes last night', 'sleep 6.5  0'); P('I got 8 hours of sleep', 'sleep 8  0'); P('I walked 8,000 steps', 'steps 8000  0'); P('i weigh 72 kg', 'weight 72  0');
P('my mood is good', 'mood 4  0'); P('log my mood as 2', 'mood 2  0'); P('I worked out for 40 minutes', 'workout 40 worked out 0'); P('i ran for half an hour', 'workout 30 ran 0'); P('I studied physics for 2 hours', 'study 120 physics 0');
P('how much have I spent today', 'total spend today'); P('how much did i spend on food this week?', 'total spend week food'); P('how much have i spent this month on travel', 'total spend month travel'); P('how much did i spend on coffee', 'total spend month coffee');
P("what's my spending today", 'total spend today'); P('what did i spend yesterday', 'total spend yesterday'); P('how much water have i had today', 'total water today'); P('how many steps today', 'total steps today'); P('how long did i sleep last night', 'total sleep today');
P('how much can i spend today', 'total spend today'); P('how much today?', 'total null today', { recent: true }); P('how much today?', null); P('and this week?', 'total null week', { recent: true });
P('my budget is 500 a day', 'goal spend 500/day'); P('set my monthly budget to 15,000', 'goal spend 15000/month'); P('set my budget to 10k per month', 'goal spend 10000/month'); P('my water goal is 8 glasses', 'goal water 8/day'); P('set my step goal to 8000', 'goal steps 8000/day'); P('my study goal is 2 hours a day', 'goal study 120/day'); P('remove my budget', 'goal spend 0/day');
P('undo that', 'undo', { recent: true }); P('undo that', null); P('delete the last expense', 'undo');
P('open my health page', 'page'); P('review my cards', 'review'); P('quiz me on what I learned', 'review'); P('quiz me on this page', null); P('review this article', null);
// everyday requests that must go where they always went
for (const s of ['how much have i spent', 'how much have I spent on nova', 'show my costs', 'show my speko balance', 'open the cost dashboard', 'open youtube', 'find the cheapest bus to chennai tomorrow', 'play lofi on youtube', 'add this to my cart', 'add 2 to the cart', 'add a note to buy milk', 'log in to my account', 'log in', 'sign me up',
  'set a timer for 10 minutes', 'add 10 minutes to the timer', 'i spent 2 hours on this', 'i spent two hours reading', 'how much does this cost', 'this cost 400 rupees', 'what does it cost', 'how much is the first one', 'how much is a ticket to goa', 'search for shoes under 2000', 'buy shoes for 1200', 'bookmark this page', 'put the tabs on the side', 'show my tabs', 'show my bookmarks bar',
  'hide the bookmarks bar', 'remove this tab', 'clear the tasks', 'switch to the youtube tab', 'remember that i like tea', 'scroll down', 'add water bottle to my amazon cart', 'search water on amazon', 'how many steps are in this recipe', 'what is the weather today', 'what did he spend the money on', 'open my mail', 'i paid for it already', 'i paid attention in class',
  'put this tab in the shopping group', 'remove the money heist tab', 'show me my email in the tab', 'order lunch for 250', 'pay 500 to ravi', 'send 500 to ravi', 'read the water bill', 'show my study notes', 'open my cards', 'remove the cards', 'track my order', 'what is spending', 'mood board ideas', 'run the code for 10 minutes', 'mute the tab'])
  for (const recent of [false, true]) if (!(recent && /^(hide|remove|undo)/.test(s))) P(s, null, { recent });
check('categories', ['lunch', 'uber to work', 'vegetables', 'netflix', 'umbrella', 'bus ticket', ''].map(category), ['food', 'transport', 'groceries', 'bills', 'other', 'transport', 'other']);
check('very long text is left alone', parseMine('i spent 5 on ' + 'x'.repeat(300)), null);
const t0 = Date.now(); for (const s of ['i spent ' + 'two hundred and '.repeat(9), 'i spent ' + '1 and '.repeat(25), 'a '.repeat(75), 'how much ' + 'so far '.repeat(18)]) parseMine(s, { recent: true });
check('never slow', Date.now() - t0 < 200, true);
console.log(bad ? `${bad} failed` : 'mine ok'); process.exit(bad ? 1 : 0);
