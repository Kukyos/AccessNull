// Chibi Nova: a full-body SVG puppet. Every limb is its own bone (torso, head, upper arm, forearm, thigh, shin);
// a small forward-kinematics pass places them each frame, arms reach for hand targets with two-bone IK, and every
// channel follows its target on a damped spring, so poses blend into each other and overshoot a little, like a body.
// In the browser ("bar" mode) she lives behind the tab strip: the strip's bottom edge is a tabletop, everything of her
// below it is hidden behind the toolbar, and her forearms rest on it. She climbs up when the browser starts, waves,
// idles (chin on arms, chin in hands, sitting up), reacts to the voice states (body classes listening / working /
// speaking / asking), falls asleep along the bar after a long idle and wakes up when you come back.
// Her mouth is lip-synced from ElevenLabs' per-character timestamps (say()), or babbles when there are none.
// The head keeps the Live2D-style turn: features shift more than the face, back hair counter-shifts, near eye narrows.
// Copied from browser/chibi.js; change the art and motion there, then copy again. Site-only changes: opts.still draws
// one frame and stops (motion off), [data-off] on the element pauses it (off screen), and it is a module.
export const Chibi = (() => {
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
      <path ${S} d="M96 44c18 0 34 10 44 26l-6 2c-8-12-22-20-38-22Z"/><circle cx="140" cy="54" r="5" fill="url(#ID-rainbow)" ${L}/>`
  }
};
// torso art per outfit (rig units: shoulders y≈148, hem y≈210); `sleeve` says what colour her arms are
const BODY = 'M76 150Q100 142 124 150Q131 154 132 164L132 208Q100 215 68 208L68 164Q69 154 76 150Z';
const JACKET = {
  bomber: { sleeve: 'jk', art: `<path class="cb-inner cb-ln" d="M82 150h36l2 58H80Z"/>
    <path class="cb-jk cb-ln" d="M86 147Q72 149 70 160L68 206Q78 212 93 210L94 150Z"/><path class="cb-jk cb-ln" d="M114 147Q128 149 130 160L132 206Q122 212 107 210L106 150Z"/>
    <path d="M93 157l1 50M107 157l-1 50" stroke="url(#ID-rainbow)" stroke-width="2.5"/><path class="cb-shade" d="M70 162l-2 44q6 4 12 5l-4-44Z"/>
    <path class="cb-ln cb-dark" d="M84 148q16-9 32 0l-2 8q-14-6-28 0Z"/><path class="cb-ln cb-dark" d="M68 202q32 10 64 0v7q-32 9-64 0Z"/>` },
  hoodie: { sleeve: 'jk', art: `<path class="cb-jk cb-ln" d="M78 153c-6-12 8-18 22-18s28 6 22 18Z"/><path class="cb-jk cb-ln" d="${BODY}"/>
    <path class="cb-shade" d="M68 166Q70 156 76 152l2 56-10-1Z"/><path class="cb-ln" fill="none" stroke-width="2" d="M82 184h36l4 18H78Z"/>
    <path class="cb-ln" fill="none" stroke-width="2" d="M94 150v14M106 150v14"/><circle cx="94" cy="166" r="2.2" fill="url(#ID-rainbow)"/><circle cx="106" cy="166" r="2.2" fill="url(#ID-rainbow)"/>` },
  vest: { sleeve: 'inner', art: `<path class="cb-inner cb-ln" d="${BODY}"/>
    <path class="cb-jk cb-ln" d="M82 150Q72 155 72 166L72 207Q82 211 93 210L94 150Z"/><path class="cb-jk cb-ln" d="M118 150Q128 155 128 166L128 207Q118 211 107 210L106 150Z"/>
    <path d="M73 170l54 14" stroke="#26232F" stroke-width="5"/><rect x="95" y="173" width="10" height="8" rx="2" fill="url(#ID-rainbow)" ${L} stroke-width="1.5"/>
    <path d="M91 160l2 48M109 160l-2 48" stroke="url(#ID-rainbow)" stroke-width="2.4"/>` }
};
const ACC = {
  phones: `<path d="M48 96C46 46 154 46 152 96" fill="none" class="cb-ln" stroke-width="8"/><path d="M48 96C46 46 154 46 152 96" fill="none" stroke="url(#ID-rainbow)" stroke-width="3.5"/>
    <path class="cb-jk cb-ln" d="M58 64l-4-18 16 8Z"/><path class="cb-jk cb-ln" d="M142 64l4-18-16 8Z"/>
    <rect x="38" y="90" width="16" height="26" rx="7" fill="#26232F" ${L}/><rect x="146" y="90" width="16" height="26" rx="7" fill="#26232F" ${L}/>
    <rect class="cb-cup" x="41" y="95" width="6" height="16" rx="3"/><rect class="cb-cup" x="153" y="95" width="6" height="16" rx="3"/>`,
  goggles: `<path d="M50 72q50-16 100 0" fill="none" stroke="#26232F" stroke-width="7"/>
    <rect x="62" y="56" width="76" height="22" rx="11" fill="url(#ID-rainbow)" opacity=".85" ${L}/><path d="M70 62h20" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`,
  star: `<path d="M128 52l4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1Z" fill="url(#ID-rainbow)" ${L} stroke-width="2"/>`,
  none: ''
};
const EYE = (cx, lash, side) => `<g class="cb-eye cb-${side < 0 ? 'l' : 'r'}"><g clip-path="url(#ID-eye${cx})"><ellipse cx="${cx}" cy="102" rx="10" ry="12" fill="#fff"/>
  <g class="cb-pupil"><circle class="cb-iris" cx="${cx}" cy="104" r="8.5"/><circle cx="${cx}" cy="105" r="4" fill="#1A1726"/><circle cx="${cx - 3}" cy="100" r="2.8" fill="#fff"/><circle cx="${cx + 3.5}" cy="108" r="1.2" fill="#fff"/></g></g>
  <path class="cb-ln" fill="none" stroke-width="3.6" d="${lash}"/></g>
  <path class="cb-shut cb-ln" fill="none" stroke-width="3.4" d="M${cx - 10} 103q10 8 20 0${side < 0 ? 'l-3-3' : ''}"/>
  <path class="cb-happy cb-ln cb-${side < 0 ? 'l' : 'r'}" fill="none" stroke-width="3.6" d="M${cx - 10} 106q10-12 20 0"/>`;
// one arm / leg, drawn as the viewer's left one; the right one is the same art mirrored about x=100
const ARM_UP = `<rect class="cb-sl cb-ln" x="69" y="150" width="14" height="38" rx="7"/>`;
const ARM_LO = `<rect class="cb-sl cb-ln" x="69.5" y="180" width="13" height="24" rx="6.5"/><rect class="cb-dark cb-ln" x="69" y="199" width="14" height="6" rx="3"/>
  <ellipse class="cb-skin cb-ln" cx="76" cy="211" rx="6.6" ry="7"/><ellipse class="cb-skin cb-ln" cx="82" cy="208" rx="2.6" ry="3.8" transform="rotate(25 82 208)"/>`;
const THIGH = `<rect class="cb-skin cb-ln" x="82" y="218" width="14" height="27" rx="7"/>`;
const SHIN = `<rect class="cb-skin cb-ln" x="82.5" y="238" width="13" height="22" rx="6.5"/><rect fill="#fff" ${L} stroke-width="2" x="82.5" y="251" width="13" height="8" rx="2"/>
  <path class="cb-ln cb-shoe" d="M97 257H81q-7 0-7 6v4h23Z"/><path class="cb-stripe" d="M80 262h13" stroke-width="2.6" stroke-linecap="round"/>`;
const MIR = s => `<g transform="matrix(-1 0 0 1 200 0)">${s}</g>`;
const SVG = (vb, edge) => `<svg viewBox="${vb}" aria-hidden="true">
  <defs>
    <linearGradient id="ID-rainbow" x1="0" x2="1"><stop offset="0" stop-color="#FFD60A"/><stop offset=".25" stop-color="#FF9F0A"/><stop offset=".5" stop-color="#FF375F"/><stop offset=".75" stop-color="#BF5AF2"/><stop offset="1" stop-color="#0A84FF"/></linearGradient>
    <filter id="ID-glow" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <clipPath id="ID-eye78"><ellipse cx="78" cy="102" rx="10" ry="12"/></clipPath><clipPath id="ID-eye122"><ellipse cx="122" cy="102" rx="10" ry="12"/></clipPath>
    <clipPath id="ID-mouth"><path class="cb-mpath"/></clipPath>
    <clipPath id="ID-edge"><rect x="-2000" y="-2000" width="5000" height="${2000 + edge}"/></clipPath>
    <clipPath id="ID-edge2"><rect x="-2000" y="-2000" width="5000" height="${2006 + edge}"/></clipPath>
  </defs>
  <g class="cb-all">
    <g clip-path="url(#ID-edge)">
      <g data-b="hairBack"></g>
      <g data-b="thighL">${THIGH}</g><g data-b="shinL">${SHIN}</g><g data-b="thighR">${MIR(THIGH)}</g><g data-b="shinR">${MIR(SHIN)}</g>
      <g data-b="torso"><rect class="cb-skin cb-ln" x="93" y="132" width="14" height="22" rx="5"/>
        <path class="cb-ln cb-dark" d="M70 205H130L132 228Q118 231 104 229L100 220L96 229Q82 231 68 228Z"/><g data-p="body"></g></g>
      <g data-b="uarmL">${ARM_UP}</g><g data-b="uarmR">${MIR(ARM_UP)}</g>
    </g>
    <g clip-path="url(#ID-edge2)" data-slot="back"><g data-b="farmL">${ARM_LO}</g><g data-b="farmR">${MIR(ARM_LO)}</g></g>
    <g clip-path="url(#ID-edge)"><g data-b="head">
      <g data-p="ears"><ellipse class="cb-skin cb-ln" cx="52" cy="104" rx="7" ry="9"/><ellipse class="cb-skin cb-ln" cx="148" cy="104" rx="7" ry="9"/></g>
      <path class="cb-skin cb-ln" d="M52 92C52 60 74 46 100 46s48 14 48 46c0 30-20 50-48 52-28-2-48-22-48-52Z"/>
      <g data-p="feat">
        <ellipse class="cb-blush" cx="70" cy="120" rx="8" ry="4.5"/><ellipse class="cb-blush" cx="130" cy="120" rx="8" ry="4.5"/>
        ${EYE(78, 'M67 96c4-7 15-9 23-3M68 96l-5-3', -1)}${EYE(122, 'M133 96c-4-7-15-9-23-3M132 96l5-3', 1)}
        <g class="cb-brows cb-ln" fill="none" stroke-width="2.4"><path d="M70 80q7-4 14-2"/><path d="M116 78q7-2 14 2"/></g>
        <path class="cb-mpath cb-mouth"/>
        <g clip-path="url(#ID-mouth)"><rect class="cb-teeth" x="80" width="40" height="3"/><ellipse class="cb-tongue" cx="100" rx="5" ry="3"/></g>
        <path class="cb-mpath cb-lips"/>
      </g>
      <g data-p="hairFront"></g>
      <g data-p="acc"></g>
      <g data-p="halo"><g class="cb-halo-in"><ellipse class="cb-halo" stroke="url(#ID-rainbow)" filter="url(#ID-glow)" cx="100" cy="24" rx="26" ry="6.5"/></g></g>
    </g></g>
    <g clip-path="url(#ID-edge2)" data-slot="front"></g>
    <g data-b="pencil" style="display:none">
      <rect x="117" y="150" width="14" height="118" rx="2.5" fill="#FFD60A" ${L} stroke-width="2.4"/><path d="M121.5 162v104M126.5 162v104" stroke="#E0A800" stroke-width="1.6"/>
      <rect x="117" y="138" width="14" height="13" rx="4" fill="#FF8FA3" ${L} stroke-width="2.4"/><rect x="116.5" y="150" width="15" height="7" fill="#C9C9D2" ${L} stroke-width="1.8"/>
      <path d="M117 268l7 22 7-22Z" fill="#F2D7B6" ${L} stroke-width="2.2"/><path d="M121.6 282.5l2.4 7.5 2.4-7.5Z" fill="#26232F"/></g>
    <g data-b="fx">
      <g class="cb-waves"><path d="M164 92q5 8 0 16"/><path d="M172 86q8 14 0 28"/></g>
      <g class="cb-think"><circle cx="160" cy="52" r="5"/><circle cx="172" cy="42" r="5"/><circle cx="184" cy="32" r="5"/></g>
      <g class="cb-q"><rect x="154" y="16" width="32" height="34" rx="9" transform="rotate(10 170 33)"/><text x="162" y="44" transform="rotate(10 170 33)">?</text></g>
      <g class="cb-zzz"><text x="150" y="70">z</text><text x="164" y="52">z</text><text x="180" y="32">Z</text></g>
    </g>
  </g>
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
  const l = look && typeof look === 'object' ? look : {}, d = PRESETS[l.preset] || PRESETS.Cyber, out = { c: {} }; // Nova sets { preset } by voice
  for (const k in OPTS) out[k] = OPTS[k].includes(l[k]) ? l[k] : d[k];
  for (const k in COLORS) out.c[k] = HEX.test(l.c?.[k] || '') ? l.c[k] : d.c[k];
  return out;
}

// ---------- mouth shapes (visemes): half-width, upper-lip lift, lower-lip drop, teeth showing ----------
const V = {
  rest: { w: 5.5, u: -2.6, d: 3.6, t: 0 }, smile: { w: 7.5, u: -1.5, d: 7.5, t: .8 }, yawn: { w: 5.5, u: 5, d: 13, t: 0 }, oh: { w: 3.2, u: 2.4, d: 4, t: 0 },
  A: { w: 6.5, u: 2.5, d: 10, t: .6 }, E: { w: 7.5, u: 1.6, d: 5, t: 1 }, I: { w: 7, u: 1, d: 3.5, t: 1 }, O: { w: 4.6, u: 3.5, d: 8, t: 0 },
  U: { w: 3.2, u: 2, d: 3.6, t: 0 }, M: { w: 5.5, u: 0, d: .6, t: 0 }, F: { w: 6, u: .4, d: 2.6, t: 1 }, L: { w: 6, u: 1.5, d: 5.2, t: .5 }, S: { w: 6.6, u: .8, d: 2.6, t: 1 },
  tongue: { w: 4.2, u: .4, d: 9, t: 0 }, wow: { w: 4.4, u: 4.5, d: 10, t: 0 }
};
const VIS = {};
for (const [v, cs] of Object.entries({ A: 'aàáâä4', E: 'eèéêë', I: 'iìíîïy', O: 'oòóôö0', U: 'uùúûüwq', M: 'mbp', F: 'fv', L: 'ltdnr', S: 'szcxjgkh' })) for (const c of cs) VIS[c] = v;
const viseme = ch => VIS[(ch || ' ').toLowerCase()] || (/[0-9]/.test(ch) ? 'A' : null);

// our own SVG markup → elements, with createElementNS only (no HTML sink, so Trusted Types can't block it).
// Enough for this file's markup: tags, double-quoted attributes, self-closing tags, plain text, no entities or comments.
const NS = 'http://www.w3.org/2000/svg';
function build(markup) {
  const top = document.createDocumentFragment(), stack = [top];
  for (const m of markup.matchAll(/<(\/?)([\w:-]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] != null) { if (m[5].trim()) stack.at(-1).append(m[5]); continue; }
    if (m[1]) { stack.pop(); continue; }
    const e = document.createElementNS(NS, m[2]);
    for (const a of m[3].matchAll(/([\w:-]+)="([^"]*)"/g)) e.setAttribute(a[1], a[2]);
    stack.at(-1).append(e);
    if (!m[4]) stack.push(e);
  }
  return [...top.childNodes];
}

let nextId = 0;
const DEG = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rotAt = (a, x, y) => new DOMMatrix().translate(x, y).rotate(a).translate(-x, -y);
const mstr = m => `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`;
// two-bone IK: from shoulder S, reach P with bones a, b; bend ±1 picks the elbow side. Angles: 0 = pointing down, + = clockwise
function ik(S, P, a, b, bend) {
  const dx = P.x - S.x, dy = P.y - S.y, d = clamp(Math.hypot(dx, dy), Math.abs(a - b) + .01, a + b - .01);
  const b1 = Math.atan2(dy, dx) + bend * Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const E = { x: S.x + a * Math.cos(b1), y: S.y + a * Math.sin(b1) };
  return [b1 * DEG - 90, Math.atan2(P.y - E.y, P.x - E.x) * DEG - 90];
}

// ---------- poses. Hands are IK targets in rig units (before root moves her, so they ride along); T lowers her ----------
// bar: the tabletop is y = EDGE in svg units. Her rest chin is y 144; T = 26 rests it on her folded arms.
const EDGE = 175;
const POSES = {
  hidden: { T: 150, hL: [70, 212], hR: [130, 212] },
  peek: { T: 62, hL: [70, 212], hR: [130, 212] },
  table: { T: 20, hL: [86, 149], hR: [114, 149], head: 0, legs: [8, 30, 8, 30], front: 1 },          // chin on folded arms
  cheeks: { T: 8, hL: [63, 140], hR: [137, 140], front: 1, legs: [8, 30, 8, 30] },          // elbows on the table, chin in hands
  sitUp: { T: 6, hL: [86, 162], hR: [114, 162], legs: [4, 20, 4, 20] },                      // upright, forearms flat
  stretch: { T: 10, hL: [36, 96], hR: [164, 96], head: 0 },
  // asleep along the bar, on her side: rotated -88°, head to the left, curled up
  sleep: { T: -72, X: 140, rot: -88, lean: 0, head: -6, hL: [74, 142], hR: [112, 196], legs: [-12, 34, 14, 44], front: 1 },
  // style-sheet preview: standing, no table
  stand: { T: 0, hL: [69, 208], hR: [131, 208], legs: [4, 0, 4, 0] },
  // ---- on a web page (mode 'page'). Feet at y≈267; the guide pins a point of her (feet, a hand) to the page ----
  fall: { T: 0, hL: [42, 122], hR: [158, 122], legs: [22, 30, 22, 30], head: 0 },           // arms up, legs kicking
  crouch: { T: 18, hL: [52, 196], hR: [148, 196], legs: [26, -34, 26, -34] },               // knees out, about to spring
  jump: { T: -4, hL: [62, 112], hR: [140, 106], legs: [14, 34, 14, 34] },                   // reaching up, legs tucked
  land: { T: 22, hL: [40, 186], hR: [160, 186], legs: [32, -44, 32, -44] },                 // squash: knees out, arms out for balance
  hang: { T: 0, hL: [36, 108], hR: [152, 124], legs: [6, 12, 6, 12], head: -14 },           // left hand grips the end of the word, the right one waves; she dangles beside it
  perch: { T: 0, hL: [60, 230], hR: [131, 208], legs: [4, 0, 4, 0], head: 10 },             // standing on a field, pointing down into it
  ponder: { T: 0, hL: [69, 208], hR: [118, 130], legs: [4, 0, 4, 0], head: 12 },            // finger on cheek: "what goes here?"
  write: { T: 6, hL: [100, 190], hR: [116, 212], legs: [16, -16, 16, -16], head: 16 },      // both hands on a huge pencil, tip in the field
  cheer: { T: -6, hL: [50, 96], hR: [150, 96], legs: [10, 16, 10, 16], head: 0 },
  stomp: { T: -10, hL: [56, 150], hR: [144, 150], legs: [0, 0, 30, 50] }                    // one knee up, about to stamp a button
};

// a dance from her chibi-animate skill: keyframes [{t (seconds), pose, T, X, rot, lean, head, hL, hR, legs, front, face, mood, mouth, look}].
// Everything is clamped: a model's numbers can be wild, the rig must stay a body. Sorted by time, 60 keys, 20 s at most.
const RANGE = { T: [-80, 220], X: [-60, 160], rot: [-360, 360], lean: [-30, 30], head: [-30, 30] };
const num = v => typeof v === 'number' && Number.isFinite(v);
function timeline(list) {
  let at = 0;
  return [].concat(list || []).slice(0, 60).filter(k => k && typeof k === 'object').map(k => {
    const o = {};
    for (const c in RANGE) if (num(k[c])) o[c] = clamp(k[c], ...RANGE[c]);
    for (const h of ['hL', 'hR']) if (Array.isArray(k[h]) && k[h].length === 2 && k[h].every(num)) o[h] = [clamp(k[h][0], 0, 200), clamp(k[h][1], 60, 260)];
    if (Array.isArray(k.legs) && k.legs.length === 4 && k.legs.every(num)) o.legs = k.legs.map(v => clamp(v, -60, 60));
    at = clamp(num(k.t) ? k.t : at, at, 20);
    const pose = Object.hasOwn(POSES, k.pose) ? k.pose : 'sitUp';
    return { t: at, pose, o, front: k.front != null ? !!k.front : !!POSES[pose].front,
      face: ['open', 'happy', 'shut', 'wink'].includes(k.face) ? k.face : 'open', mood: ['effort', 'listen', 'ask'].includes(k.mood) ? k.mood : null,
      mouth: Object.hasOwn(V, k.mouth) ? k.mouth : null, look: Array.isArray(k.look) && k.look.length === 2 && k.look.every(num) ? k.look.map(v => clamp(v, -1, 1)) : null };
  });
}

function mount(el, opts = {}) {
  const page = opts.mode === 'page', bar = !page && opts.mode !== 'preview', id = 'cb' + (++nextId);
  // built element by element (build()), never through innerHTML or DOMParser: sites with Trusted Types (YouTube) block both
  const html = (node, markup) => node.replaceChildren(...build(markup));
  el.replaceChildren(...build(SVG(bar ? '15 40 290 135' : page ? '-50 -30 300 320' : '22 6 156 270', bar ? EDGE : 5000).replace(/ID-/g, id + '-')));
  const svg = el.firstElementChild, b = {}, p = {};
  svg.querySelectorAll('[data-b]').forEach(g => b[g.dataset.b] = g);
  svg.querySelectorAll('[data-p]').forEach(g => p[g.dataset.p] = g);
  const slot = { back: svg.querySelector('[data-slot=back]'), front: svg.querySelector('[data-slot=front]') };
  const eyes = svg.querySelectorAll('.cb-eye'), pupils = svg.querySelectorAll('.cb-pupil'), mpaths = svg.querySelectorAll('.cb-mpath');
  const teeth = svg.querySelector('.cb-teeth'), tongue = svg.querySelector('.cb-tongue');
  const cls = opts.cls || document.body.classList, reduce = { matches: !!opts.still };

  function setLook(look) {
    const l = clean(look);
    html(p.hairFront, HAIR[l.hair].front.replace(/ID-/g, id + '-')); html(b.hairBack, HAIR[l.hair].back.replace(/ID-/g, id + '-'));
    html(p.body, JACKET[l.jacket].art.replace(/ID-/g, id + '-')); html(p.acc, ACC[l.acc].replace(/ID-/g, id + '-'));
    p.halo.style.display = l.halo === 'on' ? '' : 'none';
    for (const k in COLORS) el.style.setProperty('--cb-' + k, l.c[k]);
    el.style.setProperty('--cb-sleeve', `var(--cb-${JACKET[l.jacket].sleeve === 'jk' ? 'jacket' : 'inner'})`);
    return l;
  }

  // ---------- springs: every channel chases its target; ζ≈0.7 so moves land with a small overshoot ----------
  const ch = {};
  const K = { T: [70, 12], X: [60, 12], rot: [40, 10], lean: [80, 11], head: [90, 11], hLx: [160, 16], hLy: [160, 16], hRx: [160, 16], hRy: [160, 16],
    tL: [90, 12], sL: [90, 12], tR: [90, 12], sR: [90, 12] };
  for (const k in K) ch[k] = { x: 0, v: 0, t: 0 };
  function spring(dt, snap) {
    for (const k in ch) {
      const c = ch[k];
      if (snap) { c.x = c.t; c.v = 0; continue; }
      const [kk, dd] = K[k];
      c.v += ((c.t - c.x) * kk - c.v * dd) * dt; c.x += c.v * dt;
    }
  }
  function aim(pose, o = {}) {   // set every channel's target from a pose, with live offsets
    const q = { ...POSES.table, head: 0, lean: 0, rot: 0, X: 0, legs: [6, 20, 6, 20], ...pose, ...o };
    ch.T.t = q.T; ch.X.t = q.X; ch.rot.t = q.rot; ch.lean.t = q.lean; ch.head.t = q.head;
    [ch.hLx.t, ch.hLy.t] = q.hL; [ch.hRx.t, ch.hRy.t] = q.hR;
    [ch.tL.t, ch.sL.t, ch.tR.t, ch.sR.t] = q.legs;
    return q;
  }

  // ---------- gaze (as before): target in -1..1 from her head; she glances around on her own after 2.5 s ----------
  let tx = .35, ty = .1, gx = 0, gy = 0, lastMove = -1e9, nextGlance = 0, lastActive = performance.now(), lastPt = null;
  function lookAt(cx, cy) {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const hx = r.left + r.width * (bar ? 85 / 290 : .5), hy = r.top + r.height * (bar ? .55 : .35);
    tx = clamp((cx - hx) / Math.max(200, innerWidth * .4), -1, 1); ty = clamp((cy - hy) / Math.max(150, innerHeight * .4), -1, 1);
    lastMove = performance.now();
    if (!lastPt || Math.hypot(cx - lastPt[0], cy - lastPt[1]) > 3) { lastActive = lastMove; lastPt = [cx, cy]; }
  }

  // ---------- speech: per-character times → visemes; with no times, a babble ----------
  let speech = null;
  function say(align, clock) { speech = { align, clock, i: 0 }; lastActive = performance.now(); }
  function mouthTarget(t) {
    if (!cls.contains('speaking')) { speech = null; return null; }
    const a = speech?.align;
    if (!a?.characters) return V[['A', 'E', 'O', 'M', 'I', 'U', 'L'][Math.floor(t / 110) % 7 * 3 % 7]];   // no timings: flap
    const now = speech.clock();
    let i = speech.i;
    while (i > 0 && a.character_start_times_seconds[i] > now) i--;
    while (i < a.characters.length - 1 && a.character_end_times_seconds[i] < now) i++;
    speech.i = i;
    if (now > a.character_end_times_seconds.at(-1)) return V.rest;
    const c = a.characters[i], v = viseme(c);
    if (v) return V[v];
    return /[.,!?;:—-]/.test(c) ? V.rest : V.M;   // pauses rest; the gap between words is a quick close
  }
  const mouth = { ...V.rest };
  function drawMouth(m) {
    const cx = 100, cy = 125, k = speech ? 1.35 : 1, w = m.w * k, u = m.u * k, d = m.d * k;
    const dPath = `M${cx - w} ${cy}C${cx - w * .6} ${cy - u} ${cx + w * .6} ${cy - u} ${cx + w} ${cy}C${cx + w * .6} ${cy + d} ${cx - w * .6} ${cy + d} ${cx - w} ${cy}Z`;
    mpaths.forEach(e => e.setAttribute('d', dPath));
    teeth.setAttribute('y', cy - u * .75 - 1); teeth.setAttribute('opacity', m.t);
    tongue.setAttribute('cy', cy + d * .75 - 1); tongue.setAttribute('rx', w * .6); tongue.setAttribute('opacity', clamp((d - 5) / 4, 0, 1));
  }

  // ---------- behaviour ----------
  // mode: intro (climb up + wave) → idle ⇄ sleep (→ wake → idle). Voice states override idle.
  const SLEEP_MS = opts.sleepMs || 90000;
  let mode = bar && !reduce.matches ? 'intro' : 'idle', modeT = performance.now(), idleBase = 'table', nextBase = 0, tilt = 0, nextTilt = 0, tap = 0, gesture = 0;
  let face = 'open', mood = null, front = false, prevLeft = null, slide = 0, seq = [], key = null;
  const go = m => { mode = m; modeT = performance.now(); };
  const busy = () => cls.contains('listening') || cls.contains('working') || cls.contains('speaking') || cls.contains('asking');

  function behave(t, dt) {
    const e = (t - modeT) / 1000, s = t / 1000;
    face = 'open'; mood = null;
    let mTarget = null;
    if (opts.face) { aim(POSES.stand, { hR: [146, 132] }); face = opts.face; return V.smile; }   // a fixed pose (the app icon: a wink and a wave)
    if (page) return pageBehave(t, s);
    if (!bar) {   // preview: stands and waves now and then
      const w = s % 9 < 2.2;
      aim(POSES.stand, w ? { hR: [150 + Math.sin(s * 11) * 8, 120] } : { lean: Math.sin(s * .9) * 2, head: Math.sin(s * .6) * 4 });
      if (w) { face = 'happy'; mTarget = V.smile; }
      return mTarget;
    }
    if (mode !== 'sleep' && mode !== 'wake' && busy()) lastActive = t;
    if (mode === 'intro') {
      if (e < .35) aim(POSES.hidden);
      else if (e < 1.7) { aim(POSES.peek); tx = e < 1 ? -.8 : .8; ty = .2; lastMove = t; }          // peeks up, looks left, right
      else if (e < 2.0) aim(POSES.peek, { hL: [70, 109] });                                        // slaps one hand on the edge…
      else if (e < 2.35) aim(POSES.peek, { hL: [70, 109], hR: [130, 109] });                       // …then the other
      else if (e < 2.9) { aim(POSES.table, { T: 30, hL: [70, 141], hR: [130, 141], lean: 0 }); mood = 'effort'; }   // pulls herself up
      else if (e < 4.9) {                                                                          // waves hello
        aim(POSES.table, { T: 16, head: -8 + Math.sin(e * 5) * 2, hR: [152 + Math.sin(e * 12) * 9, 112], front: 1 });
        face = 'happy'; mTarget = V.smile; tx = 0; ty = 0; lastMove = t;
      } else go('idle');
    }
    if (mode === 'idle') {
      if (!busy() && t - lastActive > SLEEP_MS) go('yawn');
      if (t > nextBase) { idleBase = ['table', 'table', 'cheeks', 'sitUp'][Math.floor(Math.random() * 4)]; nextBase = t + 7000 + Math.random() * 9000; }
      if (t > nextTilt) { tilt = (Math.random() * 2 - 1) * 7; nextTilt = t + 1800 + Math.random() * 3500; if (Math.random() < .25) tap = t; }
      let base = idleBase, o = { head: tilt, X: Math.sin(s * .7) * 2.5, lean: Math.sin(s * .45) * 2 };
      if (cls.contains('listening')) { base = 'sitUp'; o = { head: 6, lean: 4 }; mood = 'listen'; }
      else if (cls.contains('working') && !cls.contains('speaking')) {   // the shell keeps `working` on while she talks mid-task: talking wins
        base = 'sitUp'; o = { head: 3, hL: [86, 162 - 3 * Math.max(0, Math.sin(s * 19))], hR: [114, 162 - 3 * Math.max(0, Math.sin(s * 19 + 2))] };   // typing
      } else if (cls.contains('asking')) { base = 'sitUp'; o = { head: 12, hR: [124, 128], front: 1 }; mood = 'ask'; }   // finger to cheek, head tilted
      else if (cls.contains('speaking')) {
        base = 'sitUp'; o = { head: tilt * .5 + Math.sin(s * 2.3) * 3, lean: Math.sin(s * 1.7) * 2 };
        if (t > gesture + 2600 + Math.random() * 600) gesture = t;
        if (t - gesture < 1100) o.hR = [140, 146];   // an open hand, as people do when they explain
      } else if (t - tap < 1200) o[idleBase === 'cheeks' ? 'head' : 'hR'] = idleBase === 'cheeks' ? tilt + Math.sin(s * 9) * 3 : [118, 143 - 4 * Math.max(0, Math.sin(s * 16))];   // fingers drum
      aim(POSES[base], o);
    }
    // off to the page: she crouches, springs up over the strip, flips forward and dives down behind the toolbar
    if (mode === 'out') {
      if (e < .28) { aim(POSES.table, { T: 28, hL: [70, 141], hR: [130, 141] }); mood = 'effort'; }
      else if (e < .62) { aim(POSES.cheer, { T: -34, X: 10 }); face = 'happy'; mTarget = V.wow; tx = .3; ty = .6; lastMove = t; }
      else if (e < 1.25) { aim(POSES.jump, { T: 170, X: 24, rot: 200 }); face = 'happy'; mTarget = V.wow; }
      else go('away');
    }
    if (mode === 'away') aim(POSES.hidden, { T: 210, rot: 0 });   // deep enough that not even the halo shows over the edge   // she is on the page; the strip waits for her
    if (mode === 'seq') {   // a dance she made (chibi-animate): each keyframe holds until the next; springs blend between them
      key = seq.findLast(k => k.t <= e) || seq[0];
      aim(POSES[key.pose], key.o); face = key.face; mood = key.mood; if (key.mouth) mTarget = V[key.mouth];
      if (key.look) { [tx, ty] = key.look; lastMove = t; }
      lastActive = t;
      if (e > seq.at(-1).t + 1) { key = null; go('idle'); }
    }
    if (mode === 'yawn') {   // stretches, yawns, then flops over onto the bar
      if (e < 1.6) { aim(POSES.stretch); face = 'shut'; mTarget = V.yawn; }
      else if (e < 2.2) { aim(POSES.table); face = 'shut'; }
      else go('sleep');
    }
    if (mode === 'sleep') {
      aim(POSES.sleep, { lean: Math.sin(s * 1.3) * 1.2 });
      face = 'shut'; mTarget = { ...V.oh, d: 3 + Math.sin(s * 1.3) * 1.2 };
      if (busy() || t - lastActive < 500) go('wake');
    }
    if (mode === 'wake') {   // sits up, rubs an eye, stretches, settles
      if (e < .7) { aim(POSES.cheeks, { T: 2 }); face = 'shut'; }
      else if (e < 1.6) { aim(POSES.sitUp, { hL: [78, 106 + Math.sin(e * 18) * 3], front: 1 }); face = e < 1.2 ? 'shut' : 'open'; }
      else if (e < 2.6) { aim(POSES.stretch, { T: 4 }); mTarget = V.yawn; face = 'shut'; }
      else { lastActive = t; go('idle'); }
    }
    // when the tabs push her slot along, she leans into it and hops
    const left = el.getBoundingClientRect().left;
    if (prevLeft != null && dt > 0) slide += ((left - prevLeft) / dt - slide) * .2;
    prevLeft = left;
    if (Math.abs(slide) > 20) { ch.lean.t += clamp(-slide * .03, -10, 10); ch.T.t -= Math.min(6, Math.abs(slide) * .01); }
    return mTarget;
  }

  // ---------- on a web page: the guide (guide.js) picks an act and pins a point of her to the page; this is how each act moves ----------
  let act = { name: 'fall', t0: performance.now() }, swing = 0, pencilA = -32;
  function pageBehave(t, s) {
    const e = (t - act.t0) / 1000, n = act.name, wob = Math.sin(s * 2.1);
    const asking = cls.contains('asking'), listening = cls.contains('listening'), speaking = cls.contains('speaking');
    let m = null;
    if (n === 'fall') {        // windmilling arms, kicking legs, mouth open
      const f = Math.sin(s * 15);
      aim(POSES.fall, { hL: [42 + f * 10, 122 - f * 14], hR: [158 + f * 10, 122 + f * 14], legs: [22 + f * 12, 30 - f * 10, 22 - f * 12, 30 + f * 10], head: f * 4 });
      m = V.wow;
    } else if (n === 'crouch') { aim(POSES.crouch, { head: 6 }); mood = 'effort'; }
    else if (n === 'jump') { aim(POSES.jump, { head: -6 }); face = 'happy'; m = V.oh; }
    else if (n === 'land') {   // squash, then a little wobble while she gets her balance
      aim(POSES.land, { lean: Math.sin(e * 18) * 6 * Math.exp(-e * 5) });
      if (e < .35) { face = 'happy'; m = V.smile; }
    } else if (n === 'hang') { // dangles from the word by one hand and points up at it, legs swinging like a kid on a bar
      const amp = 16 * Math.exp(-e * .9) + 4, ph = e * 3.1;
      swing = Math.sin(ph) * amp;
      const wave = Math.sin(s * 9);
      // the whole body tips about 30° so it hangs straight under the gripping hand (the guide pins that hand), and swings there
      aim(POSES.hang, { rot: 24 + swing * .7, head: -20 - swing * .3, hR: speaking ? [150, 150] : [152 + wave * 8, 120 - Math.abs(wave) * 6],
        legs: [-20 + Math.sin(ph - .6) * 12, 14 + Math.sin(ph - 1.2) * 14, 22 - Math.sin(ph - .6) * 12, 6 - Math.sin(ph - 1.2) * 14] });
      if (!speaking && e < 1.2) { face = 'happy'; m = V.smile; }
    } else if (n === 'write') { // a giant pencil, pecking at the box; tongue out, eyes on the work
      const peck = Math.max(0, Math.sin(s * 17)), dx = Math.sin(s * 5.5) * 3;
      pencilA = -32 + peck * 7;
      const r = pencilA * Math.PI / 180, hR = [116 + dx, 212 + peck * 5];
      aim(POSES.write, { T: 6 + peck * 3, hR, hL: [hR[0] + 26 * Math.sin(r), hR[1] - 26 * Math.cos(r)], lean: dx * .6 - 4, head: 18 + Math.sin(s * 3) * 3 });
      if (!speaking) m = V.tongue;
    } else if (n === 'cheer') {
      const w = Math.sin(s * 14);
      aim(POSES.cheer, { hL: [50 + w * 6, 96 - Math.abs(w) * 6], hR: [150 - w * 6, 96 - Math.abs(w) * 6], T: -6 - Math.abs(Math.sin(e * 9)) * 6 });
      face = 'happy'; m = V.smile;
    } else if (n === 'stomp') { aim(POSES.stomp, { head: 8 }); mood = 'effort'; m = V.M; }
    else {                       // 'perch' / 'stand': on her spot, alive: breathing, swaying, reacting to the voice states
      const base = n === 'perch' ? POSES.perch : POSES.stand;
      let o = { lean: wob * 2, head: (n === 'perch' ? 10 : 0) + Math.sin(s * .8) * 4, T: Math.sin(s * 2.6) * 1.2 };
      if (n === 'perch') o.hL = [60 + Math.sin(s * 4) * 2, 230 + Math.max(0, Math.sin(s * 4)) * 5];   // jabbing a finger at the field
      if (asking) { aim(POSES.ponder, { head: 12 + wob * 3, lean: 3 }); mood = 'ask'; return m; }
      if (listening) o = { ...o, hR: [150, 112], head: -8, lean: -4 };                                 // hand cupped to her ear
      else if (speaking) {
        if (t > gesture + 2400 + Math.random() * 700) gesture = t;
        if (t - gesture < 1000) o.hR = [146, 160];
      }
      aim(base, o);
    }
    return m;
  }

  // ---------- one frame: behaviour → springs → forward kinematics ----------
  let last = performance.now();
  function frame(t) {
    if (!svg.isConnected) return;
    if (!opts.still) requestAnimationFrame(frame);
    if (el.dataset.off || !svg.getBoundingClientRect().width) { last = t; return; }   // hidden: no work
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    const mT = behave(t, dt);
    // which pose asked for her hands in front of her face
    const fr = page ? ['write', 'cheer', 'land', 'crouch'].includes(act.name) || (act.name === 'stand' && cls.contains('asking')) : mode === 'sleep' || (mode === 'intro' && (t - modeT) > 2900) || (mode === 'idle' && (cls.contains('asking') || (!busy() && POSES[idleBase].front)))
      || (mode === 'wake' && (t - modeT) > 700 && (t - modeT) < 1600) || (mode === 'seq' && !!key?.front);
    if (fr !== front) { front = fr; const s = front ? slot.front : slot.back; s.append(b.farmL, b.farmR); }

    // gaze
    if (cls.contains('working') && !cls.contains('speaking') && mode === 'idle') { tx = .2; ty = .8; }
    else if (mode === 'idle' && t - lastMove > 2500 && t > nextGlance) {
      tx = (Math.random() * 2 - 1) * .8; ty = (Math.random() * 2 - 1) * .4 + .1;
      if (Math.abs(tx) < .25) tx = tx < 0 ? -.35 : .35;
      nextGlance = t + 1400 + Math.random() * 2600;
    }
    const snap = reduce.matches, gk = snap ? 1 : 1 - Math.exp(-dt * 8);
    gx += (tx - gx) * gk; gy += (ty - gy) * gk;
    spring(dt, snap);

    // mouth: visemes snap fast, everything else eases
    const m = mT || mouthTarget(t) || (mood === 'ask' ? V.oh : mood === 'effort' ? V.M : V.rest), mk = 1 - Math.exp(-dt * (speech ? 28 : 12));
    for (const k in mouth) mouth[k] += (m[k] - mouth[k]) * mk;
    drawMouth(mouth);
    svg.classList.toggle('cb-shut-eyes', face === 'shut'); svg.classList.toggle('cb-happy-eyes', face === 'happy'); svg.classList.toggle('cb-wink', face === 'wink');
    svg.classList.toggle('cb-effort', mood === 'effort');

    // forward kinematics
    const X = ch.X.x, T = ch.T.x;
    const root = new DOMMatrix().translate(X, T).multiply(rotAt(ch.rot.x, 100, 210));
    const torso = root.multiply(rotAt(ch.lean.x, 100, 210));
    const head = torso.multiply(rotAt(ch.head.x + gx * 6, 100, 146)).translate(gx * 2, gy * 2);
    const set = (g, mtx) => g.setAttribute('transform', mstr(mtx));
    set(b.torso, torso); set(b.head, head); set(b.hairBack, head.translate(gx * -1.5, gy * -1));
    const tw = ch.rot.x + ch.lean.x;
    for (const [side, sx, bend] of [['L', 76, -1], ['R', 124, 1]]) {
      const Sw = torso.transformPoint({ x: sx, y: 156 }), P = root.transformPoint({ x: ch['h' + side + 'x'].x, y: ch['h' + side + 'y'].x });
      const [a1, a2] = ik(Sw, P, 28, 27, bend);
      const up = torso.multiply(rotAt(a1 - tw, sx, 156)), fore = up.multiply(rotAt(a2 - a1, sx, 184));
      set(b['uarm' + side], up); set(b['farm' + side], fore);
      world['h' + side] = fore.transformPoint({ x: sx, y: 211 });   // where the hand really is (IK may fall short of its target)
    }
    b.pencil.style.display = page && act.name === 'write' ? '' : 'none';
    if (page && act.name === 'write') set(b.pencil, new DOMMatrix().translate(world.hR.x, world.hR.y).rotate(pencilA).translate(-124, -196));   // gripped a third of the way down
    world.feet = root.transformPoint({ x: 100, y: 266 }); world.mid = root.transformPoint({ x: 100, y: 190 });
    for (const [side, hx, sg] of [['L', 89, 1], ['R', 111, -1]]) {
      const th = root.multiply(rotAt(sg * ch['t' + side].x, hx, 222));
      set(b['thigh' + side], th); set(b['shin' + side], th.multiply(rotAt(sg * ch['s' + side].x, hx, 242)));
    }
    const hp = head.transformPoint({ x: 100, y: 96 });
    set(b.fx, new DOMMatrix().translate(hp.x - 100, hp.y - 96));
    // the head-turn details, in head space
    p.ears.setAttribute('transform', `translate(${gx * -2.5} 0)`);
    p.feat.setAttribute('transform', `translate(${gx * 5} ${gy * 4})`);
    p.hairFront.setAttribute('transform', `translate(${gx * 2} ${gy * 1.5})`);
    p.acc.setAttribute('transform', `translate(${gx * 2} ${gy * 1})`);
    p.halo.setAttribute('transform', `translate(${gx * 3} 0)`);
    pupils.forEach(e => e.setAttribute('transform', `translate(${gx * 3.5} ${gy * 3})`));
    eyes[0].style.setProperty('--sx', 1 - Math.max(0, -gx) * .18);
    eyes[1].style.setProperty('--sx', 1 - Math.max(0, gx) * .18);
    el.classList.toggle('cb-asleep', mode === 'sleep' || mode === 'yawn');
    opts.onFrame?.(dt);
  }
  const world = { feet: { x: 100, y: 266 }, mid: { x: 100, y: 190 }, hR: { x: 124, y: 211 }, hL: { x: 76, y: 211 } };
  aim(page ? POSES.fall : mode === 'intro' ? POSES.hidden : bar ? POSES.table : POSES.stand); spring(0, true);
  requestAnimationFrame(frame);
  (function blink() {
    if (!svg.isConnected || opts.still) return;
    const once = () => { svg.classList.add('cb-blink'); setTimeout(() => svg.classList.remove('cb-blink'), 110); };
    if (mode !== 'sleep') { once(); if (Math.random() < .2) setTimeout(once, 260); }
    setTimeout(blink, 2200 + Math.random() * 3800);
  })();
  if (!opts.noPointer) addEventListener('pointermove', e => lookAt(e.clientX, e.clientY));
  return {
    setLook, lookAt, say,
    get mode() { return mode; },
    // page mode: start an act; pt(name) = where a pin point of her is right now, in client pixels
    act: name => { if (act.name !== name) act = { name, t0: performance.now() }; },
    get acting() { return act.name; },
    pt: name => { const m = svg.getScreenCTM(), q = world[name] || world.feet; return m ? new DOMPoint(q.x, q.y).matrixTransform(m) : { x: 0, y: 0 }; },
    play: m => { if (Array.isArray(m)) { seq = timeline(m); if (seq.length) go('seq'); } else if (['table', 'cheeks', 'sitUp'].includes(m)) { idleBase = m; nextBase = performance.now() + 30000; } else if (m === 'sleep') { lastActive = -1e9; go('yawn'); } else if (m === 'wake') lastActive = performance.now(); else go(m); }   // for tests and demos
  };
}

return { mount, PRESETS };
})();
