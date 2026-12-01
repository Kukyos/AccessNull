// node server.mjs → http://localhost:8799. Only this computer can reach it: bound to 127.0.0.1, and other sites' requests are refused.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { LAB, FRAME, openStore, readWav } from './store.mjs';
import { calibrate, openCalib } from './calibrate.mjs';
import { createDetector, createHearing, ready } from './pipeline.mjs';
import { transcribe } from './stt.mjs';
const FILES = { '/': ['calibrate.html', 'text/html'], '/many': ['record.html', 'text/html'], '/steps.mjs': ['../browser/calibrate-steps.js', 'text/javascript'], '/mic-worklet.js': ['../browser/mic-worklet.js', 'text/javascript'], '/prompts.mjs': ['prompts.mjs', 'text/javascript'] };
export function createServer(store = openStore(), port = 8799) {
  const calib = openCalib(store.root); let live = null;
  const nowhere = { cacheGet: () => null, cachePut() {} }; // live speech is never written down
  return http.createServer(async (q, s) => {
    const hosts = [`localhost:${s.socket.localPort}`, `127.0.0.1:${s.socket.localPort}`];
    const send = (code, body, type = 'application/json') => s.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(type === 'application/json' ? JSON.stringify(body) : body);
    try {
      if (!hosts.includes(q.headers.host)) return send(403, { error: 'localhost only' });
      if (q.headers.origin && !hosts.some(h => q.headers.origin === 'http://' + h)) return send(403, { error: 'wrong origin' });
      if (q.method !== 'GET' && q.headers['x-voice-lab'] !== '1') return send(403, { error: 'missing header' }); // a plain form on another site can't add it
      const u = new URL(q.url, 'http://localhost'), p = u.pathname.split('/').filter(Boolean);
      if (q.method === 'GET' && FILES[u.pathname]) { const [f, t] = FILES[u.pathname]; return send(200, fs.readFileSync(path.join(LAB, f)), t); }
      let n = 0; const body = [];
      for await (const c of q) { n += c.length; if (n > 12e6) { send(413, { error: 'too big' }); return q.destroy(); } body.push(c); }
      const raw = Buffer.concat(body), json = () => JSON.parse(raw.toString() || '{}'), route = `${q.method} ${p.slice(0, 2).join('/')}${p[2] ? '/*' : ''}${p[3] ? '/' + p[3] : ''}`;
      switch (route) {
        case 'GET api/calib': return send(200, { have: calib.have(), result: calib.result() && (({ print, ...r }) => r)(calib.result()), ready: ready() });
        case 'POST api/calib': return send(200, (({ print, ...r }) => r)(calibrate(calib)));
        case 'PUT api/calib/*': calib.save(p[2], new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1)))); return send(200, { ok: true });
        case 'DELETE api/calib/*': if (p[2] !== 'all') return send(404, { error: 'not found' }); calib.clear(); live = null; return send(200, { ok: true });
        case 'POST api/live/*': {
          if (p[2] === 'start') { const r = calib.result(); if (!r) return send(400, { error: 'Calibrate first.' }); live = { hear: createHearing({ print: Float32Array.from(r.print), config: r.config, detect: createDetector() }), got: [], words: new Map(), id: 0 }; return send(200, { ok: true }); }
          if (!live || raw.length !== FRAME * 2) return send(400, { error: 'Start listening again.' });
          const { send: out, commit, ...r } = live.hear(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
          for (const x of out) live.got.push(x.pcm);
          if (!commit) return send(200, r);
          const pcm = new Int16Array(live.got.length * FRAME); live.got.forEach((x, i) => pcm.set(x, i * FRAME)); live.got = [];
          let id = 0; if (u.searchParams.get('words') === '1') { id = ++live.id; live.words.set(String(id), transcribe(nowhere, pcm, { pace: 10 }).catch(e => ({ error: e.message }))); }
          return send(200, { ...r, commit, id, secs: pcm.length / 16000 });
        }
        case 'GET api/live/*': { const k = u.searchParams.get('id'), w = live?.words.get(k); if (!w) return send(404, { error: 'not found' }); live.words.delete(k); return send(200, await w); }
        case 'GET api/state': return send(200, { speakers: store.speakers(), clips: store.clips() });
        case 'POST api/speakers': store.addSpeaker(json()); return send(200, { ok: true });
        case 'DELETE api/speakers/*': store.deleteSpeaker(p[2]); return send(200, { ok: true });
        case 'POST api/clips': {
          const meta = JSON.parse(decodeURIComponent(q.headers['x-meta'] || '%7B%7D'));
          return send(200, store.addClip(meta, new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1)))));
        }
        case 'DELETE api/clips/*': store.deleteClip(p[2]); return send(200, { ok: true });
        case 'PUT api/clips/*/segments': return send(200, store.setSegments(p[2], json().segments));
        case 'GET api/clips/*/wav': { const f = store.wav(p[2]); readWav(f); return s.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'no-store' }).end(fs.readFileSync(f)); }
      }
      send(404, { error: 'not found' });
    } catch (e) { if (!s.headersSent) send(e.status || (e.code === 'ENOENT' ? 404 : 500), { error: e.message }); }
  });
}
if (process.argv[1]?.endsWith('server.mjs') && !ready()) console.log('A model is missing. Run: bash fetch.sh   (and npm run fetch-model in browser/)');
if (process.argv[1]?.endsWith('server.mjs')) createServer().listen(8799, '127.0.0.1', () => console.log('Voice Lab: http://localhost:8799  (Ctrl+C stops it)'));
