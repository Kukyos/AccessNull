// Floating task pills: what's running, what's waiting, and what just finished (finished ones fade after a while).
// Pills are kept and updated in place by task id: rebuilding them replayed the slide-in, so they blinked every update.
const list = document.getElementById('list');
const STATE = { working: 'Working…', asking: 'Needs your answer', done: 'Done', queued: 'Up next', stopped: 'Stopped', error: 'Something went wrong' };
const LINGER = 25000; // a finished task stays this long, then slides away
const dismissed = new Set(); // ids the user clicked away; survives the brain re-sending the list
const pills = new Map(); // id -> li
let last = [], lastH = -1;
const running = t => ['working', 'asking', 'queued'].includes(t.state);
const live = t => !dismissed.has(t.id) && (running(t) || (t.state in STATE && Date.now() - (t.ended || t.t) < LINGER));
function pill(t) {
  let li = pills.get(t.id);
  if (!li) {
    li = document.createElement('li');
    li.innerHTML = '<p class="goal"></p><p class="step"></p>';
    pills.set(t.id, li);
  }
  li.className = t.state + (t.bg ? ' bg' : '');
  li.title = t.tab ? 'Click to open its tab' : 'Click to dismiss';
  const goal = li.firstChild, step = li.lastChild;
  const tag = t.bg ? (t.repeat ? 'Repeating' : 'Background') : '';
  if (goal.dataset.v !== tag + t.goal) {
    goal.dataset.v = tag + t.goal;
    goal.replaceChildren(...(tag ? [Object.assign(document.createElement('span'), { className: 'tag', textContent: tag })] : []), t.goal);
  }
  const s = t.step || STATE[t.state];
  if (step.textContent !== s) step.textContent = s;
  // a background errand's pill opens its tab (and, once finished, goes away); any other finished pill just goes away
  li.onclick = () => {
    if (t.tab) nova.switchTo(t.tab);
    if (!['working', 'asking'].includes(t.state)) { dismissed.add(t.id); render(); }
  };
  return li;
}
function render(tasks = last) {
  last = tasks;
  const shown = tasks.filter(live).slice(-6).reverse(); // newest on top
  const keep = new Set(shown.map(t => t.id));
  for (const [id, li] of pills) if (!keep.has(id)) { li.remove(); pills.delete(id); }
  shown.forEach((t, k) => { const li = pill(t); if (list.children[k] !== li) list.insertBefore(li, list.children[k] || null); });
  // the window gives this view exactly the pills' height, so the page below stays clickable
  const h = shown.length ? Math.ceil(list.getBoundingClientRect().height) : 0;
  if (h !== lastH) { lastH = h; nova.send('sideHeight', { h }); }
}
nova.on('brain', m => m.type === 'tasks' && render(m.tasks));
nova.getTasks().then(render);
setInterval(() => render(), 3000); // let finished pills go once they've lingered
