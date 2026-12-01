// Everyday browser features, each one a voice command away (background.js maps the words, agent.js the free wording):
// download folder, zoom (remembered per site, like Chrome), print, save as PDF, picture-in-picture, bookmarks, clearing data.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const STEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500]; // Chrome's zoom levels
const FOLDERS = { downloads: 'downloads', desktop: 'desktop', documents: 'documents', music: 'music', pictures: 'pictures', photos: 'pictures', videos: 'videos', movies: 'videos' };
const host = wc => { try { return new URL(wc.getURL()).hostname; } catch { return ''; } };
const safeName = s => String(s || 'page').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'page';

// what the user said arrives in lower case, and Linux folders care: /home/ravi/videos is found as /home/ravi/Videos
function realCase(p) {
  if (fs.existsSync(p)) return p;
  let at = path.parse(p).root;
  for (const part of p.slice(at.length).split(/[\\/]+/).filter(Boolean)) {
    let names = []; try { names = fs.readdirSync(at); } catch {}
    const hit = names.includes(part) ? part : names.find(n => n.toLowerCase() === part.toLowerCase());
    at = path.join(at, hit || part);
  }
  return at;
}

let store, save; // the browser's local storage area and its persist()
export function init(local, persist) { store = local; save = persist; }

export const downloadDir = () => (store?.downloadDir && fs.existsSync(store.downloadDir) ? store.downloadDir : process.env.NOVA_DOWNLOADS || app.getPath('downloads'));

// a tab keeps the zoom its site was given
export function applyZoom(wc) {
  const z = store?.zoom?.[host(wc)];
  wc.setZoomFactor(z ? z / 100 : 1);
}

export async function run(op, arg, wc) {
  switch (op) {
    case 'download_folder': {
      const a = String(arg || '').trim(), key = FOLDERS[a.toLowerCase().replace(/^(my|the) /, '').replace(/ folder$/, '')];
      const dir = key ? app.getPath(key) : path.isAbsolute(a) ? realCase(a) : '';
      if (!dir) return { ok: false, error: `I can save downloads to Downloads, Desktop, Documents, Music, Pictures or Videos, or a full folder path. "${a}" isn't one of them.` };
      if (!fs.existsSync(dir)) return { ok: false, error: `there is no folder ${dir}` };
      store.downloadDir = dir; save();
      return { ok: true, did: `downloads now go to ${key ? key[0].toUpperCase() + key.slice(1) : dir}` };
    }
    case 'zoom': {
      if (!wc) return { ok: false, error: 'no page to zoom' };
      const now = Math.round(wc.getZoomFactor() * 100), a = String(arg ?? '').toLowerCase();
      const to = a === 'in' ? STEPS.find(s => s > now) || 500 : a === 'out' ? [...STEPS].reverse().find(s => s < now) || 25
        : /^(reset|normal|100|default)$/.test(a) ? 100 : Math.min(500, Math.max(25, parseInt(a, 10) || now));
      wc.setZoomFactor(to / 100);
      const h = host(wc);
      if (h && wc.session?.isPersistent?.() !== false) { store.zoom = { ...store.zoom, [h]: to }; if (to === 100) delete store.zoom[h]; save(); }
      return { ok: true, did: `zoom ${to}%` };
    }
    case 'print': {
      if (!wc) return { ok: false, error: 'no page to print' };
      const printers = await wc.getPrintersAsync();
      const p = printers.find(x => x.isDefault) || printers[0];
      if (!p) return { ok: false, error: 'no printer is set up on this computer. I can save it as a PDF instead' };
      return new Promise(ok => wc.print({ silent: true, deviceName: p.name, printBackground: true }, (done, why) =>
        ok(done ? { ok: true, did: `sent to the printer ${p.displayName || p.name}` } : { ok: false, error: `printing failed: ${why}` })));
    }
    case 'printer': {
      const p = wc && (await wc.getPrintersAsync()).find(x => x.isDefault);
      return { ok: true, did: p ? p.displayName || p.name : '' };
    }
    case 'pdf': {
      if (!wc) return { ok: false, error: 'no page to save' };
      const data = await wc.printToPDF({ printBackground: true });
      let file = path.join(downloadDir(), safeName(wc.getTitle()) + '.pdf');
      for (let n = 1; fs.existsSync(file); n++) file = file.replace(/( \(\d+\))?\.pdf$/, ` (${n}).pdf`);
      fs.writeFileSync(file, data);
      return { ok: true, did: `saved as ${path.basename(file)} in ${path.basename(path.dirname(file))}` };
    }
    case 'pip': {
      if (!wc) return { ok: false, error: 'no page' };
      // userGesture: true, as if the user had clicked; Chrome allows picture-in-picture only then
      const r = await wc.executeJavaScript(`(async () => {
        if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return 'closed'; }
        const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        if (!v) return 'none';
        await v.requestPictureInPicture(); return 'open';
      })()`, true).catch(e => 'error: ' + e.message);
      return r === 'open' ? { ok: true, did: 'the video is in its own small window now' } : r === 'closed' ? { ok: true, did: 'the video is back in the page' }
        : { ok: false, error: r === 'none' ? 'there is no video on this page' : r };
    }
    case 'bookmark': {
      const url = wc?.getURL();
      if (!/^https?:/.test(url || '')) return { ok: false, error: 'only web pages can be bookmarked' };
      const all = (store.bookmarks || []).filter(b => b.url !== url);
      all.push({ title: wc.getTitle() || url, url, t: Date.now() });
      store.bookmarks = all; save();
      return { ok: true, did: `bookmarked ${wc.getTitle() || url}` };
    }
    case 'bookmarks':
      return { ok: true, did: 'listed bookmarks', text: (store.bookmarks || []).map(b => `${b.title} (${b.url})`).join('\n') || 'no bookmarks yet' };
    case 'find_bookmark': { // the best match for some words; the brain opens it
      const words = String(arg || '').toLowerCase().split(/\s+/).filter(w => w.length > 1 && !/^(my|the|bookmark|bookmarked|page|site|for|open)$/.test(w));
      const hit = (store.bookmarks || []).map(b => ({ b, n: words.filter(w => `${b.title} ${b.url}`.toLowerCase().includes(w)).length })).filter(x => x.n).sort((a, b) => b.n - a.n)[0]?.b;
      return hit ? { ok: true, did: hit.title, url: hit.url } : { ok: false, error: `no bookmark matches "${arg}"` };
    }
    case 'unbookmark': {
      const q = String(arg || '').trim().toLowerCase(), all = store.bookmarks || [], url = wc?.getURL(), bare = u => String(u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      const words = x => String(x || '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
      // the one named in full, else the one whose title has every word; several fit: ask which, rather than delete them all
      let hits = q ? all.filter(b => String(b.title || '').toLowerCase() === q || bare(b.url) === bare(q)) : all.filter(b => b.url === url);
      if (!hits.length && words(q).length) hits = all.filter(b => words(q).every(w => words(b.title).includes(w)));
      if (new Set(hits.map(b => b.url)).size > 1) return { ok: false, error: `${hits.length} bookmarks fit: ${hits.slice(0, 5).map(b => b.title || b.url).join(', ')}. Say the full name of the one to remove` };
      if (!hits.length) return { ok: false, error: 'no such bookmark' };
      store.bookmarks = all.filter(b => !hits.includes(b)); save();
      return { ok: true, did: `removed ${hits.length} bookmark${hits.length > 1 ? 's' : ''}` };
    }
    case 'clear_site': { // cookies, storage and cache for this site: it signs you out of it
      const url = wc?.getURL();
      if (!/^https?:/.test(url || '')) return { ok: false, error: 'no website open' };
      const origin = new URL(url).origin;
      await wc.session.clearStorageData({ origin });
      return { ok: true, did: `cleared cookies and saved data for ${new URL(url).hostname}; you are signed out there` };
    }
    case 'clear_history': {
      const since = arg === 'today' ? new Date().setHours(0, 0, 0, 0) : arg === 'hour' ? Date.now() - 3600e3 : 0;
      const before = (store.history || []).length;
      store.history = since ? (store.history || []).filter(h => h.t < since) : [];
      save();
      return { ok: true, did: `cleared ${before - store.history.length} pages from history` };
    }
    default:
      return { ok: false, error: `unknown browser feature ${op}` };
  }
}
