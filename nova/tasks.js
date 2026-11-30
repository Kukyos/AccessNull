// Task pills, docked on the right edge of the page. They belong to the browser, not to a tab:
// - small by default: a coloured nub (pulsing = working in front, spinning ring = in the background, red = needs you)
// - a new task shows itself in full for a moment, then tucks in
// - the pill of a task working in the tab you're on opens up; × folds it back (until it changes tab or finishes)
// - finished ones show a check, then leave (Nova keeps them in her 15-minute memory)
const list = document.getElementById('list');
const LABEL = { working: 'Working…', asking: 'Needs your answer', done: 'Done', queued: 'Up next', stopped: 'Stopped', error: 'Something went wrong', scheduled: 'Timer' };
const LINGER = 12000, PEEK = 3500; // a finished pill stays 12 s; a new one shows itself for 3.5 s
const RUNNING = ['working', 'asking', 'queued', 'scheduled'];
const pills = new Map(); // id -> li
const folded = new Set(), dismissed = new Set(), born = new Map(); // id -> when first seen
let last = [], activeId = null, lastSize = '';
const live = t => !dismissed.has(t.id) && t.state in LABEL && (RUNNING.includes(t.state) || Date.now() - (t.ended || t.t) < LINGER);
function pill(t) {
  let li = pills.get(t.id);
  if (!li) {
    li = document.createElement('li');
    li.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="label"><b></b> <span class="step"></span></span><button class="x" aria-label="Fold">×</button>';
    li.querySelector('.x').onclick = e => { e.stopPropagation(); folded.add(t.id); render(); };
    li.tabIndex = 0;
    li.onkeydown = e => { if (e.target === li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); li.click(); } };
    pills.set(t.id, li);
    born.set(t.id, Date.now());
  }
  const finished = !RUNNING.includes(t.state);
  const open = (Date.now() - born.get(t.id) < PEEK) || (finished && Date.now() - (t.ended || t.t) < PEEK) || (!finished && t.tab != null && t.tab === activeId && !folded.has(t.id));
  li.className = [t.state, t.bg && 'bg', t.repeat && 'repeat', open && 'open'].filter(Boolean).join(' ');
  // only what changed: this runs every second, and a rewritten line is read out again by screen readers
  const put = (e, v) => { if (e.textContent !== v) e.textContent = v; }, line = `${t.goal}: ${t.step || LABEL[t.state]}`;
  put(li.querySelector('b'), t.goal); put(li.querySelector('.step'), t.step || LABEL[t.state]);
  if (li.title !== line) li.ariaLabel = li.title = line;
  // a closed pill opens on click; an open one takes you to its tab (or goes away once finished)
  li.onclick = () => {
    if (!li.classList.contains('open')) { folded.delete(t.id); born.set(t.id, Date.now()); return render(); }
    if (t.tab != null && t.tab !== activeId) nova.switchTo(t.tab);
    else if (finished) { dismissed.add(t.id); render(); }
  };
  return li;
}
function render(tasks = last) {
  last = tasks;
  const shown = tasks.filter(live).slice(-6);
  const keep = new Set(shown.map(t => t.id));
  for (const [id, li] of pills) if (!keep.has(id)) { li.remove(); pills.delete(id); }
  shown.forEach((t, k) => { const li = pill(t); if (list.children[k] !== li) list.insertBefore(li, list.children[k] || null); });
  // the window gives this view exactly the pills' size, so the page around them stays clickable
  // (wide enough for an open pill before it slides out, or it would be clipped mid-way)
  requestAnimationFrame(() => {
    const anyOpen = [...pills.values()].some(li => li.classList.contains('open'));
    const size = shown.length ? `${anyOpen ? 364 : 44}x${Math.ceil(list.getBoundingClientRect().height) + 2}` : '0x0';
    if (size !== lastSize) { lastSize = size; const [w, h] = size.split('x').map(Number); nova.send('sideHeight', { w, h }); }
  });
}
// a task that moves to another tab is unfolded again
nova.on('tabs', m => { if (m.activeId !== activeId) { activeId = m.activeId; render(); } });
nova.on('brain', m => m.type === 'tasks' && render(m.tasks));
nova.getTasks().then(render);
setInterval(() => render(), 1000); // peeks tuck in, finished pills leave
// ---------- the browser's accent colour, same key as the shell ----------
nova.get('local', ['accent', 'theme']).then(s => paint(s));
nova.on('storage-changed', c => { if ('accent' in c || 'theme' in c) nova.get('local', ['accent', 'theme']).then(paint); });
function paint(s) {
  document.body.dataset.theme = ['mono', 'street', 'day', 'classic'].includes(s.theme) ? s.theme : 'mono';
  if (/^#[0-9a-f]{6}$/i.test(s.accent || '')) document.body.style.setProperty('--accent', s.accent); else document.body.style.removeProperty('--accent');
}
