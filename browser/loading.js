// The loading screen's words. main.js sends 'veil' with the site's name, or null when it goes away.
const $ = id => document.getElementById(id), body = document.body;
let timer = null;
nova.on('veil', m => {
  clearTimeout(timer);
  $('what').textContent = m ? `Opening ${m.name}` : '';
  $('slow').textContent = '';
  if (m) timer = setTimeout(() => { $('slow').textContent = `${m.name} is taking a while. Press Esc to stop.`; }, 8000);
});
let style = {};
function look(s) {
  style = { ...style, ...s };
  body.dataset.theme = ['mono', 'street', 'day', 'classic'].includes(style.theme) ? style.theme : 'mono';
  body.classList.toggle('calm', style.vibe === 'calm');
  if (/^#[0-9a-f]{6}$/i.test(style.accent || '')) body.style.setProperty('--accent', style.accent);
  else if (style.accent === 'ink') body.style.setProperty('--accent', 'var(--ink)');
  else body.style.removeProperty('--accent');
}
nova.get('local', ['theme', 'accent', 'vibe']).then(look);
nova.on('storage-changed', c => look(Object.fromEntries(['theme', 'accent', 'vibe'].filter(k => c[k]).map(k => [k, c[k].newValue]))));
