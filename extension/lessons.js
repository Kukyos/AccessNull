// Being shown around a page (tour) and being tested on it (quiz). The AI plans once; from there it is code: only scrolling, pointing and
// talking can happen in a tour, and the marks in a quiz are worked out here, so a score is something the user really did.
const norm = s => String(s ?? '').toLowerCase().normalize('NFC').replace(/[‘’]/g, "'").replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const ORD = ['first', 'second', 'third', 'fourth'], LETTER = ['a', 'b', 'c', 'd'];
// which choice an answer means: a letter, "the second one", or the words of one of them. null: can't tell
export function pick(reply, choices) {
  const t = norm(reply).replace(/^(it s|it is|i think|i guess|i say|maybe|um|uh|the answer is|is it|option|choice|answer|letter|number|my answer is)( it s| it is| the)? /, '').replace(/^(option|choice|letter|number|the) /, '').replace(/ (please|i think|i guess)$/, '').replace(/ (one|option)$/, '');
  if (!t) return null;
  const heard = { ay: 'a', eh: 'a', hey: 'a', be: 'b', bee: 'b', see: 'c', sea: 'c', dee: 'd', de: 'd' }[t] || t;
  const l = LETTER.indexOf(heard); if (l >= 0) return l < choices.length ? l : null;
  const n = ORD.findIndex(o => t === o); if (n >= 0) return n < choices.length ? n : null;
  const C = choices.map(norm), exact = C.indexOf(t); if (exact >= 0) return exact;
  const num = /^[1-4]$/.test(t) && !C.some(c => c.split(' ').includes(t)) ? +t - 1 : -1; if (num >= 0) return num < choices.length ? num : null;
  const lead = t.match(/^([a-d]) (.+)$/); if (lead) { const k = LETTER.indexOf(lead[1]); if (k < C.length && (C[k].includes(lead[2]) || lead[2].includes(C[k]))) return k; }
  const hits = C.map((c, i) => [c, i]).filter(([c]) => c && (` ${t} `.includes(` ${c} `) || (t.length > 2 && ` ${c} `.includes(` ${t} `))));
  return hits.length === 1 ? hits[0][1] : null;
}
export const isSkip = r => /^(skip|pass|next|i don'?t know|don'?t know|no idea|not sure|i'?m not sure|dunno)\b/i.test(String(r).trim());
const quits = r => /^(stop|quit|exit|enough|end( the)?( quiz| lesson)?|no more|cancel)\b/i.test(String(r).trim());
// a question may only be asked if the sentence it rests on is really on the page
export const grounded = (quote, text) => { const q = norm(quote); return q.split(' ').length >= 3 && ` ${norm(text)} `.includes(` ${q} `); };
const str = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function cleanQuiz(a, text) {
  return [].concat(a.questions || []).slice(0, 6).flatMap(x => {
    const choices = [...new Set([].concat(x?.choices || []).map(c => str(c, 80)).filter(Boolean))].slice(0, 4), q = str(x?.q, 240);
    const ans = Number.isInteger(x?.answer) ? x.answer : choices.findIndex(c => norm(c) === norm(x?.answer));
    return q && choices.length >= 2 && ans >= 0 && ans < choices.length && (text == null || grounded(x.quote, text)) ? [{ q, choices, answer: ans, why: str(x.why, 240), quote: str(x.quote, 240) }] : [];
  });
}
// io: the task's own io. point(text): chibi Nova goes there. said: what the user says meanwhile (agent.js history.said)
export async function tour(a, { io, point, said, text }) {
  const stops = [].concat(a.stops || []).slice(0, 8).map(s => ({ text: str(s?.text, 200), say: str(s?.say, 320) })).filter(s => s.text && s.say);
  if (!stops.length) return 'FAILED: tour needs stops: [{"text": "exact words from the page", "say": "what you tell the user there"}]';
  let shown = 0;
  for (let k = 0; k < stops.length;) {
    if (io.aborted()) return 'stopped';
    const s = stops[k], there = grounded(s.text, text) || norm(s.text).split(' ').length < 3 && ` ${norm(text)} `.includes(` ${norm(s.text)} `);
    if (!there || !(await point(s.text).catch(() => null))?.ok) { k++; continue; } // the words aren't there: nothing is made up about them
    const at = said.length;
    await io.say(s.say, { wait: true });
    shown++;
    if (io.aborted()) return 'stopped';
    const words = said.splice(at).join(' ').trim();
    if (!words || /^(next|okay|ok|go on|continue|keep going|carry on|got it|yes|yeah)\b/i.test(words)) k++;
    else if (/^(back|go back|previous|the last one)\b/i.test(words)) k = Math.max(0, k - 1);
    else if (/^(again|repeat|say that again|what)\W*$|^(repeat|say) (that|it)/i.test(words)) ;
    else return `the user spoke after stop ${k + 1} of ${stops.length}: "${words}". Answer that, then go on with a tour of the stops that are left, unless they want something else`;
  }
  return shown ? `showed ${shown} of ${stops.length} stops` : 'FAILED: none of those words are on this page. Copy exact words from the page text';
}
// asks, marks and explains. Returns what happened, question by question. review: cards from before, whose page isn't open
export async function ask(list, { io, point, move, review = false }) {
  const out = [];
  for (let k = 0; k < list.length; k++) {
    const x = list[k], line = `${review && x.topic ? `${x.topic}. ` : `Question ${k + 1} of ${list.length}. `}${x.q} ${x.choices.map((c, i) => `${LETTER[i].toUpperCase()}: ${c}.`).join(' ')}`;
    let got = null, tries = 0;
    for (;;) {
      const reply = String(await io.ask(tries ? `Say ${x.choices.map((_, i) => LETTER[i].toUpperCase()).join(', ').replace(/, (\w)$/, ' or $1')}, or skip.` : line, x.choices));
      if (io.aborted() || quits(reply)) return out;
      if (isSkip(reply)) break;
      got = pick(reply, x.choices);
      if (got != null || ++tries > 2) break;
    }
    const ok = got === x.answer, right = `${LETTER[x.answer].toUpperCase()}, ${x.choices[x.answer]}`;
    move?.(ok ? 'cheer' : 'worried');
    if (!ok && x.quote && point) await point(x.quote).catch(() => {});
    await io.say(`${ok ? ['Yes!', "That's right.", 'Exactly.'][k % 3] : got == null ? `It's ${right}.` : `Not quite. It's ${right}.`} ${x.why}`.trim(), { wait: true });
    out.push({ ...x, ok });
    if (io.aborted()) break;
  }
  return out;
}
