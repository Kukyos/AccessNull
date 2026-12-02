// Personal data never reaches the AI service as-is (docs/SAFETY.md "Personal data and the AI service").
// Before a request leaves the device each value is swapped for a token like <EMAIL_1>; the map stays
// here, in memory, for one task, and the reply's tokens are swapped back before anything acts on them.
// Pure module, no deps: the extension, the browser's main process and node tests all import it.

// Luhn: card numbers carry a check digit, which keeps order numbers and timestamps out
export function luhn(digits) {
  let sum = 0;
  for (let k = 0; k < digits.length; k++) {
    let d = +digits[digits.length - 1 - k];
    if (k % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

// Verhoeff: Aadhaar's check digit (UIDAI)
const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
export function verhoeff(digits) {
  let c = 0;
  [...digits].reverse().forEach((d, k) => { c = VD[c][VP[k % 8][+d]]; });
  return c === 0;
}

const onlyDigits = s => s.replace(/\D/g, '');
// numbers are never cut out of a longer run of digits ("1234 5678 9012 3456" is one thing, not an Aadhaar inside it)
const NB = String.raw`(?<!\d[ -]?)`, NA = String.raw`(?![ -]?\d)`;

// most specific first; each later pattern only sees what the earlier ones left
export const DETECTORS = [
  { type: 'CARD', re: new RegExp(`${NB}\\d(?:[ -]?\\d){12,18}${NA}`, 'g'), ok: m => luhn(onlyDigits(m)) },
  { type: 'AADHAAR', re: new RegExp(`${NB}[2-9]\\d{3}[ -]?\\d{4}[ -]?\\d{4}${NA}`, 'g'), ok: m => verhoeff(onlyDigits(m)) },
  { type: 'PAN', re: /\b[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z]\b/g },
  { type: 'EMAIL', re: /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi },
  // UPI ids look like emails without a dot after the @ (name@okaxis)
  { type: 'UPI', re: /\b[\w.-]{2,}@[a-z]{2,}\b(?!\.)/gi },
  { type: 'PHONE', re: new RegExp(`${NB}(?:\\+91[ -]?|\\b0)?[6-9]\\d{4}[ -]?\\d{5}${NA}`, 'g') },
];

function scan(text, replace) {
  let out = String(text);
  for (const d of DETECTORS) out = out.replace(d.re, m => (d.ok && !d.ok(m) ? m : replace(d.type, m)));
  return out;
}

// one-way, for logs on disk: nothing to swap back
export const redact = text => scan(text, type => `<${type}>`);

const TOKEN = /<([A-Z]+_\d+)>/g;
const walk = (v, f) => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map(x => walk(x, f)) : v && typeof v === 'object' && v.constructor === Object ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, f)])) : v;

// reversible: the same value always gets the same token within one vault, so the model can follow it across steps
export function vault() {
  const byValue = new Map(), byToken = new Map(), count = {};
  const tokenFor = (type, value) => {
    if (!byValue.has(value)) {
      const t = `${type}_${(count[type] = (count[type] || 0) + 1)}`;
      byValue.set(value, t);
      byToken.set(t, value);
    }
    return `<${byValue.get(value)}>`;
  };
  return {
    // strings anywhere inside plain objects and arrays
    mask: v => walk(v, s => scan(s, tokenFor)),
    unmask: v => walk(v, s => s.replace(TOKEN, (m, t) => byToken.get(t) ?? m)),
    get size() { return byToken.size; },
  };
}
