// The list under the address box. main.js sends 'suggest' with the rows and which one is picked; a press on a row is sent back.
const $ = id => document.getElementById(id), body = document.body;
const ICON = { search: '<circle cx="9" cy="9" r="5"/><path d="M13 13l4 4"/>', url: '<circle cx="10" cy="10" r="6.5"/><path d="M3.5 10h13"/>', history: '<circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/>', bookmark: '<path d="M10 3l2.1 4.4 4.8.6-3.5 3.3.9 4.7L10 13.7 5.7 16l.9-4.7L3.1 8l4.8-.6Z"/>' };
nova.on('suggest', ({ items, at }) => $('list').replaceChildren(...items.map((x, i) => {
  const r = Object.assign(document.createElement('div'), { className: 's' + (i === at ? ' on' : '') });
  r.innerHTML = `<svg viewBox="0 0 20 20">${ICON[x.kind] || ICON.url}</svg>`;
  r.append(Object.assign(document.createElement('b'), { textContent: x.title }), Object.assign(document.createElement('small'), { textContent: x.note || '' }));
  r.onmousedown = e => { e.preventDefault(); nova.send('suggest-pick', { i, newTab: e.button === 1 || e.ctrlKey || e.metaKey }); };
  return r;
})));
let style = {};
function look(s) {
  style = { ...style, ...s };
  body.dataset.theme = ['mono', 'street', 'day', 'classic'].includes(style.theme) ? style.theme : 'mono';
  if (/^#[0-9a-f]{6}$/i.test(style.accent || '')) body.style.setProperty('--accent', style.accent);
  else if (style.accent === 'ink') body.style.setProperty('--accent', 'var(--ink)');
  else body.style.removeProperty('--accent');
}
nova.get('local', ['theme', 'accent']).then(look);
nova.on('storage-changed', c => look(Object.fromEntries(['theme', 'accent'].filter(k => c[k]).map(k => [k, c[k].newValue]))));
