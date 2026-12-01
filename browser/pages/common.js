// Shared by Novella's own pages: the theme (from settings, live), and small helpers. `novella` comes from page-preload.cjs.
const N = window.novella;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
// shortcuts are written the PC way; on a Mac they read as Mac keys (see asPcKey in platform.js)
const MAC = /^Mac/.test(navigator.platform);
const keyName = s => !MAC ? s : s.replace(/Ctrl\+H\b/g, 'Cmd+Y').replace(/Alt\+Left/g, 'Cmd+[').replace(/Ctrl\+Tab/g, '\u2303Tab').replace(/Ctrl(?=[+ ])/g, 'Cmd').replace(/Alt\+/g, 'Option+').replace(/Alt Shift/g, 'Option Shift');
const THEMES = ['mono', 'street', 'day', 'classic'];
// text on the accent: whichever of near-black or white contrasts more (same rule as the toolbar)
function onAccent(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#0B0B0D' : '#FFFFFF';
}
const style = {};
// a theme Nova made (restyle-browser skill): CSS tokens over the chosen theme. Only --tokens with plain values; null clears it
let customSet = [];
function customTokens(node, tokens) {
  for (const k of customSet) node.style.removeProperty(k);
  customSet = Object.entries(tokens && typeof tokens === 'object' ? tokens : {}).filter(([k, v]) => /^--[a-z][a-z0-9-]{0,30}$/.test(k) && /^[^;{}<>]{1,120}$/.test(String(v))).map(([k, v]) => (node.style.setProperty(k, String(v)), k));
}
function applyTheme(s) {
  Object.assign(style, s);
  const h = document.documentElement;
  h.dataset.theme = THEMES.includes(style.theme) ? style.theme : 'mono';
  if (/^#[0-9a-f]{6}$/i.test(style.accent || '')) { h.style.setProperty('--accent', style.accent); h.style.setProperty('--on-accent', onAccent(style.accent)); }
  else if (style.accent === 'ink') { h.style.setProperty('--accent', 'var(--ink)'); h.style.setProperty('--on-accent', 'var(--bar)'); } // Plain: the theme's own text colour, black or white
  else { h.style.removeProperty('--accent'); h.style.removeProperty('--on-accent'); }
  customTokens(h, style.customTheme); // her restyle-browser skill: tokens laid over the theme
  h.classList.toggle('calm', style.vibe === 'calm');
  document.dispatchEvent(new CustomEvent('theme'));
}
const THEME_KEYS = ['theme', 'accent', 'vibe', 'customTheme'];
N.call('get', { keys: THEME_KEYS }).then(applyTheme);
N.onChange(c => { const s = {}; for (const k of THEME_KEYS) if (k in c) s[k] = c[k].newValue; if (Object.keys(s).length) applyTheme(s); });

// helpers
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (k === 'text') e.textContent = v;
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const fav = (u, title) => {
  const i = el('img', { class: 'fav', alt: '', src: `https://www.google.com/s2/favicons?sz=64&domain=${host(u)}` });
  i.onerror = () => i.replaceWith(el('span', { class: 'fav fi', text: (title || host(u) || '?')[0].toUpperCase() }));
  return i;
};
const dayOf = t => { const d = new Date(t), now = new Date(); const n = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }); };
const clockOf = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// Electron has no prompt(): a small dialog instead. Resolves to the text, or '' when cancelled.
const askText = label => new Promise(ok => {
  const input = el('input', { class: 'input', 'aria-label': label, style: 'width:100%' });
  const d = el('dialog', { class: 'card', 'aria-label': label, style: 'color:inherit;min-width:min(420px,80vw)' }, el('form', { method: 'dialog' }, el('h3', { text: label }), input,
    el('div', { style: 'display:flex;gap:8px;justify-content:flex-end;margin-top:14px' }, el('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: () => d.close('') }), el('button', { class: 'btn go', text: 'Add', value: 'ok' }))));
  d.onclose = () => { d.remove(); ok(d.returnValue === 'ok' ? input.value.trim() : ''); };
  document.body.append(d); d.showModal(); input.focus();
});
// yes or no, in a small dialog. Resolves to true only for the button that does it; Escape is a no
const askYes = (title, body, yes) => new Promise(ok => {
  const no = el('button', { class: 'btn', value: '', text: 'Cancel' });
  const d = el('dialog', { class: 'card', 'aria-label': title, style: 'color:inherit;max-width:min(440px,85vw)' }, el('form', { method: 'dialog' }, el('h3', { text: title }), el('p', { text: body }),
    el('div', { style: 'display:flex;gap:8px;justify-content:flex-end;margin-top:14px' }, no, el('button', { class: 'btn danger', value: 'ok', text: yes }))));
  d.onclose = () => { d.remove(); ok(d.returnValue === 'ok'); };
  document.body.append(d); d.showModal(); no.focus();
});
const get = keys => N.call('get', { keys });
const set = obj => N.call('set', { obj });
// a segmented choice bound to a setting: [['value', 'Label'], …]
function seg(key, opts, fallback, area = 'local') {
  const g = el('div', { class: 'seg', role: 'radiogroup' });
  const draw = v => { for (const b of g.children) b.setAttribute('aria-checked', String(b.dataset.v === (v ?? fallback))); };
  for (const [v, label] of opts) {
    const b = el('button', { role: 'radio', 'data-v': v, text: label });
    b.onclick = () => { N.call('set', { area, obj: { [key]: v } }); draw(v); };
    g.append(b);
  }
  N.call('get', { area, keys: [key] }).then(s => draw(s[key]));
  N.onChange(c => key in c && draw(c[key].newValue));
  return g;
}
// wallpapers: CSS-drawn presets, or the user's own picture
const WALLS = {
  plain: { name: 'Plain', css: 'var(--wall)' },
  glow: { name: 'Glow', css: 'radial-gradient(circle at 75% 25%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 55%), var(--wall)' },
  burst: { name: 'Sunburst', css: 'repeating-conic-gradient(from 0deg at 75% 25%, color-mix(in srgb, var(--accent) 12%, transparent) 0 4deg, transparent 4deg 13deg), radial-gradient(circle at 75% 25%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 60%), var(--wall)', spin: true },
  dots: { name: 'Halftone', css: 'radial-gradient(color-mix(in srgb, var(--ink) 14%, transparent) 1.4px, transparent 2px) 0 0 / 12px 12px, var(--wall)' },
  dusk: { name: 'Dusk', css: 'linear-gradient(160deg, #1B1040, #3A1550 45%, #C2456B 80%, #F09A5B)' },
  sea: { name: 'Deep sea', css: 'linear-gradient(170deg, #031424, #0A3A55 55%, #1B7F8C)' },
  grid: { name: 'Grid', css: 'linear-gradient(color-mix(in srgb, var(--ink) 8%, transparent) 1px, transparent 1px) 0 0 / 40px 40px, linear-gradient(90deg, color-mix(in srgb, var(--ink) 8%, transparent) 1px, transparent 1px) 0 0 / 40px 40px, var(--wall)' },
  paper: { name: 'Paper', css: 'linear-gradient(#F3EFE4, #E7E1D2)' },
};
function wallCss(s) { return s.wallpaper === 'custom' && s.wallImage ? `center / cover no-repeat url("${s.wallImage}")` : (WALLS[s.wallpaper] || WALLS[defaultWall()]).css; }
const defaultWall = () => ({ street: 'burst', day: 'dots', classic: 'glow' }[document.documentElement.dataset.theme] || 'plain');

// ---------- calibrated hearing: the state, and the way to nova://calibrate ----------
function hearingWidget() {
  const box = el('div'), status = el('p', { class: 'vid-status' }), acts = el('div', { class: 'vid-acts' });
  async function draw() {
    const s = await N.call('cal-info');
    status.textContent = s.on ? `On: only you reach Nova. ${s.ignored ? `${s.ignored} other voice${s.ignored === 1 ? '' : 's'} ignored since she started.` : ''}` : s.have ? 'Calibrated, but off.' : 'Not calibrated yet.';
    acts.replaceChildren(el('button', { class: 'btn go', text: s.have ? 'Calibrate again, or try it' : 'Calibrate my voice', onclick: () => N.call('open', { url: 'nova://calibrate' }) }),
      s.have ? el('button', { class: 'btn', text: s.on ? 'Turn off' : 'Turn on', onclick: () => set({ hearing: s.on ? 'off' : 'on' }) }) : '');
  }
  N.onChange(c => c.hearing && draw());
  box.append(status, acts); draw();
  return box;
}
// ---------- Voice ID: enrol by reading three sentences; then only that voice reaches Nova (shared by Settings and the walkthrough) ----------
const ENROL_LINES = ['Nova, open my email and read me the newest message.', 'Find me the cheapest bus to Chennai for tomorrow night.', 'Play some quiet music while I finish this assignment.'];
function voiceIdWidget() {
  const box = el('div', { class: 'vid' }), status = el('p', { class: 'vid-status' }), lines = el('ol', { class: 'vid-lines' }), acts = el('div', { class: 'vid-acts' });
  let enrolling = false;
  async function draw(e) {
    const s = await N.call('voiceid-status'), l = await get(['voiceIdOn', 'voiceIdStrict']);
    if (!s.available) { status.textContent = 'The voice model isn\'t installed (npm run fetch-model in nova).'; acts.replaceChildren(); return; }
    if (enrolling) {
      const n = e?.takes || 0;
      status.textContent = e?.tooShort ? 'That was a bit short. Read the whole sentence, then pause.' : `Read sentence ${n + 1} out loud, then pause. (${n} of 3 done)`;
      lines.replaceChildren(...ENROL_LINES.map((t, i) => el('li', { class: i < n ? 'done' : i === n ? 'now' : '', text: t })));
      acts.replaceChildren(el('button', { class: 'btn', text: 'Cancel', onclick: () => { enrolling = false; N.call('voiceid-cancel'); } }));
      return;
    }
    lines.replaceChildren();
    status.textContent = e?.failed ? e.failed : s.calibrated ? 'Calibrated hearing is on, and does this job instead.' : !s.enrolled ? 'Not set up. Nova hears anyone who says her name.'
      : s.on ? `On: only your voice reaches Nova. ${s.ignored ? `${s.ignored} other voice${s.ignored === 1 ? '' : 's'} ignored since she started.` : ''}` : 'Your voice is saved, but voice ID is off.';
    acts.replaceChildren(
      el('button', { class: 'btn go', text: s.enrolled ? 'Record my voice again' : 'Set up my voice', onclick: async () => { const r = await N.call('voiceid-start'); if (r.ok) { enrolling = true; draw({ takes: 0 }); } else status.textContent = r.error; } }),
      s.enrolled ? el('button', { class: 'btn', text: s.on ? 'Turn off' : 'Turn on', onclick: () => set({ voiceIdOn: s.on ? 'off' : 'on' }) }) : '', // '' adds nothing; null would print "null"
      s.enrolled ? el('button', { class: 'btn danger', text: 'Forget my voice', onclick: () => N.call('voiceid-clear') }) : '');
    if (s.enrolled) {
      const modes = seg('voiceIdStrict', [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['strict', 'Strict']], 'normal');
      modes.addEventListener('click', () => set({ voiceIdGate: null })); // a mode replaces the exact gate
      acts.append(el('div', { style: 'margin-top:10px;width:100%' }, el('span', { class: 'muted', text: 'How strict: ' }), modes), gateSlider(s));
    }
  }
  // advanced: the exact pass mark, and what the last thing she heard scored against it (for tuning)
  function gateSlider(s) {
    const val = el('output', { text: s.gate.toFixed(2) }), r = el('input', { type: 'range', min: '0.30', max: '0.95', step: '0.01', value: String(s.gate), 'aria-label': 'Voice ID gate', style: 'flex:1;min-width:160px' });
    r.oninput = () => { val.textContent = (+r.value).toFixed(2); };
    r.onchange = () => set({ voiceIdGate: +r.value });
    return el('details', { class: 'vid-adv', style: 'margin-top:12px;width:100%', open: s.custom },
      el('summary', { text: `Advanced: exact gate${s.custom ? ' (custom)' : ''}` }),
      el('p', { class: 'muted', style: 'margin:8px 0', text: `A voice passes when it scores at least this much against yours (0 to 1). Higher is stricter. Under ${s.judgeSecs} s of speech, the gate is ${s.ease} lower. Picking a mode above resets it.` }),
      el('div', { style: 'display:flex;align-items:center;gap:12px' }, r, val),
      lastLine);
  }
  const lastLine = el('p', { class: 'vid-last', style: 'margin:10px 0 0;font-variant-numeric:tabular-nums' });
  const showLast = e => { lastLine.textContent = e ? `Last heard: scored ${e.score.toFixed(3)} against a gate of ${e.thr.toFixed(2)} (${e.secs} s of speech): ${e.ok ? 'passed, your voice' : 'blocked, not you'}.` : 'Last heard: nothing yet. Say something to Nova and the score shows here.'; };
  N.call('get', { area: 'session', keys: ['voiceIdLast'] }).then(x => showLast(x?.voiceIdLast));
  N.onChange((c, area) => { if (area === 'session' && c.voiceIdLast) showLast(c.voiceIdLast.newValue); });
  N.onChange((c, area) => { if (area === 'session' && c.voiceEnrol) { const e = c.voiceEnrol.newValue || {}; if (e.done) enrolling = false; draw(e); } else if (c.voicePrint || c.voiceIdOn || c.hearing || c.voiceIdGate || c.voiceIdStrict) draw(); });
  box.append(status, lines, acts);
  draw();
  return box;
}
