// Nova's voice line: captions, the orb, yes/no, the address box, sheets, the microphone and her voice.
const $ = id => document.getElementById(id);
const said = $('said'), novaLine = $('nova'), body = document.body;

// ---------- height: the page sits right under the line, however many lines the caption needs ----------
// with the tabs down the side the shell fills the window: the page sits right of the sidebar and under the line
function reportHeight() {
  const side = body.dataset.tabs === 'side';
  const h = Math.ceil(side ? document.querySelector('.bar').getBoundingClientRect().bottom : $('chrome').getBoundingClientRect().height);
  document.documentElement.style.setProperty('--chrome-h', h + 'px');
  nova.send('height', { h, side: side ? Math.ceil($('tabs').getBoundingClientRect().width) : 0 });
  placeChibi();
}
const sizes = new ResizeObserver(reportHeight);
sizes.observe($('chrome')); sizes.observe($('line'));

// ---------- what the brain shows ----------
let listening = false, myName = 'Nova';
nova.get('local', ['name']).then(s => { myName = s.name || 'Nova'; showUi({}); });
nova.on('storage-changed', c => { if (c.name) { myName = c.name.newValue || 'Nova'; showUi({}); } });
function showUi(ui = {}) {
  const st = ui.state || 'idle';
  body.classList.toggle('working', st === 'working');
  body.classList.toggle('asking', st === 'confirm');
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
  if (c.kind === 'partial') { said.className = 'said live'; said.textContent = c.text; }
  else if (c.kind === 'heard') { said.className = 'said'; said.textContent = c.text; }
  else { novaLine.className = 'nova'; novaLine.textContent = c.text; }
});

$('orb').onclick = () => nova.send('toggle');
$('yes').onclick = () => nova.send('confirm', { ok: true });
$('no').onclick = () => nova.send('confirm', { ok: false });
$('back').onclick = () => nova.send('back');
$('fwd').onclick = () => nova.send('forward');
$('tasks').onclick = () => nova.send('panel');
$('reload').onclick = () => nova.send('reload');
$('caption').onclick = () => $('address').focus();
addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheets(); nova.send('stop'); } });

// ---------- address box: an address goes there, anything else is a request for Nova ----------
let pageUrl = '';
const hostOf = u => { try { return /^https?:/.test(u) ? new URL(u).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
$('addr').onsubmit = e => {
  e.preventDefault();
  const q = $('address').value.trim();
  if (q) nova.send('navigate', { text: q });
  $('address').value = '';
  $('address').blur();
};
$('address').onfocus = () => { $('address').value = /^https?:/.test(pageUrl) ? pageUrl : ''; $('address').select(); };
$('address').onblur = () => { $('address').value = ''; };
nova.on('focus-address', () => $('address').focus());

// ---------- tabs ----------
nova.on('tabs', ({ tabs, activeId, groups = {} }) => {
  const cur = tabs.find(t => t.id === activeId);
  pageUrl = cur?.url || '';
  // the lock is the truth: closed only for https (bad certificates never load), open and red for plain http
  const insecure = /^http:/.test(pageUrl);
  $('addr').classList.toggle('insecure', insecure);
  $('addr').title = insecure ? 'Not secure: this site does not encrypt what you send' : /^https:/.test(pageUrl) ? 'Connection is secure' : '';
  if (document.activeElement !== $('address')) $('address').placeholder = /^https?:/.test(pageUrl) ? pageUrl.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '') : 'Ask Nova, or type an address';
  $('back').disabled = !cur?.canBack;
  $('fwd').disabled = !cur?.canForward;
  // a group's chip goes before its first tab; a collapsed group shows only its chip (and its tab, if that one is open)
  const strip = [];
  let lastGroup = null;
  for (const t of tabs) {
    const g = groups[t.group];
    if (t.group && t.group !== lastGroup && g) strip.push(Object.assign(document.createElement('button'), {
      className: 'gchip' + (g.collapsed ? ' collapsed' : ''), textContent: g.name, title: g.collapsed ? 'Show this group' : 'Hide this group',
      ariaLabel: `${g.name} group, ${tabs.filter(x => x.group === t.group).length} tabs, ${g.collapsed ? 'collapsed' : 'expanded'}`, ariaExpanded: String(!g.collapsed),
      style: `--g:${g.color}`, onclick: () => nova.send('group-toggle', { id: t.group }) }));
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
    b.setAttribute('aria-selected', String(t.id === activeId));
    const icon = t.favicon ? Object.assign(document.createElement('img'), { src: t.favicon, alt: '' }) : Object.assign(document.createElement('span'), { className: 'dot' });
    icon.onerror = () => icon.replaceWith(Object.assign(document.createElement('span'), { className: 'dot' }));
    const name = /^https?:/.test(t.url) ? t.title || hostOf(t.url) : t.private ? 'Private tab' : 'New tab';
    const title = Object.assign(document.createElement('span'), { className: 't', textContent: name });
    // what a screen reader hears for this tab: its name plus whatever it's doing
    b.ariaLabel = [name, t.pinned && 'pinned', groups[t.group] && `in the ${groups[t.group].name} group`, t.busy && 'Nova is working here', (t.audible || t.muted) && (t.muted ? 'muted' : 'playing sound'), t.private && 'private', t.asleep && 'sleeping'].filter(Boolean).join(', ');
    const parts = [icon, title];
    if (t.audible || t.muted) parts.push(Object.assign(document.createElement('button'), { className: 'snd' + (t.muted ? ' muted' : ''), ariaLabel: t.muted ? 'Unmute tab' : 'Mute tab', title: t.muted ? 'Unmute tab' : 'Mute tab',
      innerHTML: `<svg viewBox="0 0 20 20"><path d="M4 8h3l4-3.5v11L7 12H4z"/>${t.muted ? '<path d="M14 8l4 4m0-4l-4 4"/>' : '<path d="M14 7.5a3.5 3.5 0 0 1 0 5M16 5.5a6.5 6.5 0 0 1 0 9"/>'}</svg>`,
      onclick: e => { e.stopPropagation(); nova.send('mute', { id: t.id }); } }));
    const x = Object.assign(document.createElement('button'), { className: 'x', textContent: '×', ariaLabel: 'Close tab', onclick: e => { e.stopPropagation(); nova.send('close', { id: t.id }); } });
    parts.push(x);
    b.append(...parts);
    b.onclick = () => nova.send('select', { id: t.id });
    b.onkeydown = e => e.key === 'Enter' && nova.send('select', { id: t.id });
    b.onauxclick = e => e.button === 1 && nova.send('close', { id: t.id });
    return b;
  }), Object.assign(document.createElement('button'), { className: 'newtab', textContent: '+', ariaLabel: 'New tab (Ctrl+T)', onclick: () => nova.send('newTab') }));
  if (!$('sheet-look').hidden) nova.wantView();
  placeChibi();
});

// ---------- chibi Nova: perched just past the last tab, gloves over the strip's edge; in the voice line when the tabs fill the strip ----------
function placeChibi() {
  const cb = $('chibi');
  if (body.dataset.tabs === 'side') { cb.classList.remove('in-line'); if (cb.parentElement !== $('chrome')) $('chrome').append(cb); return; }
  const strip = $('tabs').getBoundingClientRect(), nt = $('tabs').querySelector('.newtab');
  const x = Math.round((nt ? nt.getBoundingClientRect().right : strip.left + 12) + 10 - $('chrome').getBoundingClientRect().left);
  if (x + 58 <= strip.right - 150) {
    cb.classList.remove('in-line');
    if (cb.parentElement !== $('chrome')) $('chrome').append(cb);
    cb.style.setProperty('--cb-x', x + 'px');
  } else {
    cb.classList.add('in-line');
    if (cb.parentElement !== $('line')) $('line').insertBefore(cb, $('caption'));
  }
}
addEventListener('resize', placeChibi);

// ---------- chibi Nova's look: presets, parts and colours (stored as local `look`); the style sheet shows a live preview ----------
const rig = Chibi.mount($('chibi')), preview = Chibi.mount($('alook-preview'));
nova.on('cursor', p => rig.lookAt(p.x, p.y));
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
const STYLE_KEYS = ['theme', 'accent', 'tabLayout', 'avatar'];
let style = {};
// text on the accent: whichever of near-black or white contrasts more
function onAccent(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#0B0B0D' : '#FFFFFF';
}
function applyStyle(s) {
  style = { ...style, ...s };
  const wasSide = body.dataset.tabs === 'side';
  body.dataset.theme = ['street', 'day', 'classic'].includes(style.theme) ? style.theme : 'street';
  body.dataset.tabs = style.tabLayout === 'side' ? 'side' : 'top';
  if (/^#[0-9a-f]{6}$/i.test(style.accent || '')) { body.style.setProperty('--accent', style.accent); body.style.setProperty('--on-accent', onAccent(style.accent)); }
  else { body.style.removeProperty('--accent'); body.style.removeProperty('--on-accent'); }
  body.classList.toggle('no-avatar', style.avatar !== 'on'); // off by default until the real (Rive) art exists
  for (const seg of document.querySelectorAll('#sheet-style .seg')) for (const b of seg.children) b.setAttribute('aria-checked', String(b.dataset.v === body.dataset[seg.dataset.key === 'theme' ? 'theme' : 'tabs']));
  for (const b of $('swatches').children) b.setAttribute('aria-checked', String(b.dataset.c.toLowerCase() === (style.accent || '').toLowerCase()));
  $('avatar').checked = style.avatar === 'on';
  const css = getComputedStyle(body);
  $('accent-pick').value = css.getPropertyValue('--accent').trim() || '#D4FF2A';
  // the window buttons (minimise, close) sit on our strip: give them its colours
  nova.send('chrome-colors', { color: css.getPropertyValue(body.dataset.tabs === 'side' ? '--bar' : '--strip').trim(), symbol: css.getPropertyValue('--ink').trim(), height: body.dataset.tabs === 'side' ? 50 : 44 });
  if (wasSide !== (body.dataset.tabs === 'side')) reportHeight();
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
function openSheet(which) {
  closeSheets(false);
  $('scrim').hidden = false;
  $(`sheet-${which}`).hidden = false;
  nova.send('sheet', { open: true });
  if (which === 'look') nova.wantView();
  if (which === 'settings') loadSettings();
  $(`sheet-${which}`).querySelector('button, input, select')?.focus();
}
function closeSheets(tell = true) {
  const was = !$('scrim').hidden;
  for (const s of document.querySelectorAll('.sheet')) s.hidden = true;
  $('scrim').hidden = true;
  if (was && tell) nova.send('sheet', { open: false });
}
$('scrim').onclick = () => closeSheets();
$('look').onclick = () => ($('sheet-look').hidden ? openSheet('look') : closeSheets());
$('gear').onclick = () => ($('sheet-settings').hidden ? openSheet('settings') : closeSheets());
nova.on('open-sheet', openSheet);
$('open-dash').onclick = () => { closeSheets(); nova.send('dashboard'); };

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

// settings: the same keys the voice commands change
async function loadSettings() {
  const s = await nova.get('local', ['lang', 'narrate', 'tier', 'rate', 'name']);
  $('name').value = s.name || 'Nova';
  const { confirm } = await nova.get('session', ['confirm']);
  $('lang').value = s.lang || 'en-IN';
  $('confirm').checked = confirm !== 'off';
  $('narrate').checked = s.narrate !== 'off';
  for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-checked', String(b.dataset.tier === (s.tier || 'cheap')));
  $('rate').value = s.rate || 1;
  $('rate-out').textContent = `${(+$('rate').value).toFixed(1)}×`;
}
$('lang').onchange = e => nova.set('local', { lang: e.target.value });
$('name').onchange = e => { const n = e.target.value.trim().replace(/\b\w/g, c => c.toUpperCase()).slice(0, 24); if (n) nova.set('local', { name: n }); };
$('confirm').onchange = e => nova.set('session', { confirm: e.target.checked ? 'on' : 'off' });
$('narrate').onchange = e => nova.set('local', { narrate: e.target.checked ? 'on' : 'off' });
$('rate').oninput = e => { $('rate-out').textContent = `${(+e.target.value).toFixed(1)}×`; nova.set('local', { rate: e.target.value }); };
for (const b of document.querySelectorAll('.seg button')) b.onclick = () => { nova.set('local', { tier: b.dataset.tier }); loadSettings(); };
nova.on('storage-changed', () => { if (!$('sheet-settings').hidden) loadSettings(); });

// ---------- her voice ----------
let audio = null, playingId = null, userTalking = false;
nova.on('play', ({ id, audio: bytes, text, rate, lang }) => {
  playingId = id;
  body.classList.add('speaking');
  const done = () => { if (playingId === id) { playingId = null; body.classList.remove('speaking'); } nova.played(id); };
  if (bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    audio = new Audio(url);
    audio.playbackRate = rate;
    audio.volume = userTalking ? 0.35 : 1;
    audio.onended = audio.onerror = audio.onpause = () => { URL.revokeObjectURL(url); done(); };
    audio.onplaying = () => { audio.onplaying = null; nova.send('voice-start', { id, text }); }; // the ticker starts her words now
    audio.play().catch(done);
  } else {
    const u = new SpeechSynthesisUtterance(text); // no ElevenLabs key or no network: the system voice
    u.lang = lang; u.rate = rate;
    u.onstart = () => nova.send('voice-start', { id, text });
    u.onend = u.onerror = done;
    speechSynthesis.speak(u);
  }
});
nova.on('hush', () => { audio?.pause(); speechSynthesis.cancel(); body.classList.remove('speaking'); });

// ---------- her ears: mic → 16 kHz PCM → main (Speko streaming), only while someone is talking ----------
let mic = null;
nova.on('mic', on => (on ? startMic() : stopMic()));
async function startMic() {
  if (mic) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ctx = new AudioContext({ sampleRate: 16000 });
    await ctx.audioWorklet.addModule('mic-worklet.js');
    const node = new AudioWorkletNode(ctx, 'pcm');
    ctx.createMediaStreamSource(stream).connect(node);
    mic = { stream, ctx, node };
    // a simple voice detector: send speech (plus a little before it), tell main when it stops
    let floor = 0.01, talking = false, quiet = 0;
    const pre = [];
    node.port.onmessage = ({ data: { pcm, rms } }) => {
      const thresh = Math.max(0.018, floor * 2.8) * (playingId ? 1.8 : 1); // her own voice leaks a little even with echo cancelling
      document.documentElement.style.setProperty('--level', Math.min(1, rms * 9).toFixed(3));
      if (rms > thresh) {
        if (!talking) { console.log('speech start', rms.toFixed(3), thresh.toFixed(3)); talking = true; userTalking = true; if (audio) audio.volume = 0.35; for (const p of pre.splice(0)) nova.pcm(p); }
        quiet = 0;
        nova.pcm(pcm);
      } else if (talking) {
        nova.pcm(pcm);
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
function stopMic() {
  if (!mic) return;
  mic.stream.getTracks().forEach(t => t.stop());
  mic.ctx.close();
  mic = null;
  document.documentElement.style.setProperty('--level', 0);
}
