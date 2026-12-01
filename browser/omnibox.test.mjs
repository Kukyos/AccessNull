// node omnibox.test.mjs: what the address bar does with what was typed (no window needed)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse, dotCom, suggest } from './omnibox.js';
for (const [q, url] of Object.entries({ 'example.com': 'https://example.com', 'www.bbc.co.uk/news?x=1': 'https://www.bbc.co.uk/news?x=1', 'http://a.com/x y': 'http://a.com/x y', 'localhost:3000': 'http://localhost:3000', localhost: 'http://localhost',
  '127.0.0.1:8765/a': 'http://127.0.0.1:8765/a', '[::1]:80': 'http://[::1]:80', 'router/': 'http://router/', 'example.com:8080': 'https://example.com:8080', 'youtu.be/abc': 'https://youtu.be/abc', 'EXAMPLE.COM': 'https://EXAMPLE.COM',
  'भारत.भारत': 'https://भारत.भारत', 'xn--e1afmkfd.xn--p1ai': 'https://xn--e1afmkfd.xn--p1ai', 'nova://settings': 'nova://settings', 'view-source:https://a.com': 'view-source:https://a.com', 'view-source:a.com': 'view-source:https://a.com',
  'file:///etc/hosts': 'file:///etc/hosts', 'about:blank': 'about:blank', 'novella.app?x=1': 'https://novella.app?x=1' })) assert.deepEqual(parse(q), { url }, q);
for (const q of ['cats', 'weather today', 'node.js', 'node.js tutorial', 'what is example.com', 'report.pdf', '3.14', '1.2.3', '999.1.1.1', 'me@example.com', 'read this page', 'javascript:alert(1)', 'data:text/html,x', 'JavaScript:alert(1)', 'view-source:javascript:alert(1)',
  'c++', 'a/b testing', 'nova, play music', 'time: 5', 'https://', 'http:// x', 'मौसम', '😀', 'and/or meaning', '.com', 'x..com', 'note:2024', 'chrome://settings', 'vbscript:x', 'mailto:a@b.com']) assert.deepEqual(parse(q), { search: q }, q);
assert.deepEqual(parse('?example.com'), { search: 'example.com' });
assert.equal(parse('  '), null); assert.equal(parse('?'), null);
assert.equal(dotCom('wikipedia'), 'https://www.wikipedia.com/'); assert.equal(dotCom('two words'), 'two words');
const d = { history: [{ url: 'https://www.github.com/', title: 'GitHub' }, { url: 'https://news.com/github', title: 'News' }, { url: 'https://www.github.com/', title: 'GitHub' }], bookmarks: [{ url: 'https://gitlab.com/', title: 'GitLab' }] };
assert.deepEqual(suggest('git', d).map(x => [x.kind, x.text]), [['search', 'git'], ['bookmark', 'https://gitlab.com/'], ['history', 'https://www.github.com/'], ['history', 'https://news.com/github']]);
assert.equal(suggest('github.com', d).filter(x => x.note === 'github.com').length, 0, 'not offered twice');
assert.deepEqual(suggest('', d), []);
// the address bar's route in main.js must never reach Nova
const main = fs.readFileSync(new URL('./main.js', import.meta.url), 'utf8'), route = main.slice(main.indexOf("if (m.type === 'navigate')"), main.indexOf("else if (m.type === 'say')"));
assert.ok(route.length > 50 && !/toBrain|heard/.test(route), 'the address bar does not reach Nova');
console.log('omnibox ok');
