// Scribe, the way Nova uses it (browser/main.js, ears). The same sound with the same settings is only ever paid for once.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { LAB, RATE, FRAME } from './store.mjs';

const keyOf = () => JSON.parse(fs.readFileSync(path.join(LAB, '..', 'extension', 'keys.local.json'), 'utf8')).elevenKey;
export const NOVA = { model: 'scribe_v3_live', lang: 'en', keyterms: ['Nova'] };
export const url = c => `wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=${c.model}&audio_format=pcm_16000&language_code=${c.lang}${c.keyterms.map(k => '&keyterms=' + encodeURIComponent(k)).join('')}`;
export const cacheKey = (pcm, c) => createHash('sha256').update(url(c)).update(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)).digest('hex');
const clean = (m, key) => String(m).split(key || '\0').join('[key]').slice(0, 200);

export async function transcribe(store, pcm, { config = NOVA, clips = [], WebSocket, key, pace = 100, timeout = 15000 } = {}) {
  const k = cacheKey(pcm, config), had = store.cacheGet(k);
  if (had) { // the same sound under another clip: remember both, so deleting either forgets it
    if (clips.some(c => !had.clips.includes(c))) store.cachePut(k, { ...had, clips: [...new Set([...had.clips, ...clips])] });
    return { ...had, cached: true };
  }
  WebSocket ||= createRequire(path.join(LAB, '..', 'browser', 'package.json'))('ws');
  key ||= keyOf();
  if (!key) throw new Error('no ElevenLabs key in extension/keys.local.json');
  const r = await new Promise((done, fail) => {
    const ws = new WebSocket(url(config), { headers: { 'xi-api-key': key } });
    let finals = [], partial = '', sentAll = 0, over = false, settle;
    const end = (err, v) => { if (over) return; over = true; clearTimeout(limit); clearTimeout(settle); try { ws.close(); } catch {} err ? fail(new Error(clean(err, key))) : done(v); };
    const limit = setTimeout(() => end(`Scribe gave no answer in ${timeout / 1000} s past the sound`), timeout + (pcm.length / FRAME) * pace);
    const send = (b, commit) => ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: b.toString('base64'), commit, sample_rate: RATE }));
    const stop = () => { const text = finals.join(' ') || partial; end(null, { text, seconds: pcm.length / RATE, ms: Date.now() - sentAll }); };
    ws.on('error', e => end(e.message));
    ws.on('close', c => end(`Scribe hung up (${c})`));
    ws.on('message', async (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d), t = m.message_type || '';
      if (t === 'partial_transcript') partial = m.text || partial;
      else if (t === 'committed_transcript') { if (m.text?.trim()) finals.push(m.text.trim()); partial = finals.length ? '' : partial; if (sentAll) { clearTimeout(settle); settle = setTimeout(stop, 150); } }
      else if (/error|exceeded|throttled|unaccepted/.test(t)) end(`${t} ${m.error || m.message || ''}`);
      else if (t === 'session_started') {
        for (let i = 0; i < pcm.length && !over; i += FRAME) { const f = pcm.subarray(i, i + FRAME); send(Buffer.from(f.buffer, f.byteOffset, f.byteLength), false); if (pace) await new Promise(r => setTimeout(r, pace)); }
        if (!over) { sentAll = Date.now(); send(Buffer.alloc(0), true); }
      }
    });
  });
  store.cachePut(k, { ...r, config, clips });
  return { ...r, cached: false };
}
