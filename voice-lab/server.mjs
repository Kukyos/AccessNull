// node server.mjs → http://localhost:8799. Only this computer can reach it: bound to 127.0.0.1, and other sites' requests are refused.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { LAB, openStore, readWav } from './store.mjs';
const FILES = { '/': ['record.html', 'text/html'], '/mic-worklet.js': ['../browser/mic-worklet.js', 'text/javascript'], '/prompts.mjs': ['prompts.mjs', 'text/javascript'] };
export function createServer(store = openStore(), port = 8799) {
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
if (process.argv[1]?.endsWith('server.mjs')) createServer().listen(8799, '127.0.0.1', () => console.log('Voice Lab: http://localhost:8799  (Ctrl+C stops it)'));
