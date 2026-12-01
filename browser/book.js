// The user's own book: what they spent, drank, walked and slept, with their budgets and goals. Private by construction:
// - its own encrypted file (me.bin, sealed with the computer's login like the saved logins), never in Nova's settings, which pages and the brain can read
// - nothing here goes to the AI. Answers are worked out here and said in the computer's own voice (extension/mine.js understands the words)
// - a computer that can't encrypt keeps nothing, and says so. An unreadable file is set aside, not overwritten (safefile.js)
// make() takes the file and how to seal it, so it runs in tests without Electron.
import { readSealed, writeSealed } from './safefile.js';

export const KINDS = { // agg: how a day's entries become one number. max: more than this is a slip of the tongue
  spend: { agg: 'sum', max: 1e7, label: 'Spent today', unit: n => `${fmt(n)} ${n === 1 ? 'rupee' : 'rupees'}`, short: n => `₹${fmt(n)}` },
  water: { agg: 'sum', max: 40, label: 'Water', unit: n => `${fmt(n)} ${n === 1 ? 'glass' : 'glasses'} of water`, short: n => fmt(n) },
  steps: { agg: 'sum', max: 2e5, label: 'Steps', unit: n => `${fmt(n)} ${n === 1 ? 'step' : 'steps'}`, short: n => fmt(n) },
  sleep: { agg: 'sum', max: 24, label: 'Slept', unit: n => hours(n * 60) + ' of sleep', short: n => `${fmt(n)} h` },
  mood: { agg: 'avg', max: 5, label: 'Mood', unit: n => `mood ${fmt(n)} out of 5`, short: n => `${fmt(n)}/5` },
  weight: { agg: 'last', max: 500, label: 'Weight', unit: n => `${fmt(n)} kilos`, short: n => `${fmt(n)} kg` },
  workout: { agg: 'sum', max: 1440, label: 'Exercise', unit: n => `${hours(n)} of exercise`, short: n => `${fmt(n)} min` },
  study: { agg: 'sum', max: 1440, label: 'Study', unit: n => `${hours(n)} of study`, short: n => `${fmt(n)} min` },
};
const fmt = n => (Math.round(n * 100) / 100).toLocaleString('en-IN');
const hours = min => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return [h && `${h} ${h === 1 ? 'hour' : 'hours'}`, (m || !h) && `${m} ${m === 1 ? 'minute' : 'minutes'}`].filter(Boolean).join(' '); };
const p2 = n => String(n).padStart(2, '0');
export const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const shift = (day, n) => { const [y, m, d] = day.split('-').map(Number); return dayOf(new Date(y, m - 1, d + n, 12)); };
const MAX = 60000;
const clean = s => String(s ?? '').replace(/[\x00-\x1f<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const EMPTY = () => ({ v: 1, next: 1, entries: [], goals: {}, strip: [], lastBatch: 0, cards: [], sent: [] });

export function make({ file, seal, open, canSeal = () => true, now = () => Date.now(), changed = () => {} }) {
  let data = null, unreadable = false;
  function load() {
    if (data) return data;
    const r = readSealed(file(), open);
    unreadable = r.unreadable;
    const d = r.data && typeof r.data === 'object' && Array.isArray(r.data.entries) ? r.data : EMPTY();
    data = { ...EMPTY(), ...d };
    return data;
  }
  // the change is kept only if it reached the disk: what she says was saved really was
  function commit(next) {
    if (!canSeal()) throw new Error("This computer can't encrypt files, so I won't keep that. Check that its keyring is installed and unlocked.");
    writeSealed(file(), seal(JSON.stringify(next)), { unreadable });
    unreadable = false; data = next; changed();
  }
  const today = () => dayOf(now());
  const on = (kind, day) => load().entries.filter(e => e.kind === kind && e.day === day);
  function agg(kind, list) {
    if (!list.length) return null;
    if (KINDS[kind].agg === 'last') return [...list].sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id).at(-1).n;
    const s = list.reduce((a, e) => a + e.n, 0);
    return KINDS[kind].agg === 'avg' ? s / list.length : s;
  }
  // the same steps or night can come from a phone, a watch and the user: one source a day, the highest, never the sum of them
  const perSource = list => { const by = {}; for (const e of list) (by[e.src || 'me'] ||= []).push(e); return Object.values(by).map(l => l.reduce((a, e) => a + e.n, 0)); };
  const value = (kind, day) => { const l = on(kind, day); return !l.length ? null : /^(steps|sleep)$/.test(kind) ? Math.max(...perSource(l)) : agg(kind, l); };
  const days = period => { const t = today(); return period === 'yesterday' ? [shift(t, -1)] : period === 'week' ? Array.from({ length: 7 }, (_, i) => shift(t, -i)) : period === 'month' ? Array.from({ length: +t.slice(8) }, (_, i) => shift(t, -i)) : [t]; };
  const catHit = (e, cat) => !cat || e.cat === cat || e.what === cat || String(e.what || '').split(' ').includes(cat) || (cat === 'travel' && e.cat === 'transport') || (cat.length > 3 && String(e.what || '').includes(cat.replace(/s$/, '')));
  function total(kind, period, cat) {
    const ds = days(period);
    if (kind === 'spend') return load().entries.filter(e => e.kind === 'spend' && ds.includes(e.day) && catHit(e, cat)).reduce((a, e) => a + e.n, 0);
    const vs = ds.map(d => value(kind, d)).filter(v => v != null);
    if (!vs.length) return null;
    const s = vs.reduce((a, b) => a + b, 0);
    return KINDS[kind].agg === 'sum' && !/^sleep$/.test(kind) ? s : s / vs.length; // sleep, mood and weight over several days are an average
  }
  const monthSpent = () => load().entries.filter(e => e.kind === 'spend' && e.day.slice(0, 7) === today().slice(0, 7) && e.day <= today()).reduce((a, e) => a + e.n, 0);
  const goal = kind => +load().goals[kind] || 0;

  // ---------- putting in, taking back ----------
  function valid(x, t = today()) {
    const K = Object.hasOwn(KINDS, x?.kind) ? KINDS[x.kind] : null, n = Math.round(Number(x?.n) * 100) / 100;
    if (!K) return { error: `I don't keep track of ${clean(x?.kind)}.` };
    if (!(n > 0) || n > K.max || (x.kind === 'mood' && n < 1)) return { error: `${fmt(n || 0)} doesn't look right for ${K.label.toLowerCase()}, so I didn't log it.` };
    if (x.date != null && !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) return { error: 'That day is not one I can log.' };
    const day = x.date ? x.date : shift(t, Math.max(-31, Math.min(0, Math.round(+x.day || 0))));
    if (dayOf(new Date(...day.split('-').map((v, i) => +v - (i === 1 ? 1 : 0)), 12)) !== day || day > t || day < '2000-01-01') return { error: 'That day is not one I can log.' };
    return { e: { kind: x.kind, n, what: clean(x.what), cat: clean(x.cat).toLowerCase(), day, src: clean(x.src) || 'me' } };
  }
  function add(list) {
    const d = load(), got = [].concat(list || []).slice(0, 20).map(x => valid(x));
    const bad = got.find(g => g.error);
    if (bad || !got.length) return { ok: false, text: bad?.error || 'There was nothing to log.' };
    if (d.entries.length + got.length > MAX) return { ok: false, text: 'Your page is full. Take your data out and erase the old part first.' };
    const before = Object.fromEntries(got.map(g => [g.e.kind, value(g.e.kind, today()) || 0]));
    let id = d.next; const batch = now();
    commit({ ...d, entries: [...d.entries, ...got.map(g => ({ id: id++, batch, t: now(), ...g.e }))], next: id, lastBatch: batch });
    const es = got.map(g => g.e), one = es[0], kind = one.kind, isToday = one.day === today();
    const bits = es.map(e => KINDS[e.kind].unit(e.n) + (e.what && e.kind === 'spend' ? ` on ${e.what}` : '')).join(', and ');
    return { ok: true, text: `Logged ${bits}${isToday ? '' : one.day === shift(today(), -1) ? ', for yesterday' : `, for ${one.day}`}.${isToday ? ' ' + standing(kind, es.length === 1 && before[kind] === 0) : ''}`.trim(), mood: isToday ? mood(kind, before[kind]) : null };
  }
  // the second half of "Logged 250 rupees on lunch. 410 rupees today, 90 left."
  function standing(kind, first) {
    const v = value(kind, today()) || 0, g = goal(kind), K = KINDS[kind];
    if (kind === 'spend') {
      const month = goal('spendMonth'), day = g ? (v <= g ? `${fmt(g - v)} left today.` : `${fmt(v - g)} over your budget for today.`) : '';
      const left = !g && month ? (monthSpent() <= month ? `${fmt(month - monthSpent())} left this month.` : `${fmt(monthSpent() - month)} over your budget this month.`) : '';
      return `${first ? '' : `${K.unit(v)} today. `}${day}${left}`.trim();
    }
    if (g && K.agg === 'sum') return v >= g ? "That's your goal for today." : `${first ? '' : `${K.unit(v)} today. `}${K.unit(Math.round((g - v) * 100) / 100)} to go.`;
    return first || K.agg !== 'sum' ? '' : `${K.unit(v)} today.`;
  }
  // how her character takes it: cheers when a goal is reached, worries at 80% of the budget
  function mood(kind, before) {
    const g = goal(kind), v = value(kind, today()) || 0;
    if (!g) return null;
    if (kind === 'spend') return v >= g * .8 && before < g * .8 || v > g && before <= g ? 'worried' : null;
    return KINDS[kind].agg === 'sum' && v >= g && before < g ? 'cheer' : null;
  }
  function undo() {
    const d = load(), gone = d.entries.filter(e => e.batch === d.lastBatch && d.lastBatch);
    if (!gone.length) return { ok: false, text: 'There is nothing to undo.' };
    const rest = d.entries.filter(e => e.batch !== d.lastBatch);
    commit({ ...d, entries: rest, lastBatch: 0 });
    return { ok: true, text: `Removed ${gone.slice(0, 3).map(e => KINDS[e.kind].unit(e.n) + (e.what && e.kind === 'spend' ? ` on ${e.what}` : '')).join(', and ')}${gone.length > 3 ? ` and ${gone.length - 3} more` : ''}.` };
  }
  function remove(id) {
    const d = load(), e = d.entries.find(x => x.id === +id);
    if (!e) return { ok: false, text: 'That entry is already gone.' };
    commit({ ...d, entries: d.entries.filter(x => x !== e) });
    return { ok: true, text: 'Removed.' };
  }
  // many at once, from a file: what is already there (same source, day, amount and words) isn't added again
  function bulk(list, src) {
    const d = load(), t = today(), count = {};
    const key = e => [e.kind, e.day, e.n, e.what, e.src].join('|');
    for (const e of d.entries) count[key(e)] = (count[key(e)] || 0) + 1;
    const fresh = [], seen = {}; let skipped = 0, same = 0, id = d.next, batch = now();
    for (const x of list || []) {
      const g = valid({ ...x, src }, t);
      if (g.error) { skipped++; continue; }
      const k = key(g.e); seen[k] = (seen[k] || 0) + 1;
      if (seen[k] <= (count[k] || 0)) { same++; continue; }
      if (d.entries.length + fresh.length >= MAX) { skipped++; continue; }
      fresh.push({ id: id++, batch, t: now(), ...g.e });
    }
    if (fresh.length) commit({ ...d, entries: [...d.entries, ...fresh], next: id, lastBatch: batch });
    return { ok: true, added: fresh.length, same, skipped };
  }
  function setGoal(kind, n, per = 'day') {
    if (!Object.hasOwn(KINDS, kind)) return { ok: false, text: "I can't set a goal for that." };
    const K = KINDS[kind], key = kind === 'spend' && per === 'month' ? 'spendMonth' : kind, d = load();
    n = Math.round(Number(n) * 100) / 100;
    if (!(n >= 0) || n > K.max) return { ok: false, text: "That number doesn't look right." };
    const goals = { ...d.goals }; if (n) goals[key] = n; else delete goals[key];
    commit({ ...d, goals });
    const name = kind === 'spend' ? 'budget' : `${K.label.toLowerCase()} goal`;
    return { ok: true, text: n ? `Okay, your ${name} is ${K.unit(n)} a ${key === 'spendMonth' ? 'month' : 'day'}.` : `Okay, no ${name}${key === 'spendMonth' ? ' for the month' : ''}.` };
  }
  function ask(kind, period, cat) {
    const K = KINDS[kind], v = total(kind, period, cat), when = { today: 'today', yesterday: 'yesterday', week: 'in the last 7 days', month: 'this month' }[period];
    if (kind === 'spend') return { ok: true, text: !v ? `Nothing logged${cat ? ` for ${cat}` : ''} ${when}.` : `${K.unit(v)}${cat ? ` on ${cat}` : ''} ${when}.${period === 'today' && !cat ? ' ' + standing('spend', true) : ''}`.trim() };
    if (v == null) return { ok: true, text: `Nothing logged ${kind === 'sleep' && period === 'today' ? 'for last night' : when}.` };
    const avg = period === 'week' || period === 'month' ? (K.agg === 'sum' && kind !== 'sleep' ? '' : ' a day on average') : '';
    return { ok: true, text: `${K.unit(Math.round(v * 100) / 100)}${avg} ${kind === 'sleep' && period === 'today' ? 'last night' : when}.${period === 'today' && goal(kind) ? ' ' + standing(kind, true) : ''}`.trim() };
  }

  // ---------- the tab strip ----------
  function strip(kind, show) {
    const d = load();
    if (kind == null) { commit({ ...d, strip: [] }); return { ok: true, text: 'Okay, off the tab bar.' }; }
    if (!Object.hasOwn(KINDS, kind) && kind !== 'cards') return { ok: false, text: "I can't put that on the tab bar." };
    commit({ ...d, strip: show ? [...d.strip.filter(k => k !== kind), kind].slice(-3) : d.strip.filter(k => k !== kind) });
    const c = chips().find(c => c.kind === kind);
    return { ok: true, text: show ? `It's on your tab bar. ${c?.name || ''}.` : 'Okay, off the tab bar.' };
  }
  // what the strip shows. Worked out here each time, so it is always the truth, whatever the AI says
  function chips() {
    return load().strip.filter(k => k === 'cards' || Object.hasOwn(KINDS, k)).map(kind => {
      if (kind === 'cards') { const n = load().cards.filter(c => c.due <= today()).length; return { kind, label: 'To review', value: String(n), of: '', pct: 0, tone: n ? 'ok' : 'done', name: `${n} ${n === 1 ? 'card' : 'cards'} to review` }; }
      const K = KINDS[kind], v = value(kind, today()), g = goal(kind), month = kind === 'spend' && !g ? goal('spendMonth') : 0;
      const of = g || month, have = month ? monthSpent() : v || 0, pct = of ? Math.min(1, have / of) : 0;
      const tone = kind === 'spend' ? (of && have > of ? 'over' : of && pct >= .8 ? 'warn' : 'ok') : of && K.agg === 'sum' && have >= of ? 'done' : 'ok';
      const shown = kind === 'spend' ? v || 0 : v;
      return { kind, label: K.label, value: shown == null ? '–' : K.short(shown), of: g ? K.short(g) : '', pct: of ? Math.round(pct * 100) : 0, tone,
        name: `${K.label}: ${shown == null ? 'nothing yet' : K.unit(shown)}${g ? ` of ${fmt(g)}` : ''}${tone === 'over' ? ', over budget' : tone === 'done' ? ', goal reached' : ''}` };
    });
  }

  // ---------- what the user learned (teacher skill): questions they were asked, brought back after 1, 3, 7, 16 and 35 days ----------
  const GAPS = [1, 3, 7, 16, 35], str = (x, n) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const card = (c, ok) => ({ ...c, box: ok ? Math.min((c.box ?? -1) + 1, GAPS.length - 1) : 0, due: shift(today(), ok ? GAPS[Math.min((c.box ?? -1) + 1, GAPS.length - 1)] : 1), asked: (c.asked || 0) + 1, right: (c.right || 0) + (ok ? 1 : 0), last: today(), days: [...new Set([...(c.days || []), ...(ok ? [today()] : [])])].slice(-8) });
  function record({ topic, url, title, results }) {
    const d = load(), cards = [...d.cards], name = str(topic || title, 60) || 'Something you read';
    for (const x of [].concat(results || [])) {
      const i = cards.findIndex(c => c.q === x.q && c.topic === name);
      const c = card(i >= 0 ? cards[i] : { id: now() + cards.length, topic: name, q: str(x.q, 240), choices: x.choices.map(c => str(c, 80)), answer: x.answer, why: str(x.why, 240), quote: str(x.quote, 240), url: /^https?:/.test(url || '') ? str(url, 500) : '' }, !!x.ok);
      if (i >= 0) cards[i] = c; else cards.push(c);
    }
    if (results?.length) commit({ ...d, cards: cards.slice(-2000) });
  }
  const due = () => load().cards.filter(c => c.due <= today()).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 10);
  function graded(list) { const d = load(); if (list?.length) commit({ ...d, cards: d.cards.map(c => { const x = list.find(y => y.id === c.id); return x ? card(c, !!x.ok) : c; }) }); }
  // a skill counts as shown only by answers that were right, and as solid once they were right on different days
  function passport() {
    const by = {};
    for (const c of load().cards) { const t = (by[c.topic] ||= { topic: c.topic, questions: 0, asked: 0, right: 0, solid: 0, last: '' }); t.questions++; t.asked += c.asked; t.right += c.right; t.solid += (c.days || []).length >= 2 ? 1 : 0; if (c.last > t.last) t.last = c.last; }
    return Object.values(by).map(t => ({ ...t, score: Math.round(t.right / t.asked * 100), level: t.questions >= 3 && t.right / t.asked >= .8 ? (t.solid >= t.questions / 2 ? 'solid' : 'shown') : 'learning' })).sort((a, b) => b.last.localeCompare(a.last));
  }
  const learnView = () => ({ today: today(), topics: passport(), due: load().cards.filter(c => c.due <= today()).length, next: load().cards.map(c => c.due).filter(x => x > today()).sort()[0] || null, count: load().cards.length, strip: load().strip.includes('cards') });
  function forgetTopic(topic) { const d = load(); commit({ ...d, cards: d.cards.filter(c => c.topic !== topic) }); return { ok: true, text: `Removed ${topic}.` }; }

  // ---------- what the numbers say, worked out here: this week against the one before, streaks, and what goes together ----------
  const span = (n, from = 0) => Array.from({ length: n }, (_, i) => shift(today(), -(from + i)));
  const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
  // a day with nothing logged is unknown, not zero, except for spending once the user has been writing it down
  const series = (kind, ds) => ds.map(d => [d, value(kind, d)]).filter(([, v]) => v != null);
  function streak(kind) { const g = goal(kind), met = d => { const v = value(kind, d); return g && KINDS[kind].agg === 'sum' && v != null && (kind === 'spend' ? v <= g : v >= g); }; let n = 0; for (let d = met(today()) ? today() : shift(today(), -1); met(d) && n < 400; d = shift(d, -1)) n++; return n; }
  function corr(a, b) { // Pearson, over the days both are known
    const m = new Map(b), p = a.filter(([d]) => m.has(d)).map(([d, v]) => [v, m.get(d)]); if (p.length < 10) return null;
    const x = mean(p.map(q => q[0])), y = mean(p.map(q => q[1])); let xy = 0, xx = 0, yy = 0; for (const [u, v] of p) { xy += (u - x) * (v - y); xx += (u - x) ** 2; yy += (v - y) ** 2; }
    return xx && yy ? { r: xy / Math.sqrt(xx * yy), n: p.length } : null;
  }
  const LOW = { spend: 'spending', water: 'water', steps: 'steps', sleep: 'sleep', mood: 'mood', weight: 'weight', workout: 'exercise', study: 'study' };
  function insights() {
    const out = [];
    for (const kind of Object.keys(KINDS)) {
      const a = series(kind, span(7, 1)).map(x => x[1]), b = series(kind, span(7, 8)).map(x => x[1]);
      if (a.length >= 3 && b.length >= 3) {
        const x = mean(a), y = mean(b), pct = Math.round((x - y) / y * 100);
        if (Math.abs(pct) >= 10) out.push({ kind, text: `Your ${LOW[kind]} is ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on the week before: ${KINDS[kind].unit(Math.round(x * 10) / 10)} a day, from ${fmt(Math.round(y * 10) / 10)}${kind === 'sleep' ? ' hours' : ''}.` });
      }
      const s = streak(kind); if (s >= 3) out.push({ kind, text: `${s} days in a row ${kind === 'spend' ? 'within your budget' : `reaching your ${LOW[kind]} goal`}.` });
    }
    const ds = span(60), S = Object.fromEntries(Object.keys(KINDS).map(k => [k, series(k, ds)]));
    for (const [a, b] of [['sleep', 'mood'], ['steps', 'mood'], ['workout', 'mood'], ['sleep', 'study'], ['sleep', 'spend'], ['mood', 'spend'], ['steps', 'sleep'], ['workout', 'sleep']]) {
      const c = corr(S[a], S[b]); if (!c || Math.abs(c.r) < .5) continue;
      const more = k => (k === 'mood' ? 'better mood' : `more ${LOW[k]}`), less = k => (k === 'mood' ? 'lower mood' : `less ${LOW[k]}`);
      out.push({ kind: a, text: `${more(a).replace(/^./, x => x.toUpperCase())} and ${c.r > 0 ? more(b) : less(b)} often come together (${c.n} days). That doesn't mean one causes the other.` });
    }
    return out.slice(0, 8);
  }
  // the only thing the AI may ever be given, and only after a yes: totals and averages. No entries, no words, no dates of anything
  function summary() {
    const kinds = {};
    for (const kind of Object.keys(KINDS)) {
      const w = series(kind, span(7, 1)).map(x => x[1]), m = series(kind, span(30, 1)).map(x => x[1]), r = v => Math.round(v * 10) / 10;
      if (m.length || value(kind, today()) != null) kinds[kind] = { today: value(kind, today()), last_7_days_average: w.length ? r(mean(w)) : null, days_known_of_7: w.length, last_30_days_average: m.length ? r(mean(m)) : null, days_known_of_30: m.length, goal: goal(kind) || null, streak: streak(kind) };
    }
    const from = span(30), cats = {}; for (const e of load().entries) if (e.kind === 'spend' && from.includes(e.day)) { const c = /^(food|groceries|transport|bills|health|learning|fun|shopping)$/.test(e.cat) ? e.cat : 'other'; cats[c] = Math.round((cats[c] || 0) + e.n); }
    const d = load(); commit({ ...d, sent: [...d.sent, { t: now(), what: `Totals and averages: ${Object.keys(kinds).map(k => LOW[k]).join(', ') || 'nothing yet'}` }].slice(-100) });
    return { units: 'spend in rupees, sleep in hours, workout and study in minutes, water in glasses', kinds, spending_by_kind_last_30_days: cats, noticed: insights().map(i => i.text) };
  }
  function passportFor() { const d = load(); commit({ ...d, sent: [...d.sent, { t: now(), what: 'Skill passport: topics and scores' }].slice(-100) }); return passport().map(t => ({ topic: t.topic, level: t.level, score: t.score, questions: t.questions })); }
  // said by the computer, seen by nobody else
  const sayInsights = () => ({ ok: true, text: insights().slice(0, 4).map(i => i.text).join(' ') || 'Nothing stands out yet. A week or two of entries is enough to start.' });
  function briefing() {
    const bits = [], y = shift(today(), -1), spent = value('spend', y), s = value('sleep', today()), n = load().cards.filter(c => c.due <= today()).length, g = goal('spend');
    if (s != null) bits.push(`You slept ${hours(s * 60)}.`);
    if (spent != null) bits.push(`Yesterday you spent ${KINDS.spend.unit(spent)}${g ? (spent > g ? `, ${fmt(spent - g)} over your budget` : ', within your budget') : ''}.`);
    if (g) bits.push(`Today's budget is ${KINDS.spend.unit(g)}.`);
    if (value('steps', y) != null) bits.push(`${KINDS.steps.unit(value('steps', y))} yesterday.`);
    if (n) bits.push(`${n} ${n === 1 ? 'card is' : 'cards are'} ready to review.`);
    return { ok: true, text: `Good ${new Date(now()).getHours() < 12 ? 'morning' : new Date(now()).getHours() < 17 ? 'afternoon' : 'evening'}. ${bits.join(' ') || "Nothing on your page yet."}` };
  }
  const charts = () => Object.keys(KINDS).map(kind => ({ kind, goal: goal(kind), days: span(14).reverse().map(d => [d, value(kind, d)]) })).filter(c => c.days.some(([, v]) => v != null));

  // ---------- for nova://me (its own page only: main.js checks who asks) ----------
  function view() {
    const d = load(), t = today();
    return { today: t, charts: charts(), insights: insights(), sent: [...d.sent].reverse().slice(0, 30), entries: d.entries.slice(-400).reverse(), count: d.entries.length, goals: d.goals, strip: d.strip, unreadable,
      now: Object.keys(KINDS).map(k => ({ kind: k, label: KINDS[k].label, value: value(k, t), text: value(k, t) == null ? '–' : KINDS[k].short(value(k, t)), goal: goal(k) })),
      month: monthSpent(), cats: Object.entries(d.entries.filter(e => e.kind === 'spend' && e.day.slice(0, 7) === t.slice(0, 7)).reduce((o, e) => ((o[e.cat || 'other'] = (o[e.cat || 'other'] || 0) + e.n), o), {})).sort((a, b) => b[1] - a[1]) };
  }
  return { add, undo, remove, bulk, goal: setGoal, ask, strip, chips, view, record, due, graded, passport, learnView, forgetTopic, insights, summary, passportFor, sayInsights, briefing, value, total, days, today,
    has: () => load().entries.length > 0, raw: load, commit,
    export: () => JSON.stringify({ app: 'Novella', exported: new Date(now()).toISOString(), ...load() }, null, 2),
    erase() { commit(EMPTY()); return { ok: true, text: 'Everything on your page is erased.' }; } };
}
