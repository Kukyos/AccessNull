// Nova on the page. When she shows you something ("where does it say the founding year?") or works on a form,
// chibi Nova leaves the tab strip (she flips over it, see chibi.js mode 'out'), drops into the page from the top,
// and goes there herself: she hangs off the word by one hand, stands on the field she is asking about, and writes
// into it with a giant pencil, letter by letter. She jumps between spots in arcs (squash on landing, a puff of dust),
// rides along when the page scrolls (every frame she is re-pinned to the live position of the word or field),
// and climbs back up to the strip a few seconds after she's done.
// Runs in the page preload's isolated world, inside a closed shadow root that ignores the mouse, so the site can't
// see or style her and she never blocks a click. content.js calls her through globalThis.__novaGuide (absent in the
// Chrome extension, where everything falls back to the old flash). The rig is chibi.js in mode 'page'.
(function (root) {
const W = 150;   // px width of her viewBox (-50 -30 300 320): she stands about 125 px tall
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function makeGuide({ Chibi, css, bridge }) {
  // ---------- her layer: a fixed, click-through, closed shadow root over the whole page ----------
  const host = document.createElement('nova-guide');
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;display:block';
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();   // a constructable sheet: a strict style-src CSP can't block it
  // chibi.css keys her voice states off <body>: in here they live on .pg (the site's own body must never drive her)
  sheet.replaceSync(css.replace(/\bbody\./g, '.pg.').replace(/\bbody \[/g, '.pg [') + `
    .pg { position: absolute; inset: 0; overflow: hidden; --cb-line: #2B2440; --muted: #8A8496; --hot: #FF375F; }
    .nova { position: absolute; left: 0; top: 0; width: ${W}px; transform-origin: 50% 92%; will-change: left, top, transform; }
    .nova svg { display: block; width: 100%; height: auto; overflow: visible; filter: drop-shadow(0 3px 2px rgba(0,0,0,.25)); }
    .gone { display: none; }   /* no box = chibi.js skips every frame: she costs nothing while away */
    .mark { position: absolute; border-radius: 4px; background: rgba(255, 214, 10, .42); box-shadow: 0 2px 0 #FFB800;
      clip-path: inset(0 100% 0 0); transition: clip-path .45s cubic-bezier(.3, .8, .3, 1), opacity .4s; }
    .mark.on { clip-path: inset(0 0 0 0); }
    .ring { position: absolute; border-radius: 9px; border: 3px solid #FFD60A; box-shadow: 0 0 0 2px #2B2440, 0 0 18px rgba(255, 214, 10, .8);
      opacity: 0; transition: opacity .3s; animation: nv-pulse 1.4s ease-in-out infinite; }
    .ring.on { opacity: 1; }
    .shadow { position: absolute; width: 54px; height: 9px; margin: -4px 0 0 -27px; border-radius: 50%; background: rgba(0, 0, 0, .22); transition: opacity .2s; }
    .puff { position: absolute; width: 10px; height: 10px; margin: -5px; border-radius: 50%; background: #F2EEE6; border: 2px solid #2B2440;
      animation: nv-puff .5s ease-out forwards; }
    .star { position: absolute; width: 12px; height: 12px; margin: -6px; background: #FFD60A;
      clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%); animation: nv-star .6s ease-out forwards; }
    @keyframes nv-puff { to { transform: translate(var(--dx), var(--dy)) scale(.3); opacity: 0; } }
    @keyframes nv-star { 0% { transform: scale(.2) rotate(0); } 40% { transform: translate(var(--dx), var(--dy)) scale(1.2) rotate(60deg); } 100% { transform: translate(var(--dx), var(--dy)) scale(0) rotate(120deg); opacity: 0; } }
    @keyframes nv-pulse { 50% { box-shadow: 0 0 0 2px #2B2440, 0 0 30px rgba(255, 214, 10, 1); } }`);
  shadow.adoptedStyleSheets = [sheet];
  const pg = document.createElement('div'); pg.className = 'pg gone';
  const fx = document.createElement('div'); fx.className = 'fx';
  const shade = document.createElement('div'); shade.className = 'shadow';
  const nova = document.createElement('div'); nova.className = 'nova';
  fx.append(shade); pg.append(fx, nova); shadow.append(pg);
  const attach = () => { if (!host.isConnected) document.documentElement.append(host); };
  attach();   // before mounting: the rig's frame loop stops for good if its svg isn't in a document

  // ---------- state ----------
  let shown = false, leaving = false, seq = 0, lastBusy = performance.now(), hidden = false;
  let target = null;          // { where(): {x,y} | null, pin, act, rect(): DOMRect-ish, range? }
  let flight = null;          // { from, t0, dur, pin, fall }
  let pos = { x: -999, y: -999 }, cur = null, stuck = false;   // container left/top; `cur` = the desired pin point, eased
  const stretch = { x: 1, y: 1, vx: 0, vy: 0, tx: 1, ty: 1 };
  const marks = [], ring = document.createElement('div'); ring.className = 'ring'; fx.append(ring);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const rig = Chibi.mount(nova, { mode: 'page', cls: pg.classList, noPointer: true, onFrame });
  const busy = () => ['speaking', 'asking', 'listening', 'working'].some(c => pg.classList.contains(c));

  function onFrame(dt) {
    if (!shown || hidden) return;
    const t = performance.now();
    if (busy()) lastBusy = t;
    // where she is meant to be this frame
    let D = null, pin = target?.pin || 'feet';
    if (flight) {
      const u = clamp((t - flight.t0) / flight.dur, 0, 1), E = flight.to();
      pin = flight.pin;
      if (flight.fall) D = { x: lerp(flight.from.x, E.x, u), y: lerp(flight.from.y, E.y, u * u) };   // gravity: slow at first
      else { const h = flight.arc; D = { x: lerp(flight.from.x, E.x, u), y: lerp(flight.from.y, E.y, u) - h * 4 * u * (1 - u) }; }
      if (u >= 1) { const f = flight; flight = null; f.done(); }
      cur = D; stuck = false;
    } else if (target) {
      D = target.where();
      if (D) {
        if (!cur || stuck) cur = D;
        else { cur = { x: lerp(cur.x, D.x, 1 - Math.exp(-dt * 16)), y: lerp(cur.y, D.y, 1 - Math.exp(-dt * 16)) }; stuck = Math.hypot(cur.x - D.x, cur.y - D.y) < .6; }
      }
    }
    // squash and stretch (a spring, so it jiggles back)
    for (const k of ['x', 'y']) { stretch['v' + k] += ((stretch['t' + k] - stretch[k]) * 260 - stretch['v' + k] * 14) * dt; stretch[k] += stretch['v' + k] * dt; }
    nova.style.transform = `scale(${stretch.x.toFixed(3)}, ${stretch.y.toFixed(3)})`;
    // pin: move the box so the chosen point of her lands exactly on `cur`
    if (cur) {
      const p = rig.pt(pin);
      pos.x += cur.x - p.x; pos.y += cur.y - p.y;
      nova.style.left = pos.x.toFixed(1) + 'px'; nova.style.top = pos.y.toFixed(1) + 'px';
    }
    // a soft shadow under her feet while she stands on something
    const standing = !flight && target && target.pin === 'feet';
    shade.style.opacity = standing ? 1 : 0;
    if (standing) { const f = rig.pt('feet'); shade.style.left = f.x + 'px'; shade.style.top = f.y + 'px'; }
    // eyes on the work
    const r = target?.rect?.();
    if (r) rig.lookAt(r.left + r.width / 2, r.top + r.height / 2);
    drawMarks();
    // nothing more to do here: back up to the tab strip
    if (!flight && !leaving && t - lastBusy > 6000 && t - (target?.since || 0) > 6000) leave();
  }

  // ---------- what she points at ----------
  function drawMarks() {
    const rects = target?.range ? [...target.range.getClientRects()].filter(r => r.width > 1) : [];
    while (marks.length > rects.length) marks.pop().remove();
    rects.forEach((r, i) => {
      let m = marks[i];
      if (!m) { m = marks[i] = document.createElement('div'); m.className = 'mark'; fx.prepend(m); requestAnimationFrame(() => setTimeout(() => m.classList.add('on'), 60 + i * 90)); }
      Object.assign(m.style, { left: r.left - 3 + 'px', top: r.top - 1 + 'px', width: r.width + 6 + 'px', height: r.height + 2 + 'px' });
    });
    const el = target?.ring && target.el;
    ring.classList.toggle('on', !!el);
    if (el) { const r = el.getBoundingClientRect(); Object.assign(ring.style, { left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px' }); }
  }
  function burst(kind, at, n) {
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div'), a = kind === 'puff' ? Math.PI * (i / (n - 1)) : (i / n) * Math.PI * 2, k = kind === 'puff' ? 26 : 22;
      d.className = kind; d.style.left = at.x + 'px'; d.style.top = at.y + 'px';
      d.style.setProperty('--dx', Math.cos(a) * k * (kind === 'puff' ? -1 : 1) + 'px'); d.style.setProperty('--dy', (kind === 'puff' ? -Math.sin(a) * 8 : Math.sin(a) * k) + 'px');
      fx.append(d); setTimeout(() => d.remove(), 700);
    }
  }

  // ---------- moving: wait for the page to stop scrolling, then fall in / hop over ----------
  async function settled(rectOf, my) {
    let last = null, still = 0;
    for (let i = 0; i < 90 && my === seq; i++) {   // ≤ 1.5 s
      await new Promise(r => requestAnimationFrame(r));
      const r = rectOf(); if (!r) return;
      if (last && Math.abs(r.top - last.top) < .5 && Math.abs(r.left - last.left) < .5) { if (++still > 4) return; } else still = 0;
      last = r;
    }
  }
  const fly = (o) => new Promise(done => { flight = { ...o, t0: performance.now(), done }; });
  const squash = (x, y, ms = 140) => { stretch.tx = x; stretch.ty = y; setTimeout(() => { stretch.tx = 1; stretch.ty = 1; }, ms); };

  async function goTo(t) {
    const my = ++seq;
    attach(); leaving = false;
    if (t.scroll !== false) {
      const node = t.el || t.range?.startContainer?.parentElement;
      const r = t.rect();
      if (node && r && (r.top < 70 || r.bottom > innerHeight - 40)) node.scrollIntoView({ block: 'center', behavior: reduce.matches ? 'instant' : 'smooth' });
      await settled(t.rect, my);
    }
    if (my !== seq) return false;
    t.since = performance.now();
    const E = () => t.where() || cur || { x: innerWidth / 2, y: innerHeight / 2 };
    if (!shown) {   // first arrival: she flipped off the tab strip; she drops in from the top of the page at that spot
      const at = await bridge.enter().catch(() => null);
      if (my !== seq || at?.refused) return false;   // not the tab in front (main says so): no Nova here
      shown = true; pg.classList.remove('gone');
      const end = E(), x0 = at?.x ?? clamp(end.x + 120, 60, innerWidth - 60);
      target = t; rig.act('fall');
      cur = { x: x0, y: -140 };
      if (!reduce.matches) {
        stretch.tx = .9; stretch.ty = 1.12;
        await fly({ from: cur, to: E, pin: t.pin, fall: true, dur: clamp(Math.sqrt(Math.max(60, end.y + 140)) * 34, 380, 900) });
      }
    } else if (!reduce.matches) {   // already here: a hop
      const from = rig.pt(t.pin), end = E(), dist = Math.hypot(end.x - from.x, end.y - from.y);
      if (dist > 8) {
        rig.act('crouch'); squash(1.12, .86, 160); await sleep(150);
        if (my !== seq) return false;
        target = t; rig.act('jump'); stretch.tx = .9; stretch.ty = 1.12;
        await fly({ from, to: E, pin: t.pin, arc: clamp(40 + dist * .25, 50, 170), dur: clamp(dist / 1500 + .32, .38, .8) * 1000 });
      }
    }
    if (my !== seq) return false;
    target = t; stretch.tx = 1; stretch.ty = 1;
    if (t.pin === 'feet') {   // lands: squash, dust, wobble, then the act
      rig.act('land'); squash(1.2, .8, 120); burst('puff', E(), 6);
      await sleep(reduce.matches ? 0 : 300);
    } else burst('star', rig.pt(t.pin), 6);
    if (my !== seq) return false;
    rig.act(t.act);
    return true;
  }

  async function leave() {
    if (!shown || leaving) return;
    leaving = true; const my = ++seq;
    target = { ...target, range: null, ring: false };
    rig.act('crouch'); squash(1.12, .86, 160); await sleep(160);
    if (my !== seq) return;
    rig.act('jump'); stretch.tx = .88; stretch.ty = 1.15;
    const from = rig.pt('feet');
    await fly({ from, to: () => ({ x: from.x + 40, y: -220 }), pin: 'feet', arc: 60, dur: reduce.matches ? 1 : 520 });
    if (my !== seq) return;
    shown = false; leaving = false; target = null; cur = null; pg.classList.add('gone'); drawMarks();
    bridge.leave();
  }

  // ---------- the spots ----------
  const elRect = el => () => el.isConnected ? el.getBoundingClientRect() : null;
  // stands on top of a box, near its left end (or at `at` px along it)
  // stands on top of a box: by default near its right end, so the label (usually on the left) stays readable
  const onTop = (el, at) => () => { const r = el.isConnected && el.getBoundingClientRect(); return r ? { x: r.left + clamp(at?.() ?? Math.max(r.width - 40, r.width * .6), 10, Math.max(10, r.width - 10)), y: r.top + 1 } : null; };
  function textSpot(range) {
    const rect = () => { const rs = [...range.getClientRects()].filter(r => r.width > 1); return rs.at(-1) || null; };
    // her left hand grips the end of the word, on its baseline; she dangles just past it, so the word itself stays in view
    return { range, rect, pin: 'hL', act: 'hang', where: () => { const r = rect(); return r ? { x: r.right + 15, y: r.bottom - 3 } : null; } };
  }
  const elSpot = (el, act = 'perch') => ({ el, ring: true, rect: elRect(el), pin: 'feet', act, where: onTop(el) });

  // width of some text in the field's own font, so the pencil moves along with the writing
  const meas = document.createElement('canvas').getContext('2d');
  const textW = (el, s) => { const cs = getComputedStyle(el); meas.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; return meas.measureText(s).width + parseFloat(cs.paddingLeft || 0); };

  return {
    // shown only to someone looking at this tab, with her avatar on
    ready: () => window === window.top && document.visibilityState === 'visible' && root.__novaAvatar === true,
    get here() { return shown && !leaving; },
    // a word or sentence (a Range) or an element: she goes and shows it
    show: target => target instanceof Range ? goTo(textSpot(target)) : goTo(elSpot(target)),
    // writes `text` into a field letter by letter, through `put` (content.js's React-safe setValue)
    async write(el, text, put) {
      const s = String(text ?? ''); let shownText = '';
      const spot = { ...elSpot(el, 'perch'), where: onTop(el, () => Math.min(textW(el, shownText) - 34, el.getBoundingClientRect().width - 60)) };
      if (!await goTo(spot)) return false;
      const my = seq;
      rig.act('write');
      const step = clamp(1300 / Math.max(1, s.length), 22, 75), chunk = Math.max(1, Math.ceil(s.length / 60));   // ≤ ~1.5 s a field
      for (let i = chunk; i < s.length + chunk && my === seq; i += chunk) {
        shownText = s.slice(0, i); put(el, shownText);
        await sleep(step * chunk);
      }
      if (my !== seq) return;
      rig.act('cheer'); squash(.92, 1.1, 120); burst('star', rig.pt('mid'), 5);
      await sleep(420);
      if (my === seq) { rig.act('perch'); spot.since = performance.now(); }
    },
    // hops onto a button or a box and stamps on it (the click itself is content.js's)
    async stomp(el) {
      if (!await goTo({ ...elSpot(el, 'stand'), where: onTop(el, () => el.getBoundingClientRect().width / 2) })) return false;
      const my = seq;
      rig.act('stomp'); await sleep(200);
      if (my !== seq) return;
      rig.act('land'); squash(1.25, .75, 110); burst('puff', rig.pt('feet'), 6); await sleep(140);
      if (my === seq) rig.act('stand');
    },
    leave,
    gone() { seq++; flight = null; shown = false; leaving = false; target = null; cur = null; pg.classList.add('gone'); drawMarks(); },
    state(classes) { for (const c of ['speaking', 'asking', 'listening', 'working']) pg.classList.toggle(c, classes.includes(c)); },
    setLook: l => rig.setLook(l),
    hide(on) { hidden = on; host.style.visibility = on ? 'hidden' : ''; },
    rig,
    // for tests: where she is and what she's doing, in client pixels
    debug: () => ({ shown, leaving, act: rig.acting, pin: target?.pin, at: target?.pin ? (p => ({ x: p.x, y: p.y }))(rig.pt(target.pin)) : null, spot: target?.where?.() || null, flying: !!flight }),
  };
}

root.NovaGuide = makeGuide;
})(globalThis);
