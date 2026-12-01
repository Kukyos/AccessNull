// The apps the user connects, over MCP (Model Context Protocol). Streamable HTTP only: no local commands, so an app can never run anything here.
// Speaks the 2026-07-28 version and falls back to the older handshake. Tokens stay in apps.bin (sealed like the saved logins) and in this file:
// the AI, the pages and the log get app names, tool names and results. What may run without a yes is decided in extension/rules.js (appLevel).
import crypto from 'node:crypto';
import http from 'node:http';
import { readSealed, writeSealed } from './safefile.js';
import { appLevel } from '../extension/rules.js';

const NEW = '2026-07-28', OLD = '2025-06-18', ME = { name: 'Novella', version: '1' };
const MAX = 2e6, WAIT = 30000;
const b64 = b => Buffer.from(b).toString('base64url');
// what a server calls a thing goes into the prompt and the questions: plain, short, one line
export const plain = (s, n = 200) => String(s ?? '').replace(/[\x00-\x1f​-‏‪-‮⁦-⁩]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim();
export const goodUrl = (u, lab) => { try { const x = new URL(u); return (x.protocol === 'https:' && !/^(localhost|.*\.local|.*\.internal|\[.*|[\d.]+)$/i.test(x.hostname) && !x.username && !x.password) || (lab && x.protocol === 'http:' && x.hostname === '127.0.0.1') ? x.href : ''; } catch { return ''; } };

export function make({ file, seal, open, canSeal = () => true, fetch = globalThis.fetch, openTab, catalog = [], lab = false, log = () => {}, changed = () => {} }) {
  let data = null, unreadable = false;
  const live = new Map(); // app id → { era, session, tools }: for this run only
  function load() {
    if (data) return data;
    const r = readSealed(file(), open); unreadable = r.unreadable;
    data = { apps: {}, calls: [], ...(r.data && typeof r.data === 'object' ? r.data : {}) };
    return data;
  }
  function save() {
    if (!canSeal()) throw new Error("This computer can't encrypt files, so I can't keep a connection to an app.");
    writeSealed(file(), seal(JSON.stringify(data)), { unreadable }); unreadable = false; changed();
  }
  const app = id => (Object.hasOwn(load().apps, id) ? data.apps[id] : null);

  // ---------- one request. The answer may be JSON or an event stream; it has a size and a time limit, and never follows a redirect with a token
  async function post(a, method, params, { init = false, notify = false } = {}) {
    const s = live.get(a.id) || {}, modern = s.era === 'new' && !init, id = notify ? undefined : 1 + Math.floor(Math.random() * 1e9);
    const body = { jsonrpc: '2.0', ...(id && { id }), method, params: modern ? { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': NEW, 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': ME } } : params };
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), WAIT);
    try {
      const res = await fetch(a.url, { method: 'POST', redirect: 'error', signal: ctl.signal, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
        ...(!init && { 'MCP-Protocol-Version': modern ? NEW : s.version || OLD }), ...(modern && { 'Mcp-Method': method, ...(params?.name && { 'Mcp-Name': /^[\x21-\x7e]+$/.test(params.name) ? params.name : `=?base64?${Buffer.from(params.name).toString('base64')}?=` }) }),
        ...(s.session && !modern && { 'Mcp-Session-Id': s.session }), ...(a.token && { Authorization: `Bearer ${a.token.access}` }) } });
      const text = notify ? (res.body?.cancel?.().catch(() => {}), '') : await read(res, id);
      let msg = null; try { msg = JSON.parse(text); } catch {}
      return { status: res.status, res, msg, text };
    } catch (e) { throw new Error(ctl.signal.aborted ? `${a.name} took too long to answer` : e.known ? e.message : `${a.name} could not be reached`); }
    finally { clearTimeout(timer); }
  }
  async function read(res, id) {
    const sse = /text\/event-stream/i.test(res.headers.get('content-type') || ''), dec = new TextDecoder(); let buf = '', size = 0;
    if (!res.body) return '';
    const big = () => Object.assign(new Error('that answer was too big'), { known: true });
    for await (const part of res.body) {
      if ((size += part.length) > MAX) throw big();
      buf += dec.decode(part, { stream: true });
      if (sse) for (let m; (m = /\r?\n\r?\n/.exec(buf));) { // an event: the one that answers this request ends it
        const ev = buf.slice(0, m.index); buf = buf.slice(m.index + m[0].length);
        const d = ev.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
        try { const j = JSON.parse(d); if (j.id === id && ('result' in j || 'error' in j)) { res.body.cancel?.().catch(() => {}); return d; } } catch {}
      }
    }
    if (!sse) return buf;
    return buf.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
  }
  // which version the server speaks: the new one is tried first, the older handshake second
  async function start(a) {
    if (live.get(a.id)?.era) return;
    live.set(a.id, { era: 'new' });
    const r = await post(a, 'tools/list', {});
    if (r.status === 401) throw Object.assign(new Error('sign-in'), { auth: r.res });
    if (r.status === 200 && r.msg?.result?.tools && (r.msg.result.resultType || !r.res.headers.get('mcp-session-id'))) { live.set(a.id, { era: 'new', first: r.msg.result }); return; }
    live.set(a.id, { era: 'old' });
    const i = await post(a, 'initialize', { protocolVersion: OLD, capabilities: {}, clientInfo: ME }, { init: true });
    if (i.status === 401) throw Object.assign(new Error('sign-in'), { auth: i.res });
    if (!i.msg?.result) { live.delete(a.id); throw new Error(`${a.name} did not answer like an MCP app`); }
    live.set(a.id, { era: 'old', session: i.res.headers.get('mcp-session-id') || '', version: plain(i.msg.result.protocolVersion, 20) || OLD });
    await post(a, 'notifications/initialized', undefined, { notify: true }).catch(() => {});
  }
  async function request(a, method, params, again = true) {
    try {
      await start(a);
      const r = await post(a, method, params);
      if (r.status === 401) throw Object.assign(new Error('sign-in'), { auth: r.res });
      if ((r.status === 404 || r.status === 400) && again && live.get(a.id)?.session) { live.delete(a.id); return request(a, method, params, false); } // the session ran out
      if (r.msg?.error) throw new Error(`${a.name} said: ${plain(r.msg.error.message, 160)}`);
      if (!r.msg?.result) throw new Error(`${a.name} answered with an error (${r.status})`);
      if (r.msg.result.resultType === 'input_required') throw new Error(`${a.name} wants something filled in on its own site first`);
      return r.msg.result;
    } catch (e) {
      if (!e.auth) throw e;
      live.delete(a.id);
      if (again && a.token?.refresh && await refresh(a).catch(() => false)) return request(a, method, params, false);
      throw Object.assign(new Error(`${a.name} needs you to sign in again, on your apps page`), { needsLogin: e.auth });
    }
  }
  async function tools(id) {
    const a = app(id); if (!a) throw new Error('that app is not connected');
    const s = live.get(id); if (s?.tools) return s.tools;
    const list = []; let cursor;
    for (let n = 0; n < 5; n++) {
      const r = await request(a, 'tools/list', cursor ? { cursor } : {});
      for (const t of [].concat(r.tools || [])) if (/^[\w.\-/]{1,128}$/.test(t?.name || '') && !/x-mcp-header/.test(JSON.stringify(t.inputSchema || {})) && list.length < 80) list.push({ name: t.name, about: plain(t.description, 260), schema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : {} });
      cursor = typeof r.nextCursor === 'string' && r.nextCursor; if (!cursor) break;
    }
    live.set(id, { ...live.get(id), tools: list });
    a.tools = list.map(t => ({ name: t.name, about: t.about })); save();
    return list;
  }
  async function call(id, name, args, { asked = false } = {}) {
    const a = app(id); if (!a) throw new Error('that app is not connected');
    if (!(await tools(id)).some(t => t.name === name)) throw new Error(`${a.name} has no tool called ${plain(name, 60)}`);
    const entry = { t: Date.now(), app: a.name, tool: name, asked, ok: false };
    data.calls = [...data.calls, entry].slice(-50);
    try {
      const r = await request(a, 'tools/call', { name, arguments: args && typeof args === 'object' && !Array.isArray(args) ? args : {} });
      entry.ok = !r.isError;
      const parts = [].concat(r.content || []).map(c => (c?.type === 'text' ? String(c.text) : c?.type === 'resource' && c.resource?.text ? String(c.resource.text) : c?.type ? `[${plain(c.type, 20)}]` : ''));
      if (!parts.join('').trim() && r.structuredContent) parts.push(JSON.stringify(r.structuredContent));
      const text = parts.join('\n').replace(/[\x00-\x08\x0b-\x1f​-‏‪-‮⁦-⁩]/g, '');
      return { ok: !r.isError, text: text.length > 6000 ? text.slice(0, 6000) + '… (cut)' : text };
    } finally { try { save(); } catch {} }
  }

  // ---------- signing in: OAuth 2.1 with PKCE, in a normal tab where the user types their own password
  const get = async u => { if (!goodUrl(u, lab)) return null; const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000); try { const r = await fetch(u, { redirect: 'error', signal: ctl.signal, headers: { Accept: 'application/json' } }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); } };
  async function discover(a, res) {
    const www = res?.headers.get('www-authenticate') || '', given = /resource_metadata="([^"]+)"/.exec(www)?.[1], U = new URL(a.url), p = U.pathname.replace(/\/$/, '');
    // the sign-in details must come from the app itself, not from wherever an answer points
    const prm = (given && new URL(given, a.url).origin === U.origin && await get(given)) || await get(`${U.origin}/.well-known/oauth-protected-resource${p}`) || await get(`${U.origin}/.well-known/oauth-protected-resource`);
    const issuer = [].concat(prm?.authorization_servers || [])[0] || U.origin, I = new URL(issuer), ip = I.pathname.replace(/\/$/, '');
    for (const u of [`${I.origin}/.well-known/oauth-authorization-server${ip}`, `${I.origin}/.well-known/openid-configuration${ip}`, `${I.origin}${ip}/.well-known/openid-configuration`]) {
      const m = await get(u);
      if (m?.authorization_endpoint && m.token_endpoint && String(m.issuer).replace(/\/$/, '') === String(issuer).replace(/\/$/, '') && [m.authorization_endpoint, m.token_endpoint].every(x => goodUrl(x, lab)))
        return { meta: m, resource: prm?.resource && new URL(prm.resource).origin === U.origin ? prm.resource : a.url, scope: /scope="([^"]+)"/.exec(www)?.[1] || [].concat(prm?.scopes_supported || []).join(' ') };
    }
    throw new Error(`${a.name} didn't say how to sign in`);
  }
  const form = async (u, o) => { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000); try { const r = await fetch(u, { method: 'POST', redirect: 'error', signal: ctl.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(o).toString() }); return r.ok ? await r.json() : null; } finally { clearTimeout(t); } };
  const keep = (a, t) => { a.token = { access: String(t.access_token), refresh: t.refresh_token ? String(t.refresh_token) : a.token?.refresh, till: Date.now() + (+t.expires_in || 3600) * 1000 }; };
  async function refresh(a) {
    const t = await form(a.oauth.token, { grant_type: 'refresh_token', refresh_token: a.token.refresh, client_id: a.oauth.client, resource: a.oauth.resource, ...(a.oauth.secret && { client_secret: a.oauth.secret }) });
    if (!t?.access_token) return false;
    keep(a, t); save(); return true;
  }
  let signing = null;
  async function signIn(a, res) {
    signing?.cancel(); // one at a time
    const { meta, resource, scope } = await discover(a, res), state = b64(crypto.randomBytes(24)), verifier = b64(crypto.randomBytes(48));
    if (meta.code_challenge_methods_supported && !meta.code_challenge_methods_supported.includes('S256')) throw new Error(`${a.name}'s sign-in is too old to be safe`);
    if (!meta.registration_endpoint || !goodUrl(meta.registration_endpoint, lab)) throw new Error(`${a.name} only lets in apps it already knows`);
    let done, fail; const code = new Promise((ok, no) => { done = ok; fail = no; }); code.catch(() => {});
    const server = http.createServer((q, r) => {
      const u = new URL(q.url, 'http://localhost');
      if (u.pathname !== '/callback' || u.searchParams.get('state') !== state) { r.writeHead(404); return r.end(); } // anything else that knocks is ignored, and the wait goes on
      const iss = u.searchParams.get('iss'), wrong = iss ? iss !== meta.issuer : meta.authorization_response_iss_parameter_supported === true;
      const ok = !wrong && u.searchParams.get('code');
      r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
      r.end(`<!doctype html><title>${ok ? 'Connected' : 'Not connected'}</title><body style="font:20px system-ui;margin:15vh auto;max-width:34ch"><h1>${ok ? 'Connected.' : 'Not connected.'}</h1><p>You can close this tab.</p>`);
      if (ok) done(u.searchParams.get('code')); else fail(new Error(wrong ? 'the sign-in answer came from the wrong place' : 'the sign-in was not allowed'));
    });
    await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
    const redirect = `http://localhost:${server.address().port}/callback`, timer = setTimeout(() => fail(new Error('the sign-in took too long')), 5 * 60000);
    signing = { cancel: () => fail(new Error('another sign-in was started')) };
    try {
      const ctl = new AbortController(), rt = setTimeout(() => ctl.abort(), 15000);
      const reg = await fetch(meta.registration_endpoint, { method: 'POST', redirect: 'error', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Novella', application_type: 'native', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) }).then(r => (r.ok ? r.json() : null)).catch(() => null).finally(() => clearTimeout(rt));
      if (!reg?.client_id) throw new Error(`${a.name} only lets in apps it has approved, and Novella isn't one yet`);
      const u = new URL(meta.authorization_endpoint);
      for (const [k, v] of Object.entries({ response_type: 'code', client_id: reg.client_id, redirect_uri: redirect, state, code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', resource, ...(scope && { scope }) })) u.searchParams.set(k, v);
      openTab(u.href);
      const c = await code;
      const t = await form(meta.token_endpoint, { grant_type: 'authorization_code', code: c, redirect_uri: redirect, client_id: reg.client_id, code_verifier: verifier, resource, ...(reg.client_secret && { client_secret: reg.client_secret }) });
      if (!t?.access_token) throw new Error(`${a.name} did not finish the sign-in`);
      a.oauth = { token: meta.token_endpoint, client: reg.client_id, secret: reg.client_secret || '', resource };
      keep(a, t);
    } finally { clearTimeout(timer); signing = null; server.close(); server.closeAllConnections?.(); }
  }
  // connect one from the shelf (id) or by address
  async function connect({ id, url }) {
    const c = catalog.find(x => x.id === id), address = goodUrl(c ? c.url : url, lab);
    if (!address) return { ok: false, text: 'An app needs an address that starts with https://' };
    const aid = c ? c.id : plain(new URL(address).hostname.replace(/^(mcp|www|api)\./, ''), 60).replace(/[^a-z0-9.-]/gi, '');
    const old = app(aid), a = { id: aid, name: c?.name || aid, url: address, since: Date.now(), tools: [], ...(old?.url === address && old) };
    live.delete(aid); load(); data.apps[aid] = a;
    try {
      try { await tools(aid); } catch (e) { if (!e.needsLogin) throw e; delete a.token; await signIn(a, e.needsLogin); live.delete(aid); await tools(aid); }
      save(); return { ok: true, text: `${a.name} is connected. It has ${a.tools.length} ${a.tools.length === 1 ? 'tool' : 'tools'}.` };
    } catch (e) {
      if (old) data.apps[aid] = old; else delete data.apps[aid];
      live.delete(aid); try { save(); } catch {}
      log('app', aid, e.message); return { ok: false, text: `Not connected: ${plain(e.message, 160)}.` };
    }
  }
  function disconnect(id) { if (!app(id)) return { ok: false, text: 'That app is not connected.' }; const n = data.apps[id].name; delete data.apps[id]; live.delete(id); save(); return { ok: true, text: `${n} is disconnected. Its key is gone from this computer.` }; }
  const list = () => Object.values(load().apps).map(a => ({ id: a.id, name: a.name, url: a.url, tools: a.tools || [] }));
  return { connect, disconnect, tools, call, list, app: id => { const a = app(id); return a && { id: a.id, name: a.name, url: a.url }; },
    view: () => ({ shelf: catalog.map(c => ({ ...c, connected: !!app(c.id) })), apps: list().map(a => ({ ...a, tools: a.tools.map(t => ({ ...t, asks: appLevel(t.name) !== 'free' })) })), calls: [...load().calls].reverse(), signing: !!signing }) };
}
