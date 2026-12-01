// Nova on the phone: she rings a number, says one thing, and (when she asks) hears "yes" or "no".
// Speko places the call (POST /v1/sessions/phone): its voice agent says our line and listens, and the call's transcript comes back.
// The decision is ours, never the voice agent's: only the caller's own words count, and only a clear yes (yesNo) is a yes.
// Voicemail, no answer, silence or anything unclear is a no. What leaves the computer: the number and the words of the call.
import { yesNo } from '../extension/rules.js';

const SPEKO = () => process.env.NOVA_SPEKO_BASE || 'https://api.speko.dev';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ASK = 'You are Nova, a browser assistant, on a very short phone call. Your first message asked one yes-or-no question. Wait for the answer; if it is unclear, repeat the question once. Then say "Thank you. Goodbye." and end the call. Never say anything else, never decide anything, and never ask for or accept codes, passwords or payment details.';
const TELL = 'You are Nova, a browser assistant, on a very short phone call. Your first message was the whole message. If the person asks you to repeat it, repeat it once. Then say "Goodbye." and end the call. Never say anything else, and never ask for or accept codes, passwords or payment details.';

export const ready = (keys, to) => !!keys?.spekoKey && /^\+\d{8,15}$/.test(String(to || ''));
// the words the person on the phone said, from the call's transcript
export const theirWords = entries => (entries || []).filter(e => e.source === 'user').map(e => e.text).join(' ').trim();

// keys: { spekoKey }; listen = false only says the text (a warning, "look at your WhatsApp"); signal: hang up (answered at the computer).
// Returns { ok, heard, why }: ok is true for a clear yes, or (listen false) for a call that was answered.
export async function call({ keys, to, text, lang = 'en-IN', listen = true, signal, log = () => {}, fetch = globalThis.fetch }) {
  if (!ready(keys, to)) return { ok: false, why: 'no phone line set up' };
  const api = (p, o = {}) => fetch(SPEKO() + p, { ...o, headers: { Authorization: `Bearer ${keys.spekoKey}`, 'Content-Type': 'application/json' } })
    .then(async r => ({ ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) }));
  const r = await api('/v1/sessions/phone', { method: 'POST', body: JSON.stringify({
    to, intent: { language: /^[a-z]{2}(-[A-Z]{2})?$/.test(lang) ? lang : 'en-IN', optimizeFor: 'latency' },
    firstMessage: listen ? `${text} Please say yes or no.` : text, systemPrompt: listen ? ASK : TELL,
    maxDurationSeconds: listen ? 90 : 60, ringTimeoutSeconds: 40,
  }) }).catch(e => ({ ok: false, body: { error: e.message } }));
  if (!r.ok || !r.body.sessionId) return { ok: false, why: `couldn't place the call (${r.body.code || r.body.error || r.status})` };
  const id = r.body.sessionId;
  log(`call placed${listen ? ', waiting for an answer' : ''}`);
  const hangUp = () => api(`/v1/calls/${id}/end`, { method: 'POST' }).catch(() => {});
  signal?.addEventListener('abort', hangUp);
  let c = {};
  for (const end = Date.now() + 150000; Date.now() < end && !signal?.aborted; ) {
    await sleep(2000);
    c = (await api(`/v1/calls/${id}`).catch(() => null))?.body || c;
    if (c.ended_at) break;
  }
  if (signal?.aborted) return { ok: false, why: 'answered at the computer' };
  if (!c.ended_at) { await hangUp(); return { ok: false, why: 'the call ran too long' }; }
  const rep = (await api(`/v1/calls/${id}/report`).catch(() => null))?.body || {};
  if (rep.contact && rep.contact !== 'connected') return { ok: false, why: rep.contact.replace(/_/g, ' ') };
  if (!listen) return { ok: true, why: 'said' };
  let heard = '';
  for (let n = 0; n < 5 && !heard; n++) { heard = theirWords((await api(`/v1/sessions/${id}/transcript`).catch(() => null))?.body?.entries); if (!heard) await sleep(2000); }
  log(`heard on the phone: "${heard.slice(0, 60)}"`);
  const yes = yesNo(heard) === true;
  return { ok: yes, heard, why: yes ? 'yes' : heard ? 'not a clear yes' : 'silence' };
}

// node browser/phone.js: the whole call against a fake Speko
if (process.argv[1]?.endsWith('phone.js')) {
  const assert = (await import('node:assert/strict')).default;
  process.env.NOVA_SPEKO_BASE = 'http://speko';
  const keys = { spekoKey: 'sk_test' };
  const fake = ({ contact = 'connected', said = ['yes please'] } = {}) => {
    const seen = [];
    const fetch = async (url, init = {}) => {
      const p = url.replace('http://speko', '');
      seen.push(`${init.method || 'GET'} ${p}`);
      const json = o => ({ ok: true, status: 200, json: async () => o });
      if (p === '/v1/sessions/phone') return json({ sessionId: 's1', body: JSON.parse(init.body) });
      if (p === '/v1/calls/s1') return json({ status: 'ended', ended_at: '2026-12-02T10:00:00Z' });
      if (p === '/v1/calls/s1/report') return json({ contact });
      if (p === '/v1/sessions/s1/transcript') return json({ entries: [{ source: 'agent', text: 'Should I book it? Please say yes or no.' }, ...said.map(t => ({ source: 'user', text: t }))] });
      throw new Error('unexpected ' + p);
    };
    return { fetch, seen };
  };
  const go = o => { const f = fake(o); return call({ keys, to: '+919999999999', text: 'Should I book it?', fetch: f.fetch }).then(r => ({ ...r, seen: f.seen })); };
  let r = await go();
  assert.equal(r.ok, true); assert.equal(r.heard, 'yes please');
  assert.equal((await go({ said: ['no'] })).ok, false);
  assert.equal((await go({ said: [] })).why, 'silence');
  assert.equal((await go({ said: ["I'm not sure"] })).ok, false);
  assert.equal((await go({ said: ['yes', 'wait, no'] })).ok, false, 'a yes taken back is a no');
  assert.equal((await go({ contact: 'no_answer' })).why, 'no answer');
  assert.equal((await call({ keys, to: '98765', text: 'x' })).why, 'no phone line set up');
  assert.equal((await call({ keys: {}, to: '+919999999999', text: 'x' })).why, 'no phone line set up');
  const f = fake(); await call({ keys, to: '+919999999999', text: 'Look at your WhatsApp.', listen: false, fetch: f.fetch }).then(r => assert.equal(r.why, 'said'));
  console.log('phone.js ok');
}
