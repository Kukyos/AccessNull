// Files the user picked on nova://me (a bank statement, a health export), read here and nowhere else: text in, entries for book.js out.
import { category } from '../extension/mine.js';

// CSV as banks and phones really write it: quotes, line breaks inside quotes, a BOM, commas, semicolons or tabs
export function csv(text) {
  text = String(text).replace(/^﻿/, '').replace(/^sep=.\r?\n/i, '');
  const head = text.slice(0, 4000), delim = [',', ';', '\t', '|'].map(d => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === delim) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; if (rows.length > 200000) break; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const p2 = n => String(n).padStart(2, '0');
const real = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const t = new Date(y, m - 1, d, 12); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === +d ? `${y}-${p2(m)}-${p2(d)}` : null; };
// the day a cell names. mdy: this file writes the month first (American)
export function date(s, mdy = false) {
  s = String(s ?? '').trim(); let m;
  if (/^\d{13}$/.test(s)) { const d = new Date(+s); return real(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/))) return real(m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/))) return mdy ? real(m[3], +m[1], +m[2]) : real(m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[-/ ]([a-z]{3})[a-z]*[-/ ,]+(\d{4}|\d{2})(?!\d)/i)) && MONTHS.includes(m[2].toLowerCase())) return real(m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  if ((m = s.match(/^([a-z]{3})[a-z]* (\d{1,2}),? (\d{4})/i)) && MONTHS.includes(m[1].toLowerCase())) return real(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  return null;
}
// is the month first? Only if some day in the column can't be a month the usual way round
const american = cells => cells.some(s => { const m = String(s).match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); return m && +m[2] > 12; }) && !cells.some(s => { const m = String(s).match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); return m && +m[1] > 12; });
export const amount = s => { s = String(s ?? '').replace(/₹|rs\.?|inr|,|\s/gi, ''); const neg = /^-|^\(.*\)$/.test(s), n = parseFloat(s.replace(/[()-]/g, '')); return Number.isFinite(n) ? (neg ? -n : n) : null; };
// "UPI-SWIGGY-swiggy@ybl-HDFC0001-4412…" → "swiggy"
export function shortName(s) {
  const junk = /^(upi|neft|imps|pos|ach|ecom|atm|paytm|gpay|phonepe|payment|paid|to|from|by|transfer|txn|ref|no|dr|cr|debit|card|purchase|bank|india|ltd|pvt|limited|private|in|www|com|ok\w*|ybl|hdfc\w*|icici\w*|sbin?\w*|axis?\w*|utib\w*|kkbk\w*)$/i;
  return [...new Set(String(s ?? '').replace(/[^\s\/-]+@[^\s\/-]+/g, ' ').split(/[^\p{L}\p{M}]+/u).filter(w => w.length > 2 && !junk.test(w)).map(w => w.toLowerCase()))].slice(0, 3).join(' ');
}

const KIND_HEAD = [['steps', /\bsteps?\b|step.?count/i], ['water', /\bwater\b|glasses/i], ['sleep', /\bsleep\b|asleep/i], ['weight', /\bweight\b/i], ['mood', /\bmood\b/i], ['workout', /exercise|workout|active.?min/i], ['study', /\bstudy/i]];
// a bank statement (date, words, money out) or any table with a date and a number per day
export function table(text) {
  const rows = csv(text);
  for (let h = 0; h < Math.min(rows.length, 60); h++) {
    const head = rows[h].map(c => c.toLowerCase()), at = re => head.findIndex(c => re.test(c) && c.length < 40);
    const dc = at(/^(txn |tran(saction)? |value |post(ing|ed)? |start )?(date|day)\b|^date|day_time|create_time|start_time/); if (dc < 0) continue;
    const body = rows.slice(h + 1), mdy = american(body.map(r => r[dc] || '')), D = r => date(r[dc], mdy);
    const debit = at(/withdrawal|debit|money out|paid out|\bdr\b.*(amt|amount)?/), type = at(/^(dr ?\/ ?cr|cr ?\/ ?dr|type|txn type|transaction type)$/), amt = at(/^(transaction |txn )?amount\b|^amt/), words = at(/narration|description|particulars|details|remarks|merchant|payee|^name$|^note/);
    if (debit >= 0 && debit !== type || amt >= 0) {
      const col = debit >= 0 && debit !== type ? debit : amt, signed = col === amt && type < 0 && body.some(r => amount(r[col]) < 0);
      const list = body.flatMap(r => {
        const day = D(r), n = amount(r[col]); if (!day || !n) return [];
        if (col === amt && type >= 0 && !/^d|debit|withdraw|sent|paid|expense/i.test(r[type] || '')) return [];
        if (signed && n > 0) return [];
        const what = shortName(r[words]);
        return [{ kind: 'spend', n: Math.abs(n), what, cat: category(what), date: day }];
      });
      if (list.length) return { what: 'statement', list };
    }
    const cols = KIND_HEAD.flatMap(([kind, re]) => { const i = head.findIndex((c, k) => k !== dc && re.test(c) && !/goal|target|unit|id$/.test(c)); return i < 0 ? [] : [[kind, i, head[i]]]; });
    if (cols.length) {
      const by = {};
      for (const r of body) { const day = D(r); if (day) for (const [kind, i, name] of cols) {
        let n = amount(r[i]); if (!(n > 0)) continue;
        if (kind === 'sleep' && (/min/.test(name) || n > 24)) n /= 60;
        if (kind === 'water' && (/ml/.test(name) || n > 40)) n /= 250;
        if (kind === 'weight' && /lb|pound/.test(name)) n *= 0.4536;
        const k = kind + day; by[k] = { kind, date: day, n: (/(mood|weight)/.test(kind) ? 0 : by[k]?.n || 0) + n };
      } }
      const list = Object.values(by).map(e => ({ ...e, n: Math.round(e.n * 100) / 100 }));
      if (list.length) return { what: 'table', list };
    }
  }
  return { what: null, list: [] };
}
