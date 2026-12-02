// Nova's voice line: captions, the orb, yes/no, the address box, sheets, the microphone and her voice.
const $ = id => document.getElementById(id);
// shortcuts are written the PC way; on a Mac they read as Mac keys (see asPcKey in platform.js)
const MAC = /^Mac/.test(navigator.platform);
const keyName = s => !MAC ? s : s.replace(/Ctrl\+H\b/g, 'Cmd+Y').replace(/Alt\+Left/g, 'Cmd+[').replace(/Ctrl\+Tab/g, '\u2303Tab').replace(/Ctrl(?=[+ ])/g, 'Cmd').replace(/Alt\+/g, 'Option+').replace(/Alt Shift/g, 'Option Shift');
if (MAC) {
  document.body.dataset.os = 'mac';
  for (const e of document.querySelectorAll('[title], [aria-label]')) for (const a of ['title', 'aria-label']) if (e.hasAttribute(a)) e.setAttribute(a, keyName(e.getAttribute(a)));
  $('nova').textContent = keyName($('nova').textContent);
}
const said = $('said'), novaLine = $('nova'), body = document.body;

// ---------- the page's spot: main puts the page view exactly over #hole, and a sidebar web app over #webhole ----------
const rectOf = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; };
function reportHeight() {
  nova.send('hole', { page: rectOf($('hole')), app: $('webhole').hidden || $('panel').hidden ? null : rectOf($('webhole')) });
  placeChibi();
}
const sizes = new ResizeObserver(reportHeight);
for (const id of ['hole', 'webhole', 'panel']) sizes.observe($(id));
addEventListener('resize', reportHeight);

// ---------- what the brain shows ----------
let listening = false, myName = 'Nova';
nova.get('local', ['name']).then(s => { myName = s.name || 'Nova'; showUi({}); });
nova.on('storage-changed', c => { if (c.name) { myName = c.name.newValue || 'Nova'; showUi({}); } });
function showUi(ui = {}) {
  const st = ui.state || 'idle';
  body.classList.toggle('working', st === 'working');
  body.classList.toggle('heard', st === 'heard'); // she has the request and is thinking about it
  body.classList.toggle('asking', st === 'confirm' || st === 'ask');
  body.classList.toggle('listening', listening);
  // the Yes/No live in the ticker now (main focuses it); this row is only the screen-reader live region
  if (st === 'heard') { said.className = 'said'; said.textContent = ui.text; novaLine.className = 'nova quiet'; novaLine.textContent = 'On it…'; return; }
  if (st === 'idle' && !ui.text) {
    novaLine.className = 'nova quiet';
    novaLine.textContent = listening ? `Listening. Start with “${myName},” then say what you want done.` : `Press Alt Shift A, then say “${myName},” and what you want done.`;
    return;
  }
  novaLine.className = 'nova';
  novaLine.textContent = ui.text || '';
}
nova.on('brain', m => {
  if (m.type === 'ui') showUi(m.ui);
  if (m.type === 'listen') { listening = m.on; $('orb').setAttribute('aria-pressed', String(m.on)); showUi(m.ui); }
});
// live words from the ears, before the brain has them
nova.on('caption', c => {
  if (c.kind === 'partial') return; // this is the screen readers' line: the finished sentence, once (the ticker shows the words as they come)
  if (c.kind === 'heard') { said.className = 'said'; said.textContent = c.text; }
  else { novaLine.className = 'nova'; novaLine.textContent = c.text; }
});

$('orb').onclick = () => nova.send('toggle');
$('yes').onclick = () => nova.send('confirm', { ok: true });
$('no').onclick = () => nova.send('confirm', { ok: false });
$('back').onclick = () => nova.send('back');
$('fwd').onclick = () => nova.send('forward');
$('reload').onclick = () => nova.send(body.classList.contains('loading') ? 'stopLoad' : 'reload');
// while a page loads the bar under the toolbar moves and Reload is Stop; while Nova works on a request, the bar moves too
const RELOAD = $('reload').innerHTML, RELOAD_NAME = $('reload').title;
function showLoading(on) {
  if (body.classList.contains('loading') === on) return;
  body.classList.toggle('loading', on);
  $('reload').innerHTML = on ? '<svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15"/></svg>' : RELOAD;
  $('reload').title = on ? 'Stop loading (Esc)' : RELOAD_NAME;
  $('reload').ariaLabel = on ? 'Stop loading' : 'Reload';
}
// Ctrl+click on a bookmark or history row
const newTabClick = (e, url) => (e.ctrlKey || e.metaKey) && (nova.send('open', { url, background: !e.shiftKey }), true);
$('caption').onclick = () => askNova();
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('find').hidden) return closeFind(); closeSheets(); nova.send('stop'); });

// ---------- address box: an address opens, anything else is a web search. Requests for Nova go in her panel's box ----------
let pageUrl = '', row0 = [], at = -1, typedText = '', suggestOff = false; // row0: the suggestions shown, at: the one picked with the arrows
const drafts = new Map(); // tab → what was typed there and not sent yet
const addr = $('address');
const hostOf = u => { try { return /^https?:/.test(u) ? new URL(u).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
const shownUrl = () => /^(https?|file|view-source|nova):/.test(pageUrl) ? pageUrl : '';
function showRows(items) {
  row0 = items; if (at >= items.length) at = -1;
  const r = addr.getBoundingClientRect();
  nova.send('suggest-show', { items, at, x: Math.round(r.x - 8), y: Math.round(r.bottom + 4), w: Math.round(r.width + 16) });
  addr.setAttribute('aria-expanded', String(items.length > 0));
  $('drop').replaceChildren(...items.map((x, i) => { const o = Object.assign(document.createElement('div'), { id: 'drop-' + i, textContent: `${x.title}, ${x.kind === 'history' ? 'visited before, ' : x.kind === 'bookmark' ? 'bookmark, ' : ''}${x.note}` }); o.setAttribute('role', 'option'); o.setAttribute('aria-selected', String(i === at)); return o; }));
  if (at >= 0) addr.setAttribute('aria-activedescendant', 'drop-' + at); else addr.removeAttribute('aria-activedescendant');
}
const hideRows = () => { at = -1; if (row0.length) showRows([]); };
function leaveAddress() { hideRows(); drafts.delete(shownTab); addr.value = ''; addr.blur(); }
function submitAddress(o = {}) {
  const text = addr.value.trim();
  if (text) nova.send('navigate', { text, typed: true, ...o });
  leaveAddress();
}
$('addr').onsubmit = e => { e.preventDefault(); submitAddress(); };
addr.onfocus = () => { if (!addr.value) addr.value = shownUrl(); typedText = addr.value; addr.select(); };
let pressed = false;
addr.onmousedown = () => { pressed = document.activeElement !== addr; };
addr.onmouseup = e => { if (pressed && addr.selectionStart === addr.selectionEnd) addr.select(); if (pressed) e.preventDefault(); pressed = false; }; // the first click picks the whole address, the next places the cursor
addr.oninput = e => { at = -1; typedText = addr.value; suggestOff = !!e.isComposing; nova.send('suggest', { q: suggestOff || !addr.value.trim() ? null : addr.value }); };
addr.addEventListener('compositionend', () => { suggestOff = false; typedText = addr.value; nova.send('suggest', { q: addr.value }); });
addr.onblur = () => {
  hideRows();
  if (addr.value && addr.value !== shownUrl()) drafts.set(shownTab, addr.value); else { drafts.delete(shownTab); addr.value = ''; } // half-typed words wait here for this tab
};
addr.onkeydown = e => {
  if (e.isComposing || e.keyCode === 229) return; // Enter and the arrows belong to the input method
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.altKey)) { e.preventDefault(); submitAddress(e.altKey ? { newTab: true } : { com: true }); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && row0.length) {
    e.preventDefault();
    at = e.key === 'ArrowDown' ? (at + 1) % row0.length : (at <= 0 ? row0.length : at) - 1;
    addr.value = at === 0 ? typedText : row0[at].text;
    showRows(row0);
  } else if (e.key === 'Escape' && (row0.length || addr.value !== shownUrl())) { // first the list, then the page's address; only then does Esc stop Nova
    e.stopPropagation();
    if (row0.length) { hideRows(); addr.value = typedText; } else { addr.value = typedText = shownUrl(); addr.select(); }
  }
};
nova.on('suggest', m => {
  if (m.pick != null) { const x = row0[m.pick]; if (!x) return; addr.value = x.text; return submitAddress(m.newTab ? { newTab: true } : {}); }
  if (document.activeElement === addr && (m.q == null || m.q === addr.value)) showRows(m.items);
});
nova.on('focus-address', () => { if (document.activeElement === addr) addr.select(); else addr.focus(); });
// typing to Nova: the box in her panel
$('ask-nova').onsubmit = e => { e.preventDefault(); const text = $('ask-nova-q').value.trim(); if (text) nova.send('say', { text }); $('ask-nova-q').value = ''; };
$('ask-nova-q').onkeydown = e => { if (e.isComposing && e.key === 'Enter') e.stopPropagation(); };

// ---------- tabs ----------
let shownTab = null;
nova.on('tabs', ({ tabs, activeId, groups = {} }) => {
  if (shownTab !== activeId && !$('find').hidden) { $('find').hidden = true; $('find-n').textContent = ''; reportHeight(); } // its matches were another page's
  if (shownTab !== activeId) { // each tab keeps what was being typed for it
    if (document.activeElement === addr) { hideRows(); if (addr.value && addr.value !== shownUrl()) drafts.set(shownTab, addr.value); else drafts.delete(shownTab); }
    addr.value = drafts.get(activeId) || '';
  }
  for (const id of drafts.keys()) if (!tabs.some(t => t.id === id)) drafts.delete(id);
  const fresh = shownTab !== activeId;
  shownTab = activeId;
  // the strip is rebuilt on every change: whoever is on it by keyboard stays where they were
  const on = $('tabs').contains(document.activeElement) ? document.activeElement : null;
  const held = on && { id: on.closest('.tab')?.dataset.id, part: ['x', 'snd', 'newtab'].find(c => on.classList.contains(c)), group: on.dataset.group };
  const cur = tabs.find(t => t.id === activeId);
  const wasUrl = shownUrl();
  pageUrl = cur?.start ? '' : cur?.shown || cur?.internal || cur?.url || '';
  if (document.activeElement === addr) { if (fresh ? !addr.value : addr.value === wasUrl && !row0.length) { addr.value = typedText = shownUrl(); addr.select(); } } // not over what is being typed
  showLoading(cur?.status === 'loading');
  body.classList.toggle('on-start', !!cur?.start);
  starState();
  // the lock is the truth: closed only for https (bad certificates never load), open and red for plain http
  const insecure = /^http:/.test(pageUrl);
  $('addr').classList.toggle('insecure', insecure);
  $('addr').title = insecure ? 'Not secure: this site does not encrypt what you send' : /^https:/.test(pageUrl) ? 'Connection is secure' : '';
  if (document.activeElement !== $('address')) $('address').placeholder = /^https?:/.test(pageUrl) ? pageUrl.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '') : cur?.internal && !cur.start ? cur.internal : 'Search the web, or type an address';
  $('popblock').hidden = !cur?.blocked;
  $('back').disabled = !cur?.canBack;
  $('fwd').disabled = !cur?.canForward;
  // a group's chip goes before its first tab; a collapsed group shows only its chip (and its tab, if that one is open)
  const strip = [];
  let lastGroup = null;
  for (const t of tabs) {
    const g = groups[t.group];
    if (t.group && t.group !== lastGroup && g) { strip.push(Object.assign(document.createElement('button'), {
      className: 'gchip' + (g.collapsed ? ' collapsed' : ''), textContent: g.name, title: g.collapsed ? 'Show this group' : 'Hide this group',
      ariaLabel: `${g.name} group, ${tabs.filter(x => x.group === t.group).length} tabs, ${g.collapsed ? 'collapsed' : 'expanded'}`, ariaExpanded: String(!g.collapsed),
      style: `--g:${g.color}`, onclick: () => nova.send('group-toggle', { id: t.group }) })); strip.at(-1).dataset.group = t.group; }
    lastGroup = t.group;
    if (!(g?.collapsed && t.id !== activeId)) strip.push(t);
  }
  $('tabs').replaceChildren(...strip.map(t => {
    if (t instanceof HTMLElement) return t;
    const b = document.createElement('div');
    b.className = 'tab' + (t.status === 'loading' ? ' loading' : '') + (t.busy ? ' busy' : '') + (t.private ? ' private' : '') + (t.asleep ? ' asleep' : '') + (t.pinned ? ' pinned' : '');
    if (groups[t.group]) { b.dataset.g = ''; b.style.setProperty('--g', groups[t.group].color); }
    b.setAttribute('role', 'tab');
    b.tabIndex = 0;
    b.dataset.id = t.id;
    b.setAttribute('aria-selected', String(t.id === activeId));
    const icon = t.status === 'loading' ? Object.assign(document.createElement('span'), { className: 'spin', style: `animation-delay:-${Math.round(performance.now() % 800)}ms` }) // the strip is rebuilt often: the ring keeps its place
      : t.favicon ? Object.assign(document.createElement('img'), { src: t.favicon, alt: '' }) : Object.assign(document.createElement('span'), { className: 'dot' });
    icon.onerror = () => icon.replaceWith(Object.assign(document.createElement('span'), { className: 'dot' }));
    const name = /^https?:/.test(t.url) ? t.title || hostOf(t.url) : t.private ? 'Private tab' : t.internal && !t.start ? t.title || t.internal : 'New tab';
    const title = Object.assign(document.createElement('span'), { className: 't', textContent: name });
    // what a screen reader hears for this tab: its name plus whatever it's doing
    b.ariaLabel = [name, t.status === 'loading' && 'loading', t.pinned && 'pinned', groups[t.group] && `in the ${groups[t.group].name} group`, t.busy && 'Nova is working here', (t.audible || t.muted) && (t.muted ? 'muted' : 'playing sound'), t.private && 'private', t.asleep && 'sleeping'].filter(Boolean).join(', ');
    const parts = [icon, title];
    if (t.audible || t.muted) parts.push(Object.assign(document.createElement('button'), { className: 'snd' + (t.muted ? ' muted' : ''), ariaLabel: t.muted ? 'Unmute tab' : 'Mute tab', title: t.muted ? 'Unmute tab' : 'Mute tab',
      innerHTML: `<svg viewBox="0 0 20 20"><path d="M4 8h3l4-3.5v11L7 12H4z"/>${t.muted ? '<path d="M14 8l4 4m0-4l-4 4"/>' : '<path d="M14 7.5a3.5 3.5 0 0 1 0 5M16 5.5a6.5 6.5 0 0 1 0 9"/>'}</svg>`,
      onclick: e => { e.stopPropagation(); nova.send('mute', { id: t.id }); } }));
    const x = Object.assign(document.createElement('button'), { className: 'x', textContent: '×', ariaLabel: 'Close tab', onclick: e => { e.stopPropagation(); nova.send('close', { id: t.id }); } });
    parts.push(x);
    b.append(...parts);
    b.onclick = () => nova.send('select', { id: t.id, mouse: true });
    b.onkeydown = e => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nova.send('select', { id: t.id }); } }; // not the keys of the buttons inside it
    b.onauxclick = e => e.button === 1 && nova.send('close', { id: t.id });
    b.oncontextmenu = e => { e.preventDefault(); nova.send('tab-menu', { id: t.id }); };
    return b;
  }), Object.assign(document.createElement('button'), { className: 'newtab', textContent: '+', ariaLabel: keyName('New tab (Ctrl+T)'), onclick: e => nova.send('newTab', { mouse: e.detail > 0 }) }),
  Object.assign(document.createElement('span'), { className: 'cb-slot' }));
  if (held) {
    const tab = held.id && $('tabs').querySelector(`.tab[data-id="${held.id}"]`);
    const at = held.group ? $('tabs').querySelector(`.gchip[data-group="${held.group}"]`) : tab ? (held.part && tab.querySelector('.' + held.part)) || tab
      : held.part === 'newtab' ? $('tabs').querySelector('.newtab') : $('tabs').querySelector('.tab[aria-selected=true]'); // its tab was closed
    at?.focus({ preventScroll: true });
  }
  if (!$('sheet-look').hidden) nova.wantView();
  if (mineList.length) fitMine();
  placeChibi();
});

// ---------- the user's own numbers on the strip (book.js works them out). Nothing to show: no room taken, the strip as it always was ----------
let mineList = [], mineW = 0;
function fitMine() {
  const box = $('mine'), side = body.dataset.tabs === 'side', show = mineList.length > 0;
  box.hidden = !show;
  // with many tabs, or a narrow window, only the numbers stay: tabs and "+" come first
  box.classList.toggle('tight', show && !side && (innerWidth - 150) / ($('tabs').querySelectorAll('.tab').length + 2 * mineList.length) < 96);
  const r = show ? box.getBoundingClientRect() : { width: 0, height: 0 };
  mineW = side ? 0 : Math.ceil(r.width ? r.width + 8 : 0);
  if (mineW) body.style.setProperty('--mine-w', mineW + 'px'); else body.style.removeProperty('--mine-w');
  if (side && r.height) body.style.setProperty('--mine-h', Math.ceil(r.height) + 'px'); else body.style.removeProperty('--mine-h');
}
nova.on('strip', list => {
  mineList = Array.isArray(list) ? list : [];
  const had = $('mine').contains(document.activeElement) && document.activeElement.dataset.kind;
  $('mine').replaceChildren(...mineList.map(c => {
    const b = Object.assign(document.createElement('button'), { title: `${c.name}. Press to open your page, Delete to hide`, ariaLabel: c.name, onclick: () => nova.send('me', { kind: c.kind }) });
    b.dataset.kind = c.kind; b.dataset.tone = c.tone; b.style.setProperty('--pct', (+c.pct || 0) + '%');
    b.append(Object.assign(document.createElement('small'), { textContent: c.label }), Object.assign(document.createElement('b'), { textContent: c.value }));
    if (c.of) b.append(Object.assign(document.createElement('small'), { textContent: `of ${c.of}` }));
    b.onkeydown = e => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); nova.send('strip-off', { kind: c.kind }); } };
    b.oncontextmenu = e => { e.preventDefault(); nova.send('strip-off', { kind: c.kind }); };
    return b;
  }));
  if (had) ($('mine').querySelector(`[data-kind="${had}"]`) || $('mine').firstChild || $('address')).focus();
  fitMine(); placeChibi();
});
addEventListener('resize', fitMine);

// ---------- chibi Nova: sits behind the strip over her slot (just past "+"); with side tabs, over the sidebar's brand ----------
function placeChibi() {
  const slot = $('tabs').querySelector('.cb-slot');
  if (body.dataset.tabs === 'side' || !slot) return;
  // too many tabs to shrink: the slot overflows the strip, so she sits at its end, before the window buttons (150 px; on a Mac they are on the left)
  const max = $('tabs').getBoundingClientRect().right - (MAC ? 12 : 150) - mineW - slot.offsetWidth;
  $('chibi').style.setProperty('--cb-x', Math.round(Math.min(slot.getBoundingClientRect().left, max)) + 'px');
}
addEventListener('resize', placeChibi);

// ---------- chibi Nova's look: presets, parts and colours (stored as local `look`); the style sheet shows a live preview ----------
const rig = Chibi.mount($('chibi')), preview = Chibi.mount($('alook-preview'), { mode: 'preview' });
addEventListener('keydown', () => rig.play('wake'), true);   // typing counts as being here; she wakes up
nova.on('cursor', p => rig.lookAt(p.x, p.y));
// she leaves for the page (guide.js): crouch, spring up, flip over the strip and dive behind the toolbar; main is told
// where she went over, so the page copy of her drops in at the same x. "back" = she climbs up onto the strip again.
nova.on('chibi', m => {
  if (m.cmd === 'out') {
    if (body.classList.contains('no-avatar')) return nova.send('chibi-out', { x: null });
    rig.play('out');
    setTimeout(() => { const r = $('chibi').getBoundingClientRect(); nova.send('chibi-out', { x: r.left + r.width * 85 / 290 + 12 }); }, 640);
  } else if (m.cmd === 'back' && (rig.mode === 'away' || rig.mode === 'out')) rig.play('intro');
  else if (m.cmd === 'dance' && Array.isArray(m.seq) && !['away', 'out', 'intro'].includes(rig.mode)) rig.play(m.seq); // a timeline from her chibi-animate skill
});
// her voice states go to the page copy of her too
new MutationObserver(() => nova.send('chibi-state', { cls: ['speaking', 'asking', 'listening', 'working'].filter(c => body.classList.contains(c)) }))
  .observe(body, { attributes: true, attributeFilter: ['class'] });
let novaLook = Chibi.clean();
function applyLook(l) {
  novaLook = rig.setLook(l); preview.setLook(novaLook);
  for (const row of document.querySelectorAll('[data-alook]')) for (const b of row.children) b.setAttribute('aria-checked', String(novaLook[row.dataset.alook] === b.dataset.v));
  for (const i of $('alook-colors').querySelectorAll('input')) i.value = novaLook.c[i.name];
}
const saveLook = l => nova.set('local', { look: l });
const chip = (text, attrs, onclick) => Object.assign(document.createElement('button'), { textContent: text, onclick }, attrs);
for (const name in Chibi.PRESETS) $('alook-presets').append(chip(name, {}, () => saveLook(Chibi.PRESETS[name])));
for (const row of document.querySelectorAll('[data-alook]')) for (const v of Chibi.OPTS[row.dataset.alook]) {
  const b = chip(Chibi.NAMES[v], {}, () => saveLook({ ...novaLook, [row.dataset.alook]: v }));
  b.setAttribute('role', 'radio'); b.dataset.v = v; row.append(b);
}
for (const k of ['hair', 'streak', 'eyes', 'skin', 'jacket']) {
  const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'color', name: k });
  i.onchange = () => saveLook({ ...novaLook, c: { ...novaLook.c, [k]: i.value } });
  l.append(Chibi.COLORS[k], i); $('alook-colors').append(l);
}
nova.get('local', ['look']).then(s => applyLook(s.look));
nova.on('storage-changed', c => { if (c.look) applyLook(c.look.newValue); });

// ---------- the browser's style: theme, accent colour, tab layout, avatar. Same keys the voice commands change ----------
const SWATCHES = { lime: '#D4FF2A', yellow: '#FFD400', orange: '#FF7A1A', red: '#FF4545', pink: '#FF3B8D', purple: '#A66BFF', blue: '#4D8BFF', cyan: '#2AD4FF', green: '#3DFF8B' };
const STYLE_KEYS = ['theme', 'accent', 'tabLayout', 'avatar', 'sidebar', 'bmbar', 'vibe', 'customTheme'];
let style = {};
// text on the accent: whichever of near-black or white contrasts more
function onAccent(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#0B0B0D' : '#FFFFFF';
}
// a theme Nova made (restyle-browser skill): CSS tokens over the chosen theme. Only --tokens with plain values; null clears it
let customSet = [];
function customTokens(node, tokens) {
  for (const k of customSet) node.style.removeProperty(k);
  customSet = Object.entries(tokens && typeof tokens === 'object' ? tokens : {}).filter(([k, v]) => /^--[a-z][a-z0-9-]{0,30}$/.test(k) && /^[^;{}<>]{1,120}$/.test(String(v))).map(([k, v]) => (node.style.setProperty(k, String(v)), k));
}
function applyStyle(s) {
  style = { ...style, ...s };
  const wasSide = body.dataset.tabs === 'side';
  body.dataset.theme = ['mono', 'street', 'day', 'classic'].includes(style.theme) ? style.theme : 'mono'; // Mono (black and white) unless the user chose a theme
  body.dataset.side = ['left', 'right', 'off'].includes(style.sidebar) ? style.sidebar : 'left';
  body.dataset.bm = ['on', 'newtab', 'off'].includes(style.bmbar) ? style.bmbar : 'on';
  body.classList.toggle('calm', style.vibe === 'calm');
  body.dataset.tabs = style.tabLayout === 'side' ? 'side' : 'top';
  if (/^#[0-9a-f]{6}$/i.test(style.accent || '')) { body.style.setProperty('--accent', style.accent); body.style.setProperty('--on-accent', onAccent(style.accent)); }
  else if (style.accent === 'ink') { body.style.setProperty('--accent', 'var(--ink)'); body.style.setProperty('--on-accent', 'var(--bar)'); } // Plain: the theme's own text colour, black or white
  else { body.style.removeProperty('--accent'); body.style.removeProperty('--on-accent'); }
  customTokens(body, style.customTheme); // her restyle-browser skill: tokens laid over the theme
  body.classList.toggle('no-avatar', style.avatar !== 'on'); // off by default until the real (Rive) art exists
  for (const seg of document.querySelectorAll('#sheet-style .seg')) for (const b of seg.children) b.setAttribute('aria-checked', String(b.dataset.v === body.dataset[seg.dataset.key === 'theme' ? 'theme' : 'tabs']));
  for (const b of $('swatches').children) b.setAttribute('aria-checked', String(b.dataset.c.toLowerCase() === (style.accent || '').toLowerCase()));
  $('avatar').checked = style.avatar === 'on';
  const css = getComputedStyle(body);
  $('accent-pick').value = /^#[0-9a-f]{6}$/i.test(css.getPropertyValue('--accent').trim()) ? css.getPropertyValue('--accent').trim() : '#ffffff';
  // the window buttons (minimise, close) sit on our strip: give them its colours
  nova.send('chrome-colors', { color: css.getPropertyValue(body.dataset.tabs === 'side' ? '--bar' : '--strip').trim(), symbol: css.getPropertyValue('--ink').trim(), height: 52 });
  fitMine();
  reportHeight();
  placeChibi();
}
for (const [name, c] of Object.entries(SWATCHES)) {
  const b = document.createElement('button');
  b.setAttribute('role', 'radio');
  b.ariaLabel = b.title = name[0].toUpperCase() + name.slice(1);
  b.dataset.c = c;
  b.style.setProperty('--c', c);
  b.onclick = () => nova.set('local', { accent: c });
  $('swatches').append(b);
}
for (const seg of document.querySelectorAll('#sheet-style .seg')) for (const b of seg.children) b.onclick = () => nova.set('local', { [seg.dataset.key]: b.dataset.v });
$('accent-pick').onchange = e => nova.set('local', { accent: e.target.value });
$('avatar').onchange = e => nova.set('local', { avatar: e.target.checked ? 'on' : 'off' });
$('paint').onclick = () => ($('sheet-style').hidden ? openSheet('style') : closeSheets());
nova.get('local', STYLE_KEYS).then(applyStyle);
nova.on('storage-changed', c => { const s = {}; for (const k of STYLE_KEYS) if (k in c) s[k] = c[k].newValue; if (Object.keys(s).length) applyStyle(s); });

// ---------- sheets ----------
let sheetFrom = null, asking = null; // asking: the question main.js is waiting on
function openSheet(which) {
  if (which === 'settings') return closeSheets(), nova.send('open', { url: 'nova://settings' }); // a page of its own now, not a sheet
  const from = document.activeElement;
  closeSheets(false);
  sheetFrom = from;
  $('scrim').hidden = false;
  $(`sheet-${which}`).hidden = false;
  nova.send('sheet', { open: true });
  if (which === 'look') nova.wantView();
  $(`sheet-${which}`).querySelector('button, input, select')?.focus();
}
function closeSheets(tell = true) {
  const was = !$('scrim').hidden;
  if (asking) { const id = asking; asking = null; $('ask-body').replaceChildren(); nova.send('prompt-answer', { id, value: null }); }
  for (const s of document.querySelectorAll('.sheet')) s.hidden = true;
  $('scrim').hidden = true;
  if (was && tell) { nova.send('sheet', { open: false }); sheetFrom?.focus?.(); } // back to the button that opened it
  sheetFrom = null;
}
$('scrim').onclick = () => closeSheets();
$('look').onclick = () => ($('sheet-look').hidden ? openSheet('look') : closeSheets());
$('gear').onclick = $('railgear').onclick = () => nova.send('open', { url: 'nova://settings' });
// account (account.js): main sends the status only to the shell and Novella's own pages
$('acct').onclick = () => nova.send('open', { url: 'nova://account', newTab: true });
nova.on('storage-changed', (c, area) => {
  if (area !== 'account' || !c.account) return;
  const a = c.account.newValue || {}, b = $('acct'), who = a.name || a.email || '';
  b.classList.toggle('in', !!a.signedIn);
  b.querySelector('span').textContent = a.signedIn ? (who.trim()[0] || '?').toUpperCase() : '';
  b.setAttribute('aria-label', a.signedIn ? `Account: signed in as ${who}` : 'Account: sign in');
  b.title = a.signedIn ? `Signed in as ${who}` : 'Sign in to your Novella account';
});
$('railskills').onclick = () => nova.send('open', { url: 'nova://skills' });
$('more-settings').onclick = e => { e.preventDefault(); closeSheets(); nova.send('open', { url: 'nova://settings#look' }); };
nova.on('open-sheet', openSheet);
const field = (label, o) => { const l = Object.assign(document.createElement('label'), { className: 'field' }), i = Object.assign(document.createElement('input'), { autocomplete: 'off', ...o }); l.append(Object.assign(document.createElement('span'), { textContent: label }), i); return [l, i]; };
let askValue = () => null;
nova.on('prompt', m => {
  if (m.close) { if (asking === m.close) { asking = null; $('ask-body').replaceChildren(); closeSheets(); } return; }
  closeSheets(false);
  $('ask-ok').textContent = 'OK';
  if (m.kind === 'login') {
    const [a, user] = field('Name', { type: 'text' }), [b, pass] = field('Password', { type: 'password' });
    $('ask-h').textContent = 'Sign in'; $('ask-p').textContent = `${m.host} asks for a name and password.` + (m.insecure ? '\nNot secure: this site does not encrypt what you send.' : '');
    $('ask-body').replaceChildren(a, b); $('ask-ok').textContent = 'Sign in';
    askValue = () => ({ user: user.value, pass: pass.value });
  } else if (m.kind === 'text') {
    const [a, text] = field('Your answer', { type: 'text', value: m.value });
    $('ask-h').textContent = `${m.host} asks`; $('ask-p').textContent = m.message; $('ask-body').replaceChildren(a);
    askValue = () => text.value;
  } else {
    let picked = m.sources[0]?.id; const g = Object.assign(document.createElement('div'), { className: 'picks' });
    g.append(...m.sources.map(s => { const b = Object.assign(document.createElement('button'), { type: 'button', ariaPressed: String(s.id === picked) }); b.append(Object.assign(document.createElement('img'), { src: s.thumb, alt: '' }), s.name);
      b.onclick = () => { picked = s.id; for (const x of g.children) x.ariaPressed = String(x === b); }; return b; }));
    $('ask-h').textContent = 'Share your screen'; $('ask-p').textContent = `${m.host} wants to see a screen or window. Pick which.`; $('ask-body').replaceChildren(g); $('ask-ok').textContent = 'Share';
    askValue = () => picked;
  }
  openSheet('ask');
  asking = m.id;
});
$('ask-form').onsubmit = e => { e.preventDefault(); const id = asking, value = askValue(); asking = null; $('ask-body').replaceChildren(); closeSheets(); nova.send('prompt-answer', { id, value }); };
$('ask-no').onclick = () => closeSheets();
$('popblock').onclick = () => nova.send('open-blocked');

// how this page looks
let view = { presets: [], hide: [] }, host = '';
nova.on('view', v => {
  view = v.view || { presets: [], hide: [] };
  host = v.host;
  $('look-host').textContent = host || 'this page';
  $('save-host').textContent = host || 'this site';
  $('save').checked = v.saved;
  for (const b of document.querySelectorAll('.presets button')) b.setAttribute('aria-pressed', String(view.presets.includes(b.dataset.p)));
  $('hidden-count').textContent = view.hide.length ? `${view.hide.length} part${view.hide.length > 1 ? 's' : ''} of this page ${view.hide.length > 1 ? 'are' : 'is'} hidden for you.` : '';
  $('look').classList.toggle('on', !!(view.presets.length || view.hide.length));
});
const look = v => nova.send('look', { view: { save: $('save').checked, ...v } });
for (const b of document.querySelectorAll('.presets button')) b.onclick = () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  look({ presets: on ? [...view.presets, b.dataset.p] : view.presets.filter(p => p !== b.dataset.p), style: on ? [b.dataset.p] : [] });
};
$('keep').onsubmit = e => { e.preventDefault(); const k = $('keep-what').value.trim(); if (k) look({ keep: k }); };
$('save').onchange = () => look({ style: [], unsave: !$('save').checked });
$('original').onclick = () => { $('save').checked = false; look({ style: ['original'] }); };

// ---------- her voice ----------
let audio = null, playingId = null, userTalking = false;
nova.on('play', ({ id, audio: bytes, text, rate, lang, align }) => {
  playingId = id;
  body.classList.add('speaking');
  const done = () => { if (playingId === id) { playingId = null; body.classList.remove('speaking'); } nova.played(id); };
  if (bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    audio = new Audio(url);
    audio.playbackRate = rate;
    audio.volume = userTalking ? 0.35 : 1;
    audio.onended = audio.onerror = audio.onpause = () => { URL.revokeObjectURL(url); done(); };
    const a = audio;
    audio.onplaying = () => { a.onplaying = null; nova.send('voice-start', { id, text }); rig.say(align, () => a.currentTime); }; // the ticker starts her words now; her mouth follows the audio clock
    audio.play().catch(done);
  } else {
    const u = new SpeechSynthesisUtterance(text); // no ElevenLabs key or no network: the system voice
    u.lang = lang; u.rate = rate;
    u.onstart = () => { nova.send('voice-start', { id, text }); rig.say(null); };   // no timings: her mouth just flaps
    u.onend = u.onerror = done;
    speechSynthesis.speak(u);
  }
});
const countVoices = () => nova.send('voices', { n: speechSynthesis.getVoices().length });
speechSynthesis.onvoiceschanged = countVoices; setTimeout(countVoices, 3000);
nova.on('hush', () => { audio?.pause(); speechSynthesis.cancel(); body.classList.remove('speaking'); });

// ---------- her ears: mic → 16 kHz PCM → main (Speko streaming), only while someone is talking ----------
let mic = null;
// push-to-talk (main decides): hold = only audio while Space is held goes out; release ends the sentence
let ptt = { hold: false, held: false };
nova.on('ptt', s => { const was = ptt.held; ptt = s; body.classList.toggle('ptt', !!s.held); if (was && !s.held) nova.utteranceEnd(); });
let pttKey = false;
const typesHere = e => { const el = e.composedPath?.()[0] || e.target; return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|image|file|color)$/i.test(el.type || ''))); };
addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return;
  if (!pttKey && (e.repeat || typesHere(e) || !nova.ptt(true))) return;
  pttKey = true; e.preventDefault(); e.stopImmediatePropagation();
}, true);
addEventListener('keyup', e => { if (e.code === 'Space' && pttKey) { pttKey = false; e.preventDefault(); nova.ptt(false); } }, true);
addEventListener('blur', () => { if (pttKey) { pttKey = false; nova.ptt(false); } });
nova.on('mic', on => (on ? startMic() : stopMic()));
let micWanted = false, micStarting = null;
async function startMic() {
  if (mic) return;
  micWanted = true;
  const turn = (micStarting = {});
  try {
    const { micDevice } = await nova.get('local', ['micDevice']); // picked on the welcome page; 'ideal' falls back to the default if it's unplugged
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: micDevice ? { ideal: micDevice } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const off = () => stream.getTracks().forEach(t => t.stop());
    if (!micWanted || micStarting !== turn) return off(); // turned off, or started again, while the microphone was opening
    const ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule('mic-worklet.js');
    if (!micWanted || micStarting !== turn) { ctx.close(); return off(); }
    const node = new AudioWorkletNode(ctx, 'pcm');
    ctx.createMediaStreamSource(stream).connect(node);
    mic = { stream, ctx, node };
    // a simple voice detector: send speech (plus a little before it), tell main when it stops
    let floor = 0.01, talking = false, quiet = 0, frames = 0, lowest = 1;
    const pre = [];
    node.port.onmessage = ({ data: { pcm, rms } }) => {
      nova.frame?.(pcm);
      const thresh = Math.max(0.018, floor * 2.8) * (playingId ? 1.8 : 1); // her own voice leaks a little even with echo cancelling
      document.documentElement.style.setProperty('--level', Math.min(1, rms * 9).toFixed(3));
      if (ptt.hold) { if (ptt.held) nova.pcm(pcm); return; } // push-to-talk: the key, not the voice detector, says when you talk
      if (rms > thresh) {
        if (!talking) { console.log('speech start', rms.toFixed(3), thresh.toFixed(3)); talking = true; userTalking = true; if (audio) audio.volume = 0.35; for (const p of pre.splice(0)) nova.pcm(p); }
        quiet = 0;
        nova.pcm(pcm);
        // 20 s without a break: speech has quiet moments in it, a fan doesn't. The quietest moment is the room's real noise
        lowest = Math.min(lowest, rms);
        if (++frames >= 200) { floor = Math.max(floor, lowest); talking = userTalking = false; if (audio) audio.volume = 1; nova.utteranceEnd(); frames = 0; lowest = 1; }
      } else if (talking) {
        nova.pcm(pcm);
        frames = 0; lowest = 1;
        if (++quiet >= 6) { // 0.6 s of quiet: the sentence is over
          talking = false; userTalking = false; quiet = 0;
          if (audio) audio.volume = 1;
          nova.utteranceEnd();
        }
      } else {
        floor = floor * 0.95 + rms * 0.05;
        pre.push(pcm); if (pre.length > 3) pre.shift();
      }
    };
  } catch (e) {
    novaLine.className = 'nova';
    novaLine.textContent = "I can't reach the microphone. Check that one is plugged in and allowed.";
  }
}
nova.on('storage-changed', c => { if (c.micDevice && mic) { stopMic(); startMic(); } });
function stopMic() {
  micWanted = false;
  if (!mic) return;
  userTalking = false; if (audio) audio.volume = 1;
  mic.stream.getTracks().forEach(t => t.stop());
  mic.ctx.close();
  mic = null;
  document.documentElement.style.setProperty('--level', 0);
}

// ---------- bookmarks: the bar under the toolbar and the star in the address box (stored by features.js as local `bookmarks`) ----------
let bookmarks = [];
const fav = u => { try { return `https://www.google.com/s2/favicons?sz=32&domain=${new URL(u).hostname}`; } catch { return ''; } };
const favEl = (u, title) => { const i = Object.assign(document.createElement('img'), { src: fav(u), alt: '' }); i.onerror = () => i.replaceWith(Object.assign(document.createElement('span'), { className: 'fi', textContent: (title || '?')[0].toUpperCase() })); return i; };
function drawBookmarks() {
  const bar = bookmarks.filter(b => !b.folder || b.folder === 'Bookmarks bar');
  $('bmbar').replaceChildren(...bar.slice(0, 40).map(b => {
    const a = Object.assign(document.createElement('button'), { className: 'bm', title: `${b.title}\n${b.url}` });
    a.append(favEl(b.url, b.title), Object.assign(document.createElement('span'), { textContent: b.title || hostOf(b.url) }));
    a.onclick = e => newTabClick(e, b.url) || nova.send('navigate', { text: b.url });
    a.onauxclick = e => e.button === 1 && nova.send('open', { url: b.url, background: !e.shiftKey });
    a.oncontextmenu = e => { e.preventDefault(); nova.send('link-menu', { url: b.url, removable: true }); };
    return a;
  }));
  if (!bar.length) $('bmbar').append(Object.assign(document.createElement('span'), { className: 'empty', textContent: 'Bookmarks you add with the star (or “Nova, bookmark this”) show up here.' }));
  starState();
  if (panelName === 'bookmarks') drawPanel();
}
function starState() { const on = bookmarks.some(b => b.url === pageUrl); $('star').setAttribute('aria-pressed', String(on)); $('star').hidden = !/^https?:/.test(pageUrl); $('star').ariaLabel = on ? 'Remove bookmark' : keyName('Bookmark this page (Ctrl+D)'); }
$('star').onclick = () => nova.send('bookmark');
nova.get('local', ['bookmarks']).then(s => { bookmarks = s.bookmarks || []; drawBookmarks(); });
nova.on('storage-changed', c => { if (c.bookmarks) { bookmarks = c.bookmarks.newValue || []; drawBookmarks(); } });

// ---------- the sidebar: Nova's errands, bookmarks, history, downloads, notes, and web apps that open in the panel ----------
let panelName = null, webApps = [], panelTimer = null;
const DEFAULT_APPS = [{ url: 'https://web.whatsapp.com/', title: 'WhatsApp' }, { url: 'https://music.youtube.com/', title: 'YouTube Music' }];
const TITLES = { nova: 'Nova', bookmarks: 'Bookmarks', history: 'History', downloads: 'Downloads', notes: 'Notes' };
const row = (u, title, small, onclick, removable) => {
  const r = Object.assign(document.createElement('button'), { className: 'prow', onclick });
  const d = document.createElement('div');
  d.append(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('small'), { textContent: small || '' }));
  if (u) { // a bookmark or a page in the history
    r.onclick = e => newTabClick(e, u) || onclick();
    r.onauxclick = e => e.button === 1 && nova.send('open', { url: u, background: !e.shiftKey });
    r.oncontextmenu = e => { e.preventDefault(); nova.send('link-menu', { url: u, removable: !!removable }); };
  }
  r.append(u ? favEl(u, title) : '', d);
  return r;
};
const when = t => { const d = new Date(t), now = new Date(); const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }); };
const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
let saveNote = null; // a note typed but not saved yet
const flushNote = () => { const f = saveNote; saveNote = null; f?.(); };
addEventListener('pagehide', flushNote);
// her panel with the cursor in its box, from anywhere (her caption, a key)
function askNova() { if (panelName !== 'nova') openPanel('nova'); $('ask-nova-q').focus(); }
nova.on('ask-nova', askNova);
async function drawPanel() {
  flushNote();
  const el = $('panel-body'), drawing = panelName;
  $('panel-title').textContent = TITLES[panelName] || webApps.find(a => a.url === panelName)?.title || '';
  for (const b of document.querySelectorAll('.rail [data-panel]')) b.classList.toggle('on', b.dataset.panel === panelName);
  for (const b of $('apps').children) b.classList.toggle('on', b.dataset.url === panelName);
  const web = /^https?:/.test(panelName || '');
  $('webhole').hidden = !web; el.hidden = web; $('panel').classList.toggle('wide', web);
  $('ask-nova').hidden = panelName !== 'nova';
  clearInterval(panelTimer);
  if (web) return reportHeight();
  const items = [];
  if (panelName === 'nova') {
    const tasks = (await nova.getTasks().catch(() => [])) || [];
    const live = t => !t.ended && ['working', 'queued'].includes(t.state);
    const run = tasks.filter(live), done = tasks.filter(t => !live(t)).slice(-8).reverse();
    items.push(Object.assign(document.createElement('p'), { className: 'pempty', textContent: listening ? `Listening. Say “${myName},” then what you want done.` : `Press Alt Shift A, or the round button, to talk to ${myName}.` }));
    if (run.length) items.push(Object.assign(document.createElement('div'), { className: 'pwhen', textContent: 'Now' }), ...run.map(t => { const r = row('', t.goal, t.step, () => t.tab && nova.switchTo(t.tab)); r.append(Object.assign(document.createElement('span'), { className: 'pill' + (t.state === 'queued' ? '' : ' run'), textContent: t.state === 'queued' ? 'Up next' : 'Working' })); return r; }));
    if (done.length) items.push(Object.assign(document.createElement('div'), { className: 'pwhen', textContent: 'Done' }), ...done.map(t => row('', t.goal, t.step)));
    if (!run.length && !done.length) items.push(Object.assign(document.createElement('p'), { className: 'pempty', textContent: 'Her errands show up here: what she is doing, what is next, and what she finished.' }));
    panelTimer = setInterval(() => panelName === 'nova' && !el.contains(document.activeElement) && drawPanel(), 3000);
  } else if (panelName === 'bookmarks') {
    if (!bookmarks.length) items.push(Object.assign(document.createElement('p'), { className: 'pempty', textContent: 'No bookmarks yet. Press the star in the address box, or say “Nova, bookmark this”.' }));
    const folders = [...new Set(bookmarks.map(b => b.folder || 'Bookmarks bar'))];
    for (const f of folders) {
      items.push(Object.assign(document.createElement('div'), { className: 'pwhen', textContent: f }));
      for (const b of bookmarks.filter(b => (b.folder || 'Bookmarks bar') === f)) items.push(row(b.url, b.title || hostOf(b.url), hostOf(b.url), () => nova.send('navigate', { text: b.url }), true));
    }
    items.push(Object.assign(document.createElement('button'), { className: 'pmore', textContent: 'Manage bookmarks', onclick: () => nova.send('open', { url: 'nova://bookmarks' }) }));
  } else if (panelName === 'history') {
    const { history = [] } = await nova.get('local', ['history']);
    let day = '';
    for (const h of history.slice(-120).reverse()) {
      const d = when(h.t); if (d !== day) items.push(Object.assign(document.createElement('div'), { className: 'pwhen', textContent: (day = d) }));
      items.push(row(h.url, h.title || hostOf(h.url), `${clock(h.t)} · ${hostOf(h.url)}`, () => nova.send('navigate', { text: h.url })));
    }
    if (!history.length) items.push(Object.assign(document.createElement('p'), { className: 'pempty', textContent: 'Pages you visit show up here. Private tabs are never kept.' }));
    items.push(Object.assign(document.createElement('button'), { className: 'pmore', textContent: 'All history', onclick: () => nova.send('open', { url: 'nova://history' }) }));
  } else if (panelName === 'downloads') {
    const { downloadList = [] } = await nova.get('local', ['downloadList']);
    for (const d of downloadList.slice().reverse().slice(0, 30)) items.push(row('', d.name, d.state === 'downloading' ? `${d.percent}%` : d.state === 'completed' ? `${d.size || ''} · ${when(d.t)}` : 'Failed', () => nova.send('download-open', { id: d.id })));
    if (!downloadList.length) items.push(Object.assign(document.createElement('p'), { className: 'pempty', textContent: 'Downloads go straight to your Downloads folder, and Nova tells you when they finish.' }));
    items.push(Object.assign(document.createElement('button'), { className: 'pmore', textContent: 'All downloads', onclick: () => nova.send('open', { url: 'nova://downloads' }) }));
    panelTimer = setInterval(() => panelName === 'downloads' && !el.contains(document.activeElement) && drawPanel(), 2000);
  } else if (panelName === 'notes') {
    const { noteText: notes = '' } = await nova.get('local', ['noteText']);
    const ta = Object.assign(document.createElement('textarea'), { className: 'notes', value: notes, placeholder: 'Jot anything here. It stays on this computer.', ariaLabel: 'Notes' });
    let t; ta.oninput = () => { clearTimeout(t); saveNote = () => { clearTimeout(t); nova.set('local', { noteText: ta.value }); }; t = setTimeout(flushNote, 400); };
    items.push(ta);
  }
  if (panelName !== drawing) return; // another panel was opened while this one was being fetched
  el.replaceChildren(...items);
  reportHeight();
}
function openPanel(name) {
  if (panelName === name && !$('panel').hidden) return closePanel();
  panelName = name; $('panel').hidden = false;
  if (body.dataset.side === 'off') nova.set('local', { sidebar: 'left' });
  nova.send('webapp', { url: /^https?:/.test(name) ? name : null });
  drawPanel();
}
function closePanel() { panelName = null; $('panel').hidden = true; clearInterval(panelTimer); nova.send('webapp', { url: null }); drawPanel(); }
for (const b of document.querySelectorAll('.rail [data-panel]')) b.onclick = () => openPanel(b.dataset.panel);
$('panel-x').onclick = closePanel;
$('dl').onclick = () => openPanel('downloads');
$('sidebtn').onclick = () => nova.set('local', { sidebar: body.dataset.side === 'off' ? 'left' : 'off' });
nova.on('open-panel', name => openPanel(name));
function drawApps() {
  $('apps').replaceChildren(...webApps.map(a => {
    const b = Object.assign(document.createElement('button'), { className: 'app', title: a.title, ariaLabel: a.title });
    b.dataset.url = a.url;
    b.append(favEl(a.url, a.title));
    b.onclick = () => openPanel(a.url);
    b.oncontextmenu = e => { e.preventDefault(); if (confirm(`Remove ${a.title} from the sidebar?`)) nova.set('local', { webApps: webApps.filter(x => x.url !== a.url) }); };
    return b;
  }));
}
$('addapp').onclick = () => { if (/^https?:/.test(pageUrl) && !webApps.some(a => a.url === pageUrl)) nova.set('local', { webApps: [...webApps, { url: pageUrl, title: $('address').placeholder.split('/')[0] }] }); };
nova.get('local', ['webApps']).then(s => { webApps = s.webApps || DEFAULT_APPS; drawApps(); });
nova.on('storage-changed', c => { if (c.webApps) { webApps = c.webApps.newValue || DEFAULT_APPS; drawApps(); } if (c.history && panelName === 'history') drawPanel(); if (c.downloadList && panelName === 'downloads') drawPanel(); });

// ---------- find on the page (Ctrl+F) ----------
function openFind() { $('find').hidden = false; $('find-q').focus(); $('find-q').select(); reportHeight(); if ($('find-q').value) nova.send('find', { q: $('find-q').value }); }
function closeFind() { $('find').hidden = true; nova.send('find', { q: '' }); reportHeight(); }
$('find').onsubmit = e => { e.preventDefault(); nova.send('find', { q: $('find-q').value, next: true, back: e.submitter === $('find-prev') }); };
$('find-q').oninput = () => nova.send('find', { q: $('find-q').value });
$('find-q').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); nova.send('find', { q: $('find-q').value, next: true, back: e.shiftKey }); } };
$('find-next').onclick = () => nova.send('find', { q: $('find-q').value, next: true });
$('find-prev').onclick = () => nova.send('find', { q: $('find-q').value, next: true, back: true });
$('find-x').onclick = closeFind;
nova.on('find', m => { if (m.step && !$('find').hidden && $('find-q').value) nova.send('find', { q: $('find-q').value, next: true, back: m.back }); else if (m.open) openFind(); if (m.result) $('find-n').textContent = m.result.matches ? `${m.result.active} of ${m.result.matches}` : $('find-q').value ? 'No matches' : ''; });

// ---------- the startup splash (not for tests, not in Calm, not with reduced motion) ----------
nova.on('setup', on => { body.classList.toggle('setup', on); }); // first run: the browser frame stays hidden until the walkthrough ends
nova.on('boot', ({ splash }) => {
  if (!splash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('splash').hidden = false; nova.send('sheet', { open: true });
  setTimeout(() => { $('splash').hidden = true; nova.send('sheet', { open: false }); rig.play('intro'); }, 1850);
});
