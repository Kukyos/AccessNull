// What the user says about their own money and health, understood without the AI: "I spent 250 on lunch", "how much today?",
// "show my spending on the tab bar". Pure functions: background.js asks parseMine() before anything else and hands the result
// to browser/book.js (the encrypted file). Nothing here is logged, kept in the task list or sent anywhere.
const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG = { hundred: 100, thousand: 1000, lakh: 1e5, lakhs: 1e5, k: 1000 };
const WORDS = [...Object.keys(ONES), ...Object.keys(BIG)].filter(w => w !== 'k').join('|');
// a number as people say or type it: 250, 1,200, 2.5, 2k, two hundred and fifty, a, half, seven and a half
const DIGITS = '\\d[\\d,]*(?:\\.\\d+)?(?: ?k\\b| lakhs?\\b| thousand\\b| hundred\\b)?';
const SPELT = `(?:a |an )?(?:${WORDS})(?:[ -](?:and )?(?:${WORDS}))*`;
const NUM = `(?:(?:${DIGITS}|${SPELT}|a|an|half an?)(?: and a half)?)`;
export function number(s) {
  let t = String(s).toLowerCase().trim(), add = 0;
  if (/ and a half$/.test(t)) { add = .5; t = t.replace(/ and a half$/, ''); }
  if (/^half an?$/.test(t)) return .5;
  if (/^an?$/.test(t)) return 1 + add;
  const d = t.match(/^(\d[\d,]*(?:\.\d+)?) ?(k|lakhs?|thousand|hundred)?$/);
  if (d) return +d[1].replace(/,/g, '') * (BIG[d[2]] || 1) + add;
  let total = 0, part = 0;
  for (const w of t.replace(/^an? /, 'one ').split(/[ -]+/)) {
    if (w === 'and') continue;
    if (w in ONES) part += ONES[w];
    else if (w === 'hundred') part = (part || 1) * 100;
    else if (w in BIG) { total += (part || 1) * BIG[w]; part = 0; }
    else return NaN;
  }
  return total + part + add;
}

const CUR = '(?:₹ ?|rs\\.? ?|inr ?|rupees? )?', RS = '(?: ?(?:rupees?|rs\\.?|inr|bucks|/-))?';
const MONEY = `${CUR}(${NUM})${RS}`;
const DAY = '(?: (today|yesterday|this morning|tonight|last night|just now))?';
// what a spending was for, by the words people use. Unknown words stay "other": the user's own words are kept beside it
const CATS = [
  ['food', /lunch|dinner|breakfast|snacks?|coffee|chai|tea\b|juice|food|pizza|burger|biryani|dosa|meal|restaurant|cafe|canteen|swiggy|zomato|eat/],
  ['groceries', /grocer|vegetable|veggies|fruit|milk|bigbasket|blinkit|zepto|instamart|dmart|ration/],
  ['transport', /bus\b|auto\b|cab|taxi|uber|ola\b|rapido|metro|train|petrol|fuel|diesel|flight|ticket|parking|toll/],
  ['bills', /rent|bill|recharge|electric|wifi|internet|water bill|gas\b|emi|insurance|subscription|netflix|spotify|phone/],
  ['health', /medicine|doctor|pharmac|hospital|gym|tablets|clinic|dentist/],
  ['learning', /book|course|tuition|fees?\b|exam|stationery|college|school/],
  ['fun', /movie|game|party|concert|outing|trip\b/],
  ['shopping', /shoes?|clothes|shirt|dress|amazon|flipkart|myntra|gift|shopping|phone case|headphones/],
];
export const category = what => CATS.find(([, re]) => re.test(String(what || '').toLowerCase()))?.[0] || 'other';

const KINDS = { spending: 'spend', spendings: 'spend', spend: 'spend', expenses: 'spend', expense: 'spend', 'expenditure': 'spend', money: 'spend', budget: 'spend', water: 'water', steps: 'steps', step: 'steps', walking: 'steps', sleep: 'sleep',
  mood: 'mood', weight: 'weight', workout: 'workout', workouts: 'workout', exercise: 'workout', study: 'study', studying: 'study', reviews: 'cards', cards: 'cards', flashcards: 'cards' };
const KIND = Object.keys(KINDS).sort((a, b) => b.length - a.length).join('|');
const day = w => (/yesterday|last night/.test(w || '') ? -1 : 0);
const period = w => /yesterday|last night/.test(w || '') ? 'yesterday' : /week/.test(w || '') ? 'week' : /month/.test(w || '') ? 'month' : 'today';
const PERIOD = '(today|yesterday|last night|this week|this month|so far|so far today|for today|for the day|for this week|for this month)';
const LEAD = '(?:(?:i |we )?(?:want|wanna|would like|d like)(?: to)? |let me |can i |could i )?(?:see |show(?: me)? |put |display |pin |keep |have |add )';
const BAR = '(?:on|in|at|to|up on|up in|into) (?:the |my )?(?:tabs?|top)(?: ?(?:list|bar|strip|row|space|line|area))*';
const hoursToMin = (n, unit) => /hour|hr/.test(unit) ? n * 60 : n;
const tidy = s => String(s || '').replace(/\b(my|the|a|an|some)\b ?/g, '').replace(/ (today|yesterday|just now|this morning|tonight|last night)$/, '').trim().slice(0, 40);

// "250 on lunch and 40 on the bus": several in one sentence
function spends(rest, when) {
  const out = [];
  for (const part of rest.split(new RegExp(`(?:,| and|, and) (?=${CUR}\\d)`))) {
    const m = part.trim().match(new RegExp(`^${MONEY}(?: (?:on|for|at|in|to) (.+?))?${DAY}$`));
    if (!m) return null;
    const n = number(m[1]), what = tidy(m[2]);
    if (!(n > 0) || /^(hours?|hrs?|minutes?|mins?|days?|weeks?|months?|years?)\b/.test(m[2] || '')) return null;
    out.push({ kind: 'spend', n, what, cat: category(what), day: day(m[3] || when) });
  }
  return out;
}

// recent: the last thing said was about this too, so "how much today?", "undo that" and "hide it" mean it
export function parseMine(text, { recent = false } = {}) {
  let t = String(text).toLowerCase().replace(/[’]/g, "'").replace(/(?<!\d)[,!?]|[,!?](?!\d)|\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim().replace(/ (please|okay|ok|thanks|thank you)$/, '').replace(/^(please|hey|so|okay|ok|and|nova) /, '');
  if (t.length > 160) return null;
  let m;
  const R = s => t.match(new RegExp(`^${s}$`));

  // ---- the tab strip and the page
  if ((m = R(`${LEAD}(?:my |the )?(?:daily |today'?s? )?(${KIND})(?: ${PERIOD})? ${BAR}`)) || (m = R(`${LEAD}(?:how much (?:i've|i have|i) spent)(?: ${PERIOD})? ${BAR}`)))
    return { op: 'strip', kind: KINDS[m[1]] || 'spend', on: true };
  if ((m = R(`(?:hide|remove|take|clear|get rid of)(?: off)? (?:my |the )?(${KIND})(?: (?:chip|widget|counter))?(?: ${BAR.replace('(?:on|in|at|to|up on|up in|into)', '(?:on|in|from|off|out of|away from)')}| off| away)?`)) && !/^(clear|remove) (my |the )?(budget|money|cards|flashcards|reviews)$/.test(t)) {
    if (/ (tab|top)| off$| away$|chip|widget|counter|^hide/.test(t)) return { op: 'strip', kind: KINDS[m[1]], on: false };
  }
  if (recent && R(`(?:hide|remove) (?:it|that|this)(?: ${BAR.replace('(?:on|in|at|to|up on|up in|into)', '(?:from|off|on)')})?|take (?:it|that) off(?: the)?(?: tabs?)?(?: bar| strip)?`)) return { op: 'strip', kind: null, on: false };
  if (R('(?:open|show|show me|take me to|go to) (?:my )?(?:me page|own page|health page|health|spending page|spendings page|money page|data page|personal page|habits|health and spending)')) return { op: 'page' };

  if (R('(?:review|revise|practi[cs]e|go over|test me on|quiz me on) (?:my |the )?(?:cards|flashcards|flash cards|reviews|due cards|what i (?:learned|learnt|studied))|(?:start|do) (?:my |a )?reviews?|what do i need to review')) return { op: 'review' };

  // ---- putting something in
  if ((m = t.match(/^(today |yesterday )?(?:i |i've |i have |we )?(?:just )?(?:spent|paid|shelled out|blew) (.+)$/))) { const list = spends(m[2], m[1]); if (list) return { op: 'add', list }; }
  if ((m = t.match(/^(?:log|add|note|record|put down|track)(?: down)?(?: an?| my)?(?: new)? ?(?:expense|spending|spend|purchase)?(?: of)? (.+)$/)) && new RegExp(`^${CUR}(?:${NUM})${RS}(?: (?:on|for|at) |$)`).test(m[1]) && /expense|spending|spend|purchase|₹|rs|rupee|bucks| on | for | at /.test(t)
    && !/\b(glass|glasses|ml|litres?|liters?|steps|minutes?|mins?|hours?|kgs?|kilos?|alarm|timer)\b/.test(t)) { const list = spends(m[1]); if (list) return { op: 'add', list }; }
  if ((m = R(`(?:my |the )?([a-z][a-z ]{1,30}?) cost(?: me)? ${MONEY}${DAY}`)) && !/^(how|what|which|it|this|that|who|does|will|would|can)\b/.test(m[1])) return { op: 'add', list: [{ kind: 'spend', n: number(m[2]), what: tidy(m[1]), cat: category(m[1]), day: day(m[3]) }] };
  if ((m = R(`(?:i |i've )?(?:just )?bought (.{2,40}?) for ${MONEY}${DAY}`))) return { op: 'add', list: [{ kind: 'spend', n: number(m[2]), what: tidy(m[1]), cat: category(m[1]), day: day(m[3]) }] };
  if ((m = R(`(?:i |i've |i have )?(?:just )?(?:drank|had|drunk|log|add|finished|logged)(?: another)?(?: (${NUM}))?(?: more)? ?(glass|glasses|cups?|bottles?|ml|millilit(?:re|er)s?|lit(?:re|er)s?|l)(?: of)? water${DAY}`)))
    return { op: 'add', list: [{ kind: 'water', n: Math.round(number(m[1] || 'a') * ({ m: 1 / 250, b: 2, l: 4 }[m[2][0]] || 1) * 100) / 100, day: day(m[3]) }] };
  if ((m = R(`(?:i )?(?:just )?(?:slept|sleep|got)(?: for)?(?: about)? (${NUM}) ?(?:hours?|hrs?)(?: and (${NUM}) ?(?:minutes?|mins?))?(?: of sleep| sleep)?${DAY}`)) && /sle/.test(t)) return { op: 'add', list: [{ kind: 'sleep', n: Math.round((number(m[1]) + (m[2] ? number(m[2]) / 60 : 0)) * 100) / 100, day: /yesterday/.test(m[3] || '') ? -1 : 0 }] };
  if ((m = R(`(?:i )?(?:walked|took|did|log|add|logged)(?: about)? (${NUM}) steps${DAY}`))) return { op: 'add', list: [{ kind: 'steps', n: number(m[1]), day: day(m[2]) }] };
  if ((m = R(`(?:i (?:now )?weigh|my weight(?: today)? is|log my weight(?: as)?)(?: about)? (${NUM}) ?(?:kgs?|kilos?|kilograms?)${DAY}`))) return { op: 'add', list: [{ kind: 'weight', n: number(m[1]), day: 0 }] };
  if ((m = R(`(?:my mood(?: today)? is|log my mood as|mood)(?: a)? ?(terrible|awful|bad|low|okay|ok|fine|good|great|amazing|[1-5])(?: out of (?:5|five))?`)))
    return { op: 'add', list: [{ kind: 'mood', n: +m[1] || { terrible: 1, awful: 1, bad: 2, low: 2, okay: 3, ok: 3, fine: 3, good: 4, great: 5, amazing: 5 }[m[1]], day: 0 }] };
  if ((m = R(`i (worked out|exercised|ran|walked|cycled|swam|did yoga|went to the gym|played \\w+)(?: for)? (${NUM}) ?(minutes?|mins?|hours?|hrs?)${DAY}`))) return { op: 'add', list: [{ kind: 'workout', n: Math.round(hoursToMin(number(m[2]), m[3])), what: m[1].replace(/^did |^went to the /, ''), day: day(m[4]) }] };
  if ((m = R(`i (?:studied|revised)(?: (.{2,30}?))?(?: for)? (${NUM}) ?(minutes?|mins?|hours?|hrs?)${DAY}`))) return { op: 'add', list: [{ kind: 'study', n: Math.round(hoursToMin(number(m[2]), m[3])), what: tidy(m[1]), day: day(m[4]) }] };

  // ---- taking it back
  if (R('(?:undo|delete|remove|forget|take back|scratch) (?:my |the |that )?last (?:spending|expense|entry|log|thing i logged)')) return { op: 'undo' };
  if (recent && R("(?:undo|undo that|undo it|delete that|scratch that|that's wrong|take that back|remove that entry|no undo that)")) return { op: 'undo' };

  // ---- budgets and goals
  if ((m = R(`(?:set |make |change )?(?:my )?(?:(daily|monthly) )?(?:spending )?(?:budget|spending limit)(?: (?:is|to|of|at|as))? ${MONEY}(?: (?:a|per|each|every) (day|month)| (daily|monthly))?`))) return { op: 'goal', kind: 'spend', n: number(m[2]), per: /month/.test(m[1] || m[3] || m[4] || '') ? 'month' : 'day' };
  if ((m = R(`(?:set |make |change )?(?:my )?(?:daily )?(water|step|steps|sleep|workout|exercise|study) (?:goal|target)(?: (?:is|to|of|at|as))? (${NUM}) ?(glasses|steps|hours?|hrs?|minutes?|mins?)?(?: (?:a|per|each|every) day| daily)?`))) {
    const kind = KINDS[m[1]];
    return { op: 'goal', kind, n: /workout|study/.test(kind) ? hoursToMin(number(m[2]), m[3] || '') : number(m[2]), per: 'day' };
  }
  if ((m = R('(?:remove|clear|delete|forget) (?:my |the )?(?:(daily|monthly) )?(?:spending )?budget'))) return { op: 'goal', kind: 'spend', n: 0, per: m[1] === 'monthly' ? 'month' : 'day' };

  // ---- asking
  if ((m = R(`(?:so )?how much (?:money )?(?:have i|did i|i've|i have) (?:spent|spend)(?: on ([a-z ]{3,20}?))? ${PERIOD}(?: on ([a-z ]{3,20}))?`)) && !/\b(you|nova|ai|credits?|speko)\b/.test(t)) return { op: 'total', kind: 'spend', period: period(m[2]), cat: tidy(m[1] || m[3]) || null };
  if ((m = R('how much (?:money )?(?:have i|did i) (?:spent|spend) on (food|groceries|transport|bills|health|learning|fun|shopping|lunch|dinner|coffee|travel|medicine|books)'))) return { op: 'total', kind: 'spend', period: 'month', cat: m[1] };
  if ((m = R(`what(?:'s| is| are|'re| have| did)? (?:my |i )?(?:(?:today|this week|this month|yesterday)'?s? )?(?:spendings?|expenses|spent|spend)(?: ${PERIOD})?`)) && (m[1] || /today|week|month|yesterday/.test(t) || /my/.test(t)) && !/ i spen/.test(t) || (m = R(`what (?:have i|did i) (?:spent|spend)(?: ${PERIOD})?`))) return { op: 'total', kind: 'spend', period: period(t), cat: null };
  if ((m = R(`how much water (?:have i|did i|i've)(?: had| have| drunk| drink| drank)?(?: ${PERIOD})?`))) return { op: 'total', kind: 'water', period: period(m[1]) };
  if ((m = R(`how many steps(?: have i| did i)?(?: done| taken| walked| take| walk| do)?(?: ${PERIOD})?`))) return { op: 'total', kind: 'steps', period: period(m[1]) };
  if ((m = R(`how (?:long|much|many hours) did i sleep(?: ${PERIOD})?`))) return { op: 'total', kind: 'sleep', period: m[1] && /week|month/.test(m[1]) ? period(m[1]) : 'today' };
  if ((m = R(`how (?:long|much) (?:have i|did i) (studied|study|worked out|work out|exercised|exercise)(?: ${PERIOD})?`))) return { op: 'total', kind: /stud/.test(m[1]) ? 'study' : 'workout', period: period(m[2]) };
  if (R(`(?:what's|what is|how much is) (?:left (?:of|in) )?my budget|how much (?:can i|do i have left to) (?:still )?spend(?: today)?|(?:what's|how much is) left in my budget`)) return { op: 'total', kind: 'spend', period: 'today', cat: null };
  if (recent && (m = R(`(?:and |so )?how (?:much|many)(?: is that| was that)?(?: ${PERIOD})?`)) && m[1]) return { op: 'total', kind: null, period: period(m[1]), cat: null };
  if (recent && /^and /i.test(text) && (m = R(PERIOD))) return { op: 'total', kind: null, period: period(m[1]), cat: null };
  return null;
}
