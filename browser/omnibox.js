// What the address bar does with what was typed: an address opens, anything else is a web search. Never Nova.
// Pure, so omnibox.test.mjs can check it without a window.
const CC = new Set(('ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz ' +
  'de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ga gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz ' +
  'la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw ' +
  'sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st su sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug uk us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw').split(' '));
// longer endings that are file types, not sites: "report.pdf" is a search
const FILES = /^(txt|pdf|html?|php|aspx?|jsp|json|jsonc|xml|yml|yaml|toml|csv|docx?|xlsx?|pptx?|png|jpe?g|gif|svg|webp|mp3|mp4|avi|mkv|exe|msi|dll|css|scss|jsx|tsx|cpp|hpp|ini|log|bak|rar|gz|tar|ipynb|sql|lua)$/i;
const realEnd = tld => /^xn--[a-z0-9-]+$/i.test(tld) || (/^[a-z]+$/i.test(tld) ? (tld.length === 2 ? CC.has(tld.toLowerCase()) : tld.length > 2 && !FILES.test(tld)) : /^[\p{L}\p{M}]{2,}$/u.test(tld));
const LABEL = /^[\p{L}\p{M}\p{N}_](?:[\p{L}\p{M}\p{N}_-]*[\p{L}\p{M}\p{N}_])?$/u;
const isIp = h => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) && h.split('.').every(n => +n < 256);
const can = u => { try { new URL(u); return true; } catch { return false; } };

// { url } to open, { search } to search for, or null for nothing
export function parse(text) {
  const q = String(text || '').trim();
  if (!q) return null;
  if (q[0] === '?') return q.slice(1).trim() ? { search: q.slice(1).trim() } : null;
  if (/^nova:\/\//i.test(q)) return { url: q };
  if (/^(view-source:)?https?:\/\/\S/i.test(q)) return can(q.replace(/^view-source:/i, '')) ? { url: q } : { search: q };
  if (/^file:\/\/\S/i.test(q)) return can(q) ? { url: q } : { search: q };
  if (/^about:blank$/i.test(q)) return { url: 'about:blank' };
  const view = /^view-source:/i.test(q), bare = q.replace(/^view-source:/i, '');
  const m = /^([^\s/?#:@]+|\[[0-9a-f:.]+\])(:\d{1,5})?([/?#].*)?$/iu.exec(bare);
  if (!m) return { search: q };
  const [, host, port = '', rest = ''] = m, labels = host.split('.');
  if (/\s/.test(rest) && rest[0] !== '/') return { search: q };
  const local = /^localhost$/i.test(host) || isIp(host) || host[0] === '[', single = LABEL.test(host) && !port && rest.startsWith('/') && !/\s/.test(rest); // "router/" is a machine on this network
  const site = labels.length > 1 && labels.every(l => LABEL.test(l)) && realEnd(labels.at(-1)) && !/\s/.test(rest);
  if (!local && !site && !single) return { search: q };
  if (local && /\s/.test(rest)) return { search: q };
  const url = (site && !local ? 'https://' : 'http://') + host + port + rest;
  return can(url) ? { url: (view ? 'view-source:' : '') + url } : { search: q };
}
// Ctrl+Enter: "wikipedia" is www.wikipedia.com
export const dotCom = text => { const q = String(text || '').trim(); return /^[\w-]+$/.test(q) ? `https://www.${q}.com/` : q; };

const bare = u => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
// what drops down under the box: what Enter will do, then pages the user has been to or saved. Nothing leaves the computer.
export function suggest(text, { history = [], bookmarks = [], engine = 'Google' } = {}, max = 7) {
  const q = String(text || '').trim(), go = parse(q);
  if (!go) return [];
  const first = go.search ? { kind: 'search', text: q, title: go.search, note: `Search ${engine}` } : { kind: 'url', text: q, title: bare(go.url), note: 'Open this address' };
  const words = q.toLowerCase().replace(/^\?/, '').replace(/^https?:\/\/(www\.)?/, '').split(/\s+/).filter(Boolean), seen = new Map();
  const add = (x, saved, i, n) => {
    const b = bare(x.url).toLowerCase(), hay = `${b} ${String(x.title || '').toLowerCase()}`;
    if (!/^https?:/i.test(x.url) || !words.every(w => hay.includes(w))) return;
    const s = (b.startsWith(words[0]) ? 6 : 0) + (b.split('/')[0].includes(words[0]) ? 3 : 0) + (saved ? 3 : 0) + (b.includes('/') ? 0 : 2) + (n ? i / n : 0);
    const had = seen.get(b);
    if (had) { had.s += saved ? 3 : 0.4; had.t ||= x.title; had.saved ||= saved; } else seen.set(b, { s, url: x.url, t: x.title, saved });
  };
  bookmarks.forEach(b => add(b, true, 0, 0));
  history.forEach((h, i) => add(h, false, i, history.length));
  const own = go.url ? bare(go.url).toLowerCase() : null;
  return [first, ...[...seen.entries()].filter(([b]) => b !== own).map(([, v]) => v).sort((a, b) => b.s - a.s).slice(0, max - 1).map(v => ({ kind: v.saved ? 'bookmark' : 'history', text: v.url, title: v.t || bare(v.url), note: bare(v.url) }))];
}
