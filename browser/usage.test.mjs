// node usage.test.mjs
import assert from 'node:assert/strict';
import { actionForUrl, createUsage } from './usage.js';

assert.deepEqual(actionForUrl('https://api.elevenlabs.io/v1/text-to-speech/x?y=1'), { action: 'voice', target: 'api.elevenlabs.io' });
assert.equal(actionForUrl('https://api.speko.dev/v1/chat').action, 'nova brain');
assert.equal(actionForUrl('https://hbyfntugpasokxpcwkcc.supabase.co/auth/v1/token').action, 'account');
assert.deepEqual(actionForUrl('https://example.com/secret/path?q=me'), { action: 'web request', target: 'example.com' }); // host only, never the path
assert.deepEqual(actionForUrl('not a url'), { action: 'request', target: null });

const sent = [];
const fake = (u, o) => { sent.push({ u, rows: JSON.parse(o.body) }); return Promise.resolve(new Response(null, { status: 201 })); };
let on = true;
const u = createUsage({ url: 'https://x.supabase.co', key: 'k', fetch: fake, device: () => 'device-1234', on: () => on, every: 10 });
u.track({ action: 'page load', ok: true, status: 200, ms: 123.6 });
u.track({ action: 'voice', target: 'api.elevenlabs.io', ok: false, status: 500, ms: 9e9 });
on = false; u.track({ action: 'nope', ok: true }); // switched off: nothing queued
await new Promise(r => setTimeout(r, 30));
assert.equal(sent.length, 1, 'one batch');
assert.equal(sent[0].u, 'https://x.supabase.co/rest/v1/events');
assert.deepEqual(sent[0].rows, [
  { app: 'novella', device: 'device-1234', action: 'page load', target: null, ok: true, status: 200, ms: 124 },
  { app: 'novella', device: 'device-1234', action: 'voice', target: 'api.elevenlabs.io', ok: false, status: 500, ms: 600000 },
]);
createUsage({ url: '', key: '', fetch: () => { throw new Error('should not send'); }, device: () => 'd' }).track({ action: 'x', ok: true }); // no config: silent
console.log('usage: ok');
