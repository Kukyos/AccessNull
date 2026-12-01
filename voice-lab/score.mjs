// What counts as good: bystanders not sent, the user not missed, the right words.
import { FRAME, RATE } from './store.mjs';
const F = FRAME / RATE;
export const words = t => String(t || '').toLowerCase().normalize('NFKC').replace(/[’]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]/gu, ' ').split(/\s+/).filter(Boolean);
export function wer(want, got) {
  const a = words(want), b = words(got);
  let row = b.map((_, j) => j + 1); row.unshift(0);
  a.forEach((w, i) => { const next = [i + 1]; b.forEach((x, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (w === x ? 0 : 1)))); row = next; });
  return { errors: row.at(-1), words: a.length };
}
export const NAMES = ['nova', 'swiggy', 'flipkart', 'irctc', 'zomato', 'youtube', 'wikipedia', 'amazon', 'bengaluru', 'paytm', 'bookmyshow', 'hotstar', 'praneet', 'armaan'];

// clip: { segments: [{ who, line, start, end }], lines: [{ who, text }], kind, speaker }. user = whose voice is enrolled.
export function scoreClip(clip, result, user, pieces = []) {
  const n = Math.ceil(clip.secs / F), sent = new Set(result.sent.map(s => s.frame));
  const on = who => Array.from({ length: n }, (_, i) => clip.segments.some(s => who(s.who) && Math.min(s.end, (i + 1) * F) - Math.max(s.start, i * F) >= F / 2));
  const me = on(w => w === user), them = on(w => w !== user);
  const out = { leak: 0, them: 0, overlap: 0, overlapSent: 0, noise: 0, noiseRoom: 0, phrases: [], leakCommands: 0, theirPhrases: 0, cpu: result.cpu / Math.max(clip.secs, 0.1) };
  for (let i = 0; i < n; i++) {
    const s = sent.has(i);
    if (me[i] && them[i]) { out.overlap += F; if (s) out.overlapSent += F; }
    else if (them[i]) { out.them += F; if (s) out.leak += F; }
    else if (!me[i]) { out.noiseRoom += F; if (s) out.noise += F; }
  }
  const lines = [...new Set(clip.segments.map(s => `${s.who} ${s.line}`))];
  for (const key of lines) {
    const segs = clip.segments.filter(s => `${s.who} ${s.line}` === key), who = segs[0].who, idx = [];
    for (let i = 0; i < n; i++) if (segs.some(s => Math.min(s.end, (i + 1) * F) - Math.max(s.start, i * F) >= F / 2)) idx.push(i);
    if (!idx.length) continue;
    const got = idx.filter(i => sent.has(i)), cover = got.length / idx.length, parts = new Set(result.sent.filter(s => idx.includes(s.frame)).map(s => s.n));
    const endT = Math.max(...segs.map(s => s.end)), commit = result.commits[Math.max(...parts, -1)];
    if (who === user) out.phrases.push({ text: clip.lines[segs[0].line]?.text || '', kind: clip.kind, cover, state: cover < 0.2 ? 'dropped' : cover < 0.8 ? 'clipped' : parts.size > 1 ? 'split' : !commit ? 'no end' : 'ok', delay: commit ? commit.t - endT : null });
  }
  // a bystander's line that reached a commit of its own (or most of one) is something Nova would have acted on
  for (const key of lines) {
    const segs = clip.segments.filter(s => `${s.who} ${s.line}` === key);
    if (segs[0].who === user) continue;
    out.theirPhrases++;
    const acted = [...new Set(result.sent.map(s => s.n))].some(c => c < result.commits.length && result.sent.filter(s => s.n === c && segs.some(g => s.frame * F >= g.start - F && s.frame * F < g.end)).length >= 5
      && result.sent.filter(s => s.n === c && me[s.frame]).length < 3);
    if (acted) out.leakCommands++;
  }
  if (pieces.length) {
    // with two people in the clip the words are compared with the user's lines only: a bystander's words count as errors
    const want = clip.lines.filter(l => l.who === user).map(l => l.text).join(' '), got = pieces.map(p => p.text || '').join(' ');
    if (want) out.words = { ...wer(want, got), want, got, exact: words(want).join(' ') === words(got).join(' ') ? 1 : 0, names: words(want).filter(w => NAMES.includes(w)).length, namesRight: words(want).filter(w => NAMES.includes(w) && words(got).includes(w)).length };
  }
  return out;
}
export function total(list) {
  const sum = k => list.reduce((n, x) => n + (x[k] || 0), 0), ph = list.flatMap(x => x.phrases), miss = p => ({ n: p.length, dropped: p.filter(x => x.state === 'dropped').length, clipped: p.filter(x => x.state === 'clipped').length, split: p.filter(x => x.state === 'split').length, noEnd: p.filter(x => x.state === 'no end').length });
  const w = list.filter(x => x.words).map(x => x.words), delays = ph.map(p => p.delay).filter(d => d != null).sort((a, b) => a - b), byKind = {};
  for (const k of new Set(ph.map(p => p.kind))) byKind[k] = miss(ph.filter(p => p.kind === k));
  return { clips: list.length, leak: sum('leak'), them: sum('them'), leakCommands: sum('leakCommands'), theirPhrases: sum('theirPhrases'), overlap: sum('overlap'), overlapSent: sum('overlapSent'), noise: sum('noise'), noiseRoom: sum('noiseRoom'),
    all: miss(ph), byKind, delay: delays.length ? delays[delays.length >> 1] : null, cpu: list.length ? sum('cpu') / list.length : 0,
    wer: w.length ? { errors: w.reduce((n, x) => n + x.errors, 0), words: w.reduce((n, x) => n + x.words, 0), exact: w.reduce((n, x) => n + x.exact, 0), clips: w.length, names: w.reduce((n, x) => n + x.names, 0), namesRight: w.reduce((n, x) => n + x.namesRight, 0) } : null };
}
