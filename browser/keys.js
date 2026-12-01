// Novella's keyboard shortcuts, as one pure list: a key press (already in PC terms, see asPcKey) in, the name of an action out.
// main.js runs the action. LATE ones belong to the page first (Ctrl+S in Google Docs, Ctrl+U underlining in an editor):
// the page gets the press, and only if it leaves it alone does the browser act (page-preload.cjs reports it).
const LATE = new Set(['address-k', 'open-file', 'save', 'print', 'source', 'find-next', 'find-prev']);
export const isLate = action => LATE.has(action);

const CTRL = { l: 'address', t: 'new-tab', n: 'new-tab', w: 'close-tab', f4: 'close-tab', f: 'find', d: 'bookmark', h: 'history', j: 'downloads', r: 'reload',
  tab: 'next-tab', pagedown: 'next-tab', pageup: 'prev-tab', f5: 'hard-reload', s: 'save', p: 'print', u: 'source', g: 'find-next', k: 'address-k', e: 'address-k', o: 'open-file',
  '=': 'zoom-in', '+': 'zoom-in', '-': 'zoom-out', 0: 'zoom-reset' };
const CTRL_SHIFT = { t: 'reopen', n: 'private-tab', w: 'close-window', tab: 'prev-tab', pagedown: 'move-right', pageup: 'move-left', b: 'bookmarks-bar', o: 'bookmarks', r: 'hard-reload',
  i: 'devtools', j: 'devtools', g: 'find-prev', '+': 'zoom-in', '=': 'zoom-in', '-': 'zoom-out', _: 'zoom-out', delete: 'clear-data' };
const ALT = { arrowleft: 'back', arrowright: 'forward', home: 'home', d: 'address' };
const PLAIN = { f3: 'find-next', f5: 'reload', f6: 'address', f11: 'fullscreen', f12: 'devtools', escape: 'stop' };
const SHIFT = { f3: 'find-prev', f5: 'hard-reload' };
const ONCE = new Set(['open-file', 'clear-data', 'fullscreen', 'devtools', 'close-window', 'bookmark', 'bookmarks-bar', 'talk', 'save', 'print', 'source']); // a held key doesn't repeat these

export function shortcut(input) {
  let k = String(input.key || '').toLowerCase();
  // a keyboard set to Hindi or Russian types other letters: then the key's place decides, as in Chrome
  if (k.length === 1 && k.charCodeAt(0) > 126 && /^Key[A-Z]$/.test(input.code || '')) k = input.code[3].toLowerCase();
  const { control, alt, shift } = input;
  let a = null;
  if (alt && shift && k === 'a' && !control) a = 'talk';
  else if (control && alt) a = null; // AltGr types characters on many keyboards
  else if (control && shift) a = CTRL_SHIFT[k];
  else if (control) a = /^[1-9]$/.test(k) ? 'tab-' + k : CTRL[k];
  else if (alt) a = shift ? null : ALT[k];
  else a = (shift ? SHIFT : PLAIN)[k];
  if (!a || (input.isAutoRepeat && ONCE.has(a))) return null;
  return a;
}
