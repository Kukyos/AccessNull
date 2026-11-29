// Chibi Nova: a layered SVG avatar (hair, jacket, accessory, halo, colours) whose head and eyes follow the cursor.
// Rigged like a Live2D head turn: every head part, back hair included, shares the head's transform; on top of that,
// features shift more than the face outline, front hair a little more, back hair and ears a little the other way,
// and the eye on the side she turns towards narrows (far side narrower, near side wider).
// States come from body classes: listening, working, speaking, asking.
(() => {
const L = 'class="cb-ln"', H = 'class="cb-hair cb-ln"', S = 'class="cb-streak"';
const HAIR = {
  bob: {
    back: `<path ${H} d="M42 94C38 50 66 32 100 32s62 18 58 62l4 42q-10 6-22 0l-2-34H62l-2 34q-12 6-22 0Z"/>`,
    front: `<path ${H} d="M50 96C48 58 72 40 100 40s52 18 50 56c-10-14-20-24-30-28-4 10-18 14-28 12-8-2-14-8-16-14-8 8-18 16-26 30Z"/>
      <path ${H} d="M50 92c-2 16 2 32 8 40l8-2c-4-12-4-26-2-38Z"/><path ${S} d="M70 58c-8 10-12 26-10 42l6-1c-1-14 2-28 10-38Z"/>`
  },
  buns: {
    back: `<circle ${H} cx="62" cy="48" r="19"/><circle ${H} cx="138" cy="48" r="19"/><path ${H} d="M44 98C40 54 68 36 100 36s60 18 56 62l-2 20H46Z"/>`,
    front: `<path ${H} d="M50 96C48 58 72 42 100 42s52 16 50 54c-8-12-16-20-26-24l-2 10-6-12c-10 6-22 6-32 0l-6 12-2-10c-10 4-18 12-26 24Z"/>
      <path ${S} d="M52 96c-2 12 0 24 4 32l6-2c-3-10-3-20-2-30Z"/><path ${S} d="M56 36c4-6 10-6 14-2l-4 4c-3-2-6-2-8 1Z"/>`
  },
  spiky: {
    back: `<path ${H} d="M40 102C34 52 64 28 100 28s68 24 60 74l-4 18-8-10-6 14-6-18H68l-6 18-6-14-8 10Z"/>`,
    front: `<path ${H} d="M48 98C44 54 70 34 100 34s58 20 52 64l-8-14-4 12-10-22-8 14-10-18-8 16-10-18-8 18-10-14-6 20-10-14Z"/>
      <path ${S} d="M104 40c10 4 16 14 16 26l-8-8-2 10c-2-10-4-18-6-28Z"/>`
  },
  tail: {
    back: `<path ${H} d="M138 56c34-4 44 30 34 74-4 14-12 22-20 26 6-18 8-40 0-60-4-10-10-16-18-20Z"/><path ${H} d="M44 98C40 54 68 36 100 36s60 18 56 62l-2 20H46Z"/>`,
    front: `<path ${H} d="M50 96C48 58 72 40 100 40s52 18 50 56c-8-16-26-30-52-32-14 2-28 10-36 22l-2-8c-4 6-8 12-10 18Z"/>
      <path ${S} d="M96 44c18 0 34 10 44 26l-6 2c-8-12-22-20-38-22Z"/><circle cx="140" cy="54" r="5" fill="url(#cb-rainbow)" ${L}/>`
  }
};
const JACKET = {
  bomber: `<path class="cb-inner" d="M84 150q16 12 32 0l4 70H80Z"/>
    <path class="cb-jk cb-ln" d="M44 222c0-40 16-62 44-70l4 70Z"/><path class="cb-jk cb-ln" d="M156 222c0-40-16-62-44-70l-4 70Z"/>
    <path d="M90 162l3 60M110 162l-3 60" stroke="url(#cb-rainbow)" stroke-width="3.5"/>
    <path class="cb-ln" fill="#26232F" d="M78 150q22-12 44 0l-2 12q-20-10-40 0Z"/><path class="cb-shade" d="M44 222c0-20 4-34 12-46 2 18 4 32 10 46Z"/>`,
  hoodie: `<path class="cb-jk cb-ln" d="M58 162c-8-22 14-36 42-36s50 14 42 36Z"/><path class="cb-shade" d="M58 162c-8-22 14-36 42-36s50 14 42 36Z"/>
    <path class="cb-jk cb-ln" d="M44 222c0-40 20-64 56-66 36 2 56 26 56 66Z"/><path class="cb-inner" d="M88 157q12 16 24 0Z"/>
    <path class="cb-ln" fill="none" stroke-width="2.4" d="M92 166v26M108 166v26"/><circle cx="92" cy="194" r="3" fill="url(#cb-rainbow)"/><circle cx="108" cy="194" r="3" fill="url(#cb-rainbow)"/>`,
  vest: `<path class="cb-inner cb-ln" d="M44 222c0-40 20-64 56-66 36 2 56 26 56 66Z"/>
    <path class="cb-jk cb-ln" d="M58 222c0-34 10-56 30-66l4 66Z"/><path class="cb-jk cb-ln" d="M142 222c0-34-10-56-30-66l-4 66Z"/>
    <path d="M62 178l76 20" stroke="#26232F" stroke-width="7"/><rect x="94" y="182" width="12" height="9" rx="2" fill="url(#cb-rainbow)" ${L} stroke-width="2"/>
    <path d="M90 164l3 58M110 164l-3 58" stroke="url(#cb-rainbow)" stroke-width="3"/>`
};
const ACC = {
  phones: `<path d="M48 96C46 46 154 46 152 96" fill="none" class="cb-ln" stroke-width="8"/><path d="M48 96C46 46 154 46 152 96" fill="none" stroke="url(#cb-rainbow)" stroke-width="3.5"/>
    <path class="cb-jk cb-ln" d="M58 64l-4-18 16 8Z"/><path class="cb-jk cb-ln" d="M142 64l4-18-16 8Z"/>
    <rect x="38" y="90" width="16" height="26" rx="7" fill="#26232F" ${L}/><rect x="146" y="90" width="16" height="26" rx="7" fill="#26232F" ${L}/>
    <rect class="cb-cup" x="41" y="95" width="6" height="16" rx="3"/><rect class="cb-cup" x="153" y="95" width="6" height="16" rx="3"/>`,
  goggles: `<path d="M50 72q50-16 100 0" fill="none" stroke="#26232F" stroke-width="7"/>
    <rect x="62" y="56" width="76" height="22" rx="11" fill="url(#cb-rainbow)" opacity=".85" ${L}/><path d="M70 62h20" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`,
  star: `<path d="M128 52l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1Z" fill="url(#cb-rainbow)" ${L} stroke-width="2"/>`,
  none: ''
};
const EYE = (cx, lash) => `<g class="cb-eye"><g clip-path="url(#cb-eye${cx})"><ellipse cx="${cx}" cy="102" rx="10" ry="12" fill="#fff"/>
  <g class="cb-pupil"><circle class="cb-iris" cx="${cx}" cy="104" r="8.5"/><circle cx="${cx}" cy="105" r="4" fill="#1A1726"/><circle cx="${cx - 3}" cy="100" r="2.8" fill="#fff"/><circle cx="${cx + 3.5}" cy="108" r="1.2" fill="#fff"/></g></g>
  <path class="cb-ln" fill="none" stroke-width="3.6" d="${lash}"/></g>`;
const SVG = `<svg viewBox="12 4 176 216" aria-hidden="true">
  <defs>
    <linearGradient id="cb-rainbow" x1="0" x2="1"><stop offset="0" stop-color="#FFD60A"/><stop offset=".25" stop-color="#FF9F0A"/><stop offset=".5" stop-color="#FF375F"/><stop offset=".75" stop-color="#BF5AF2"/><stop offset="1" stop-color="#0A84FF"/></linearGradient>
    <filter id="cb-glow" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <clipPath id="cb-eye78"><ellipse cx="78" cy="102" rx="10" ry="12"/></clipPath><clipPath id="cb-eye122"><ellipse cx="122" cy="102" rx="10" ry="12"/></clipPath>
  </defs>
  <g class="cb-all">
    <g data-p="hairBack"></g>
    <rect class="cb-skin cb-ln" x="90" y="128" width="20" height="30" rx="6"/>
    <g data-p="body"></g>
    <g data-p="head">
      <g data-p="ears"><ellipse class="cb-skin cb-ln" cx="52" cy="104" rx="7" ry="9"/><ellipse class="cb-skin cb-ln" cx="148" cy="104" rx="7" ry="9"/></g>
      <path class="cb-skin cb-ln" d="M52 92C52 60 74 46 100 46s48 14 48 46c0 30-20 50-48 52-28-2-48-22-48-52Z"/>
      <g data-p="feat">
        <ellipse cx="70" cy="120" rx="8" ry="4.5" fill="#FF8FA3" opacity=".45"/><ellipse cx="130" cy="120" rx="8" ry="4.5" fill="#FF8FA3" opacity=".45"/>
        ${EYE(78, 'M67 96c4-7 15-9 23-3M68 96l-5-3')}${EYE(122, 'M133 96c-4-7-15-9-23-3M132 96l5-3')}
        <g class="cb-brows cb-ln" fill="none" stroke-width="2.4"><path d="M70 80q7-4 14-2"/><path d="M116 78q7-2 14 2"/></g>
        <path class="cb-smile" d="M94 124q6 5 12 0" fill="none" stroke="#6B2B3A" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse class="cb-talk" cx="100" cy="125" rx="4.5" ry="3.6" fill="#6B2B3A"/><ellipse class="cb-oh" cx="100" cy="125" rx="2.6" ry="3" fill="#6B2B3A"/>
      </g>
      <g data-p="hairFront"></g>
      <g data-p="acc"></g>
    </g>
    <g data-p="halo"><g class="cb-halo-in"><ellipse class="cb-halo" cx="100" cy="24" rx="26" ry="6.5"/></g></g>
    <g class="cb-waves"><path d="M164 92q5 8 0 16"/><path d="M172 86q8 14 0 28"/></g>
  </g>
  <g class="cb-think"><circle cx="160" cy="52" r="5"/><circle cx="172" cy="42" r="5"/><circle cx="184" cy="32" r="5"/></g>
  <g class="cb-q"><rect x="154" y="16" width="32" height="34" rx="9" transform="rotate(10 170 33)"/><text x="162" y="44" transform="rotate(10 170 33)">?</text></g>
</svg>`;

const PRESETS = {
  Cyber: { hair: 'bob', jacket: 'bomber', acc: 'phones', halo: 'on', c: { hair: '#123B44', streak: '#C8F23A', eyes: '#2F7BD8', skin: '#FFE1CF', jacket: '#FFD60A', inner: '#1D1B26' } },
  'Neon Pop': { hair: 'buns', jacket: 'bomber', acc: 'goggles', halo: 'on', c: { hair: '#F49AB8', streak: '#3FC8F2', eyes: '#8A4FD8', skin: '#FFE1CF', jacket: '#F2384A', inner: '#1D1B26' } },
  Glitch: { hair: 'spiky', jacket: 'vest', acc: 'none', halo: 'on', c: { hair: '#EEF0F6', streak: '#C02CE0', eyes: '#1FB5A6', skin: '#F7D7C4', jacket: '#7B4BEA', inner: '#1D1B26' } },
  Street: { hair: 'tail', jacket: 'hoodie', acc: 'star', halo: 'off', c: { hair: '#2A1C18', streak: '#FF9F0A', eyes: '#6B3F22', skin: '#C98E6B', jacket: '#0A84FF', inner: '#1D1B26' } }
};
const OPTS = { hair: Object.keys(HAIR), jacket: Object.keys(JACKET), acc: Object.keys(ACC), halo: ['on', 'off'] };
const NAMES = { bob: 'Bob', buns: 'Space buns', spiky: 'Wolf cut', tail: 'Ponytail', bomber: 'Bomber', hoodie: 'Hoodie', vest: 'Tech vest', phones: 'Cat headphones', goggles: 'Visor', star: 'Star clip', none: 'None', on: 'On', off: 'Off' };
const COLORS = { hair: 'Hair', streak: 'Streak', eyes: 'Eyes', skin: 'Skin', jacket: 'Jacket', inner: 'Top' };
const HEX = /^#[0-9a-f]{6}$/i;

// a stored look may be partial or stale: fill every slot from the default preset
function clean(look) {
  const d = PRESETS.Cyber, l = look && typeof look === 'object' ? look : {}, out = { c: {} };
  for (const k in OPTS) out[k] = OPTS[k].includes(l[k]) ? l[k] : d[k];
  for (const k in COLORS) out.c[k] = HEX.test(l.c?.[k] || '') ? l.c[k] : d.c[k];
  return out;
}

function mount(el) {
  el.innerHTML = SVG;
  const svg = el.firstElementChild, p = {};
  svg.querySelectorAll('[data-p]').forEach(g => p[g.dataset.p] = g);
  const eyes = svg.querySelectorAll('.cb-eye'), pupils = svg.querySelectorAll('.cb-pupil');

  function setLook(look) {
    const l = clean(look);
    p.hairBack.innerHTML = HAIR[l.hair].back; p.hairFront.innerHTML = HAIR[l.hair].front;
    p.body.innerHTML = JACKET[l.jacket]; p.acc.innerHTML = ACC[l.acc];
    p.halo.style.display = l.halo === 'on' ? '' : 'none';
    for (const k in COLORS) el.style.setProperty('--cb-' + k, l.c[k]);
    return l;
  }

  // gaze target in -1..1 from the head's centre; after 2.5 s without the cursor moving she glances around on her own,
  // never dead centre, so she doesn't just stare at the viewer
  let tx = .35, ty = .1, x = 0, y = 0, lastMove = -1e9, nextGlance = 0;
  function lookAt(cx, cy) {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const hx = r.left + r.width / 2, hy = r.top + r.height * 96 / 216, clamp = v => Math.max(-1, Math.min(1, v));
    tx = clamp((cx - hx) / Math.max(200, innerWidth * .4)); ty = clamp((cy - hy) / Math.max(150, innerHeight * .4)); lastMove = performance.now();
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function frame(t) {
    if (!svg.isConnected) return;
    requestAnimationFrame(frame);
    if (!svg.getBoundingClientRect().width) return;   // hidden: no work
    if (document.body.classList.contains('working')) { tx = .2; ty = .8; }  // eyes down on the page she's working on
    else if (t - lastMove > 2500 && t > nextGlance) {
      tx = (Math.random() * 2 - 1) * .8; ty = (Math.random() * 2 - 1) * .4 + .1;
      if (Math.abs(tx) < .25) tx = tx < 0 ? -.35 : .35;
      nextGlance = t + 1400 + Math.random() * 2600;
    }
    const k = reduce.matches ? 1 : .12;
    x += (tx - x) * k; y += (ty - y) * k;
    const head = `rotate(${x * 6} 100 150) translate(${x * 2} ${y * 2})`;
    p.head.setAttribute('transform', head);
    p.hairBack.setAttribute('transform', `${head} translate(${x * -1.5} ${y * -1})`);   // parented to the head, counter-shifted
    p.halo.setAttribute('transform', `${head} translate(${x * 3} 0)`);
    p.ears.setAttribute('transform', `translate(${x * -2.5} 0)`);
    p.feat.setAttribute('transform', `translate(${x * 5} ${y * 4})`);
    p.hairFront.setAttribute('transform', `translate(${x * 2} ${y * 1.5})`);
    p.acc.setAttribute('transform', `translate(${x * 2} ${y * 1})`);
    pupils.forEach(e => e.setAttribute('transform', `translate(${x * 3.5} ${y * 3})`));
    eyes[0].style.setProperty('--sx', 1 - Math.max(0, -x) * .18);  // the eye on the side she turns towards narrows
    eyes[1].style.setProperty('--sx', 1 - Math.max(0, x) * .18);
  }
  requestAnimationFrame(frame);
  (function blink() {
    if (!svg.isConnected) return;
    const once = () => { svg.classList.add('cb-blink'); setTimeout(() => svg.classList.remove('cb-blink'), 110); };
    once(); if (Math.random() < .2) setTimeout(once, 260);
    setTimeout(blink, 2200 + Math.random() * 3800);
  })();
  addEventListener('pointermove', e => lookAt(e.clientX, e.clientY));
  return { setLook, lookAt };
}

window.Chibi = { mount, clean, PRESETS, OPTS, NAMES, COLORS };
})();
