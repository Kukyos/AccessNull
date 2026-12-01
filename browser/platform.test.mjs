// node platform.test.mjs: what changes per operating system, checked for all of them on any computer
import assert from 'node:assert/strict';
import { linuxPasswordStore } from './platform.js';

assert.equal(linuxPasswordStore('linux', { XDG_CURRENT_DESKTOP: 'Hyprland' }, ''), 'gnome-libsecret');
assert.equal(linuxPasswordStore('linux', {}, ''), 'gnome-libsecret');
for (const d of ['GNOME', 'ubuntu:GNOME', 'KDE', 'XFCE', 'X-Cinnamon', 'Unity']) assert.equal(linuxPasswordStore('linux', { XDG_CURRENT_DESKTOP: d }, ''), null, d);
assert.equal(linuxPasswordStore('linux', { DESKTOP_SESSION: '/usr/share/xsessions/plasma' }, ''), null);
assert.equal(linuxPasswordStore('linux', { XDG_CURRENT_DESKTOP: 'Hyprland' }, 'kwallet6'), null, 'the user chose one');
for (const p of ['win32', 'darwin']) assert.equal(linuxPasswordStore(p, { XDG_CURRENT_DESKTOP: 'Hyprland' }, ''), null, p);
console.log('keyring choice ok');

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSealed, writeSealed } from './safefile.js';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-test-')), file = path.join(dir, 'x.bin');
try {
  const open = b => { const s = String(b); if (!s.startsWith('ok')) throw new Error('locked'); return s.slice(2); };
  assert.deepEqual(readSealed(file, open), { data: null, unreadable: false }, 'a first run is not a failure');
  writeSealed(file, 'ok{"a":1}');
  assert.deepEqual(readSealed(file, open).data, { a: 1 });
  fs.writeFileSync(file, 'other login');
  const r = readSealed(file, open);
  assert.equal(r.unreadable, true);
  writeSealed(file, 'ok{"a":2}', r);
  const kept = fs.readdirSync(dir).find(f => f.includes('.unreadable-'));
  assert.equal(fs.readFileSync(path.join(dir, kept), 'utf8'), 'other login', 'the unreadable file is kept');
  assert.deepEqual(readSealed(file, open).data, { a: 2 });
  assert.equal(fs.existsSync(file + '.tmp'), false);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log('safe files ok');

import zlib from 'node:zlib';
import { unzip } from './unzip.js';
// a zip made by hand, so the test needs no zip program: [name, text, stored?]
function zip(entries) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, text, stored] of entries) {
    const n = Buffer.from(name), data = Buffer.from(text), body = stored ? data : zlib.deflateRawSync(data), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(stored ? 0 : 8, 10); c.writeUInt32LE(zlib.crc32(data), 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(l, n, body); centrals.push(c, n); off += 30 + n.length + body.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-zip-'));
try {
  unzip(zip([['a/', '', true], ['a/manifest.json', '{"x":1}'], ['a/_locales/en/m.json', 'héllo', true], ['empty.txt', '', true]]), path.join(out, 'ok'));
  assert.equal(fs.readFileSync(path.join(out, 'ok/a/manifest.json'), 'utf8'), '{"x":1}');
  assert.equal(fs.readFileSync(path.join(out, 'ok/a/_locales/en/m.json'), 'utf8'), 'héllo');
  assert.equal(fs.statSync(path.join(out, 'ok/empty.txt')).size, 0);
  for (const bad of ['../evil', 'a/../../evil', '/evil', 'C:/evil', '..\\evil', '../ok2/evil'])
    assert.throws(() => unzip(zip([['good', 'x'], [bad, 'x']]), path.join(out, 'in')), /outside/, bad);
  assert.equal(fs.existsSync(path.join(out, 'in')), false, 'a bad zip writes nothing at all');
  const hurt = zip([['f', 'hello world', true]]); hurt[32] ^= 1;
  assert.throws(() => unzip(hurt, path.join(out, 'in')), /damaged/);
  assert.throws(() => unzip(Buffer.from('not a zip at all, just some text'), out), /not a zip/);
} finally { fs.rmSync(out, { recursive: true, force: true }); }
console.log('unzip ok');

import { bookmarkFiles } from './platform.js';
const P = path.posix.join, W = path.win32.join;
assert.deepEqual(bookmarkFiles('linux', {}, '/h', 'chrome', P), ['/h/.config/google-chrome/Default/Bookmarks', '/h/.config/chromium/Default/Bookmarks']);
assert.deepEqual(bookmarkFiles('linux', { XDG_CONFIG_HOME: '/c' }, '/h', 'edge', P), ['/c/microsoft-edge/Default/Bookmarks']);
assert.deepEqual(bookmarkFiles('darwin', {}, '/Users/a', 'chrome', P)[0], '/Users/a/Library/Application Support/Google/Chrome/Default/Bookmarks');
assert.deepEqual(bookmarkFiles('darwin', {}, '/Users/a', 'edge', P), ['/Users/a/Library/Application Support/Microsoft Edge/Default/Bookmarks']);
assert.deepEqual(bookmarkFiles('win32', { LOCALAPPDATA: 'C:\\L' }, 'C:\\h', 'chrome', W), ['C:\\L\\Google\\Chrome\\User Data\\Default\\Bookmarks'], 'Windows as before');
assert.deepEqual(bookmarkFiles('win32', { LOCALAPPDATA: 'C:\\L' }, 'C:\\h', 'edge', W), ['C:\\L\\Microsoft\\Edge\\User Data\\Default\\Bookmarks']);
console.log('bookmark paths ok');

// one stray apostrophe in a page's own script leaves the whole page blank: every script in every page must at least parse
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
let scripts = 0;
for (const d of [here, path.join(here, 'pages')]) for (const f of fs.readdirSync(d).filter(x => x.endsWith('.html')))
  for (const m of fs.readFileSync(path.join(d, f), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)) { scripts++; new vm.Script(m[1], { filename: f }); }
assert.ok(scripts >= 7, `only ${scripts} page scripts found`);
console.log('page scripts parse ok');

import { asPcKey, uaSystem } from './platform.js';
const press = (key, o = {}) => ({ type: 'keyDown', key, code: '', control: false, meta: false, alt: false, shift: false, ...o });
for (const p of ['win32', 'linux']) for (const i of [press('t', { control: true }), press('h', { meta: true }), press('ArrowLeft', { alt: true })]) assert.equal(asPcKey(p, i), i, 'a PC key press is not touched');
const mac = i => { const r = asPcKey('darwin', i); return `${r.control ? 'ctrl+' : ''}${r.alt ? 'alt+' : ''}${r.shift ? 'shift+' : ''}${r.key.toLowerCase()}`; };
assert.equal(mac(press('t', { meta: true })), 'ctrl+t');
assert.equal(mac(press('t', { meta: true, shift: true })), 'ctrl+shift+t');
assert.equal(mac(press('w', { control: true })), 'w', 'Ctrl+W does not close a tab on a Mac');
assert.equal(mac(press('Tab', { control: true })), 'ctrl+tab');
assert.equal(mac(press('y', { meta: true })), 'ctrl+h');
assert.equal(mac(press('h', { meta: true })), 'ctrl+', 'Cmd+H still hides the app');
assert.equal(mac(press('Å', { alt: true, shift: true, code: 'KeyA' })), 'alt+shift+a');
assert.equal(mac(press('[', { meta: true })), 'alt+arrowleft');
assert.equal(mac(press('ArrowLeft', { alt: true })), 'arrowleft');
assert.equal(uaSystem('win32'), 'Windows NT 10.0; Win64; x64', 'Windows as before');
console.log('keys and user agent ok');

import { siteOf } from './platform.js';
for (const [d, s] of [['.amazon.co.in', 'amazon.co.in'], ['www.flipkart.co.in', 'flipkart.co.in'], ['mail.google.com', 'google.com'], ['notgoogle.com', 'notgoogle.com'],
  ['a.b.gov.in', 'b.gov.in'], ['bbc.co.uk', 'bbc.co.uk'], ['x.com', 'x.com'], ['www.x.ai', 'x.ai'], ['localhost', 'localhost'], ['127.0.0.1', '127.0.0.1']]) assert.equal(siteOf(d), s);
console.log('cookie sites ok');

// an invisible control character once turned the PIN check off: none in any source file
let sources = 0;
for (const d of [here, path.join(here, 'pages'), path.join(here, '..', 'extension')]) for (const f of fs.readdirSync(d).filter(x => /\.(m?js|cjs|html|css)$/.test(x))) {
  sources++; assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(fs.readFileSync(path.join(d, f), 'utf8')), `control character in ${f}`);
}
assert.ok(sources > 20);
console.log('no control characters ok');
