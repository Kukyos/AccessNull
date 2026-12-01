// node browsing.test.mjs: shortcuts and right-click menus (no window needed)
import assert from 'node:assert/strict';
import { shortcut, isLate } from './keys.js';
import { pageItems, tabItems, linkItems } from './menus.js';
const press = (combo, o = {}) => { const p = combo.split('+'); return shortcut({ key: p.at(-1), control: p.includes('Ctrl'), alt: p.includes('Alt'), shift: p.includes('Shift'), ...o }); };
for (const [k, a] of Object.entries({ 'Ctrl+t': 'new-tab', 'Ctrl+w': 'close-tab', 'Ctrl+F4': 'close-tab', 'Ctrl+Tab': 'next-tab', 'Ctrl+Shift+Tab': 'prev-tab', 'Ctrl+PageDown': 'next-tab', 'Ctrl+PageUp': 'prev-tab',
  'Ctrl+Shift+PageUp': 'move-left', 'Ctrl+Shift+T': 'reopen', 'Ctrl+Shift+N': 'private-tab', 'Ctrl+1': 'tab-1', 'Ctrl+9': 'tab-9', 'Ctrl+l': 'address', F6: 'address', 'Alt+d': 'address', 'Ctrl+f': 'find', 'Ctrl+d': 'bookmark',
  'Ctrl+Shift+B': 'bookmarks-bar', 'Ctrl+h': 'history', 'Ctrl+j': 'downloads', 'Ctrl+r': 'reload', F5: 'reload', 'Ctrl+Shift+R': 'hard-reload', 'Alt+ArrowLeft': 'back', 'Alt+ArrowRight': 'forward', 'Alt+Home': 'home',
  F11: 'fullscreen', F12: 'devtools', Escape: 'stop', F3: 'find-next', 'Shift+F3': 'find-prev', 'Ctrl+=': 'zoom-in', 'Ctrl+-': 'zoom-out', 'Ctrl+0': 'zoom-reset', 'Alt+Shift+A': 'talk', 'Ctrl+k': 'address-k', 'Ctrl+e': 'address-k', 'Ctrl+o': 'open-file', 'Ctrl+Shift+Delete': 'clear-data' })) assert.equal(press(k), a, k);
for (const k of ['t', 'Tab', 'Shift+Tab', 'Ctrl+a', 'Ctrl+c', 'Ctrl+v', 'Ctrl+z', 'Ctrl+Shift+V', 'ArrowLeft', 'Ctrl+Alt+t', 'Ctrl+Enter', 'Alt+Shift+D']) assert.equal(press(k), null, k);
assert.equal(shortcut({ key: 'е', code: 'KeyT', control: true }), 'new-tab', 'a Russian keyboard');
assert.equal(shortcut({ key: 'F11', isAutoRepeat: true }), null);
assert.equal(shortcut({ key: 'Tab', control: true, isAutoRepeat: true }), 'next-tab', 'a held Ctrl+Tab goes on');
assert.ok(isLate('save') && isLate('source') && !isLate('close-tab'));
console.log('shortcuts ok');

const calls = [], act = new Proxy({}, { get: (_, k) => k === 'canOpen' ? u => /^https?:/.test(u) : (...a) => calls.push([k, ...a]) });
const s = { web: true, tab: true, url: 'https://a.com/', zoom: 100, canBack: true }, page = (p, x = {}) => pageItems({ pageURL: 'https://a.com/', frameURL: 'https://a.com/', mediaType: 'none', editFlags: {}, mediaFlags: {}, ...p }, { ...s, ...x }, act);
const names = l => l.map(x => x.label).filter(Boolean), run = (l, n) => { calls.length = 0; const i = l.find(x => x.label?.startsWith(n)); assert.ok(i, n); i.click(); return calls[0]; };
const lists = { page: page({}), link: page({ linkURL: 'https://b.com/x', linkText: 'B' }), image: page({ mediaType: 'image', srcURL: 'https://b.com/i.png' }), video: page({ mediaType: 'video', srcURL: 'https://b.com/v.mp4' }),
  sel: page({ selectionText: 'cats & dogs' }), edit: page({ isEditable: true, misspelledWord: 'teh', dictionarySuggestions: ['the'] }) };
for (const [n, l] of Object.entries(lists)) {
  assert.ok(names(l).length >= 6, n);
  assert.ok(l[0].type !== 'separator' && l.at(-1).type !== 'separator' && l.every((x, i) => x.type !== 'separator' || l[i - 1].type !== 'separator'), n + ': separators');
  for (const x of l) assert.ok(x.type === 'separator' || x.click || x.submenu || x.enabled === false, n + ': ' + x.label);
  for (const x of l) if (x.accelerator) assert.equal(x.registerAccelerator, false, 'the menu only shows the key');
}
assert.deepEqual(run(lists.link, 'Open link in new tab'), ['open', 'https://b.com/x', { activate: false }]);
assert.deepEqual(run(lists.link, 'Open link in private tab'), ['open', 'https://b.com/x', { private: true }]);
assert.deepEqual(run(lists.sel, 'Search the web'), ['search', 'cats & dogs']);
assert.ok(names(lists.sel).includes('Search the web for “cats && dogs”'), 'an & stays visible');
assert.deepEqual(run(page({ selectionText: 'example.com/a' }), 'Go to'), ['open', 'https://example.com/a', { activate: true }]);
assert.deepEqual(run(lists.edit, 'the'), ['spell', 'the']);
assert.deepEqual(run(page({ linkURL: 'mailto:a%20b@c.com?subject=x' }), 'Copy email'), ['copyText', 'a b@c.com']);
for (const u of ['file:///etc/passwd', 'nova://settings', 'javascript:alert(1)']) assert.ok(!names(page({ linkURL: u })).some(n => /^Open link/.test(n)), u);
const pw = page({ isEditable: true, formControlType: 'input-password', selectionText: 'secret' });
assert.ok(!names(pw).some(n => /Nova|Search|Read|Translate|Go to/.test(n)), 'a password goes nowhere');
assert.equal(pw.find(x => x.label === 'Copy').enabled, false);
const priv = page({ selectionText: 'hello' }, { private: true });
assert.equal(priv.find(x => x.label === 'Ask Nova about this').enabled, false);
assert.ok(names(page({ frameURL: 'https://ad.com/' })).includes('This frame'));
assert.ok(names(page({}, { loading: true })).includes('Stop loading'));
const tab = tabItems({ url: 'https://a.com', status: 'complete' }, { groups: ['work'], left: 0, right: 2, others: 2, canRight: true }, act);
assert.equal(tab.find(x => x.label === 'Close tabs to the left').enabled, false);
assert.deepEqual(run(tab, 'Close tabs to the right'), ['closeRight']);
assert.ok(names(linkItems(act)).includes('Remove bookmark') && !names(linkItems(act, { removable: false })).includes('Remove bookmark'));
console.log('menus ok');
