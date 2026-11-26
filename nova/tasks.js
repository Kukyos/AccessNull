// Floating task pills: what's running, what's waiting, and what just finished (finished ones fade after a while).
const list = document.getElementById('list');
const STATE = { working: 'Working…', asking: 'Needs your answer', done: 'Done', queued: 'Up next', stopped: 'Stopped', error: 'Something went wrong' };
const LINGER = 25000; // a finished task stays this long, then slides away
let last = [];
const live = t => ['working', 'asking', 'queued'].includes(t.state) || Date.now() - (t.ended || t.t) < LINGER;
function render(tasks = last) {
  last = tasks;
  const shown = tasks.filter(live).slice(-6).reverse(); // newest on top
  list.replaceChildren(...shown.map(t => {
    const li = document.createElement('li');
    li.className = t.state;
    li.title = 'Click to dismiss';
    li.append(Object.assign(document.createElement('p'), { className: 'goal', textContent: t.goal }),
      Object.assign(document.createElement('p'), { className: 'step', textContent: t.step || STATE[t.state] }));
    li.onclick = () => { if (!['working', 'asking'].includes(t.state)) { t.ended = 0; t.t = 0; render(); } };
    return li;
  }));
  // the window gives this view exactly the pills' height, so the page below stays clickable
  nova.send('sideHeight', { h: shown.length ? Math.ceil(list.getBoundingClientRect().height) : 0 });
}
nova.on('brain', m => m.type === 'tasks' && render(m.tasks));
nova.getTasks().then(render);
setInterval(() => render(), 3000); // let finished pills go once they've lingered
