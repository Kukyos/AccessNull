// The transcript ticker. Your words appear as the recogniser hears them; Nova's appear word by word at the moment
// she says each one (ElevenLabs timestamps), so the line rolls at her speaking pace and never runs ahead of the voice.
// Hover pauses it; the system's "reduce motion" makes it jump instead of glide. It hides itself 5 s after the talking stops.
const $ = id => document.getElementById(id);
const body = document.body, strip = $('strip'), lane = $('lane');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const HOLD = 5000, H = 54;
let open = false, last = 0, hovering = false, asking = false, offset = 0;
let you = null; // the utterance being heard right now
const queued = new Map(); // speech id -> { text, words } until her voice actually starts
let voice = null; // { span, words, i, t0 } while she is talking

function seg(cls) {
  const s = document.createElement('span');
  s.className = cls;
  strip.append(s);
  return s;
}
function wake() {
  last = Date.now();
  if (open) return;
  open = true;
  nova.send('ticker', { show: true, h: H });
  requestAnimationFrame(() => body.classList.add('open'));
}

// ---------- what was heard ----------
nova.on('ticker', m => {
  if (m.kind === 'caption') {
    if (m.kind2 === 'partial' || m.kind2 === 'heard') {
      if (!m.text) return;
      if (!you) you = seg('you');
      you.textContent = m.text;
      if (m.kind2 === 'heard') you = null;
      wake();
    } else if (m.kind2 === 'error' && m.text) { seg('nova').textContent = m.text; wake(); }
  }
  // ---------- what she says ----------
  else if (m.kind === 'nova') queued.set(m.id, m);
  else if (m.kind === 'nova-start') {
    const q = queued.get(m.id) || { text: m.text || '' };
    queued.delete(m.id);
    if (voice) finish();
    let words = q.words;
    // no timings (system voice, or ElevenLabs failed): pace it at about 15 characters a second
    if (!words?.length) { let c = 0; words = (q.text || '').split(/\s+/).filter(Boolean).map(w => { const t = c / 15; c += w.length + 1; return { w, t }; }); }
    // her speed setting plays the audio faster or slower: the timings stretch with it
    if (q.rate && q.rate !== 1) words = words.map(x => ({ ...x, t: x.t / q.rate }));
    voice = { span: seg('nova'), words, i: 0, t0: performance.now() / 1000 };
    wake();
  } else if (m.kind === 'nova-end') { if (voice) finish(); }
  else if (m.kind === 'hush') { if (voice) { voice.span.classList.add('cut'); voice = null; } }
  else if (m.kind === 'ui') {
    const fresh = m.ui?.state === 'confirm' && (!asking || $('q').textContent !== (m.ui.text || ''));
    asking = m.ui?.state === 'confirm';
    $('ask').hidden = !asking;
    body.classList.toggle('asking', asking);
    if (asking) { $('q').textContent = m.ui.text || ''; wake(); }
    // the question takes the keyboard, not its Yes: an Enter already being typed on the page must not answer it. Tab reaches Yes, then No
    if (fresh) { askedAt = Date.now(); $('ask').focus(); }
    if (open) requestAnimationFrame(() => nova.send('ticker', { show: true, h: asking ? Math.max(H, $('q').offsetHeight + 20) : H }));
  }
});
function finish() {
  for (; voice.i < voice.words.length; voice.i++) voice.span.textContent += (voice.i ? ' ' : '') + voice.words[voice.i].w;
  voice = null;
  last = Date.now();
}
let askedAt = 0;
$('yes').onclick = () => Date.now() - askedAt > 800 && nova.send('confirm', { ok: true });
$('no').onclick = () => nova.send('confirm', { ok: false });
lane.onmouseenter = () => (hovering = true);
lane.onmouseleave = () => { hovering = false; last = Date.now(); };

// ---------- the roll: reveal her words on time, glide the newest words to the reading point ----------
function frame() {
  if (voice) {
    const t = performance.now() / 1000 - voice.t0;
    while (voice.i < voice.words.length && voice.words[voice.i].t <= t) {
      voice.span.textContent += (voice.i ? ' ' : '') + voice.words[voice.i].w;
      voice.i++;
      last = Date.now();
    }
  }
  // the newest word sits about two thirds across; older words roll off to the left
  const target = Math.max(0, strip.scrollWidth - lane.clientWidth * 0.68);
  if (!hovering) offset = reduced.matches ? target : offset + (target - offset) * 0.09;
  strip.style.transform = `translateX(${-offset}px)`;
  // words long gone off the left are dropped, so the line never grows without end
  const first = strip.firstElementChild;
  if (first && first !== voice?.span && first !== you && first.offsetLeft + first.offsetWidth < offset - 400) {
    const w = first.offsetWidth + 28;
    first.remove();
    offset -= w;
  }
  if (you && Date.now() - last > HOLD * 4) you = null; // words heard but never finished (the line dropped, the gate closed)
  if (open && !asking && !hovering && !voice && !you && Date.now() - last > HOLD) {
    open = false;
    body.classList.remove('open');
    setTimeout(() => { if (!open) nova.send('ticker', { show: false }); }, 320);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- the browser's theme and accent, same keys as the shell ----------
function onAccent(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#0B0B0D' : '#FFFFFF';
}
let style = {};
function applyStyle(s) {
  style = { ...style, ...s };
  body.dataset.theme = ['mono', 'street', 'day', 'classic'].includes(style.theme) ? style.theme : 'mono';
  const ok = /^#[0-9a-f]{6}$/i.test(style.accent || '');
  for (const [k, v] of [['--accent', style.accent], ['--on-accent', ok && onAccent(style.accent)]]) ok ? body.style.setProperty(k, v) : body.style.removeProperty(k);
  // your words in the accent: on Day's pale paper a bright accent is too faint to read, so there it stays the dark default
  if (ok && body.dataset.theme !== 'day') body.style.setProperty('--you', style.accent); else body.style.removeProperty('--you');
}
nova.get('local', ['theme', 'accent']).then(applyStyle);
nova.on('storage-changed', c => { const s = {}; for (const k of ['theme', 'accent']) if (k in c) s[k] = c[k].newValue; if (Object.keys(s).length) applyStyle(s); });
