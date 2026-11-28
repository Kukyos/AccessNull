// Nova's dashboard: the same storage keys her voice commands change, so the two never disagree.
const $ = id => document.getElementById(id);
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
const li = (main, sub, button, onClick) => {
  const el = document.createElement('li');
  const span = document.createElement('span');
  span.textContent = main;
  if (sub) span.appendChild(Object.assign(document.createElement('small'), { textContent: sub }));
  el.append(span);
  if (button) el.append(Object.assign(document.createElement('button'), { textContent: button, onclick: onClick }));
  return el;
};
// "anthropic/claude-haiku-5-5" → "Claude Haiku 5.5"
const pretty = m => m.split('/').pop().replace(/-(\d+)-(\d+)$/, ' $1.$2').split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
const empty = t => Object.assign(document.createElement('li'), { className: 'empty', textContent: t });

async function settings() {
  const s = await nova.get('local', ['personality', 'name', 'lang', 'narrate', 'tier', 'rate', 'wake', 'prefs', 'views', 'usage', 'sitePerms', 'keepDays', 'debugLogs']);
  const { confirm } = await nova.get('session', ['confirm']);
  const name = s.name || 'Nova';
  document.title = name;
  $('plan-who').textContent = name;
  $('title').textContent = name;
  if (document.activeElement !== $('name')) $('name').value = name;
  if (document.activeElement !== $('personality')) $('personality').value = s.personality || '';
  $('lang').value = s.lang || 'en-IN';
  $('wake').checked = s.wake !== 'off';
  $('confirm').checked = confirm !== 'off';
  $('narrate').checked = s.narrate !== 'off';
  for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-checked', String(b.dataset.tier === (s.tier || 'cheap')));
  $('rate').value = s.rate || 1;
  $('rate-out').textContent = `${(+$('rate').value).toFixed(1)}×`;

  // memory
  const prefs = s.prefs || [];
  $('prefs').replaceChildren(...(prefs.length ? prefs.map(p => li(p, '', 'Forget', () => nova.set('local', { prefs: prefs.filter(x => x !== p) }))) : [empty('Nothing yet. Try “remember that I like indie music”.')]));
  // saved looks
  const views = s.views || {};
  const hosts = Object.keys(views);
  $('views').replaceChildren(...(hosts.length ? hosts.map(h => li(h.replace(/^www\./, ''), [views[h].keep && `keeps only ${views[h].keep}`, ...(views[h].presets || [])].filter(Boolean).join(' · ') || 'saved look',
    'Show original', () => { const v = { ...views }; delete v[h]; nova.set('local', { views: v }); })) : [empty('None yet.')]));
  // site permissions
  const perms = Object.entries(s.sitePerms || {}).flatMap(([o, p]) => Object.entries(p).filter(([k]) => k.includes(':') || k !== 'media').map(([k, v]) => [o, k, v]));
  const what = k => ({ 'media:audio': 'microphone', 'media:video': 'camera', 'media:audio+video': 'microphone and camera', geolocation: 'location', notifications: 'notifications' })[k] || k;
  $('perms').replaceChildren(...(perms.length ? perms.map(([o, k, v]) => li(new URL(o).hostname.replace(/^www\./, ''), `${what(k)}: ${v ? 'allowed' : 'blocked'}`, 'Reset', () => {
    const all = structuredClone(s.sitePerms); delete all[o][k]; if (k.startsWith('media')) delete all[o].media; if (!Object.keys(all[o]).length) delete all[o]; nova.set('local', { sitePerms: all });
  })) : [empty('No site has asked yet.')]));
  $('keep').value = String(s.keepDays ?? 1);
  $('debug').checked = s.debugLogs === 'on';
  // use by model
  const models = Object.entries(s.usage?.models || {});
  let calls = 0, tokens = 0;
  $('models').tBodies[0].replaceChildren(...models.map(([m, u]) => {
    calls += u.calls; tokens += u.input + u.output;
    const tr = document.createElement('tr');
    for (const v of [pretty(m), u.calls, fmt(u.input), fmt(u.output)]) tr.appendChild(Object.assign(document.createElement('td'), { textContent: v }));
    return tr;
  }));
  $('models').hidden = !models.length;
  $('calls').textContent = calls;
  $('tokens').textContent = fmt(tokens);
  if (s.usage?.since) $('since').textContent = new Date(s.usage.since).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

async function live() {
  const b = await nova.dash('balance');
  $('balance').textContent = b?.balanceUsd != null ? `$${b.balanceUsd.toFixed(2)}` : 'offline';
  // cents matter here: a session is usually well under a dollar
  const usd = n => n == null ? '…' : n < 0.01 ? `$${n.toFixed(4)}` : n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`;
  $('spent-session').textContent = usd(b?.session);
  $('spent-today').textContent = usd(b?.today);
  if (b?.sessionSince) $('session-since').textContent = new Date(b.sessionSince).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sites = await nova.dash('sites');
  $('sites').replaceChildren(...(sites?.length ? sites.filter(x => x.session).slice(0, 30).map(x => li(x.site, '', 'Sign out', async () => { await nova.dash('signout', { site: x.site }); live(); })) : [empty('None yet.')]));
  if (sites?.length && !sites.some(x => x.session)) $('sites').replaceChildren(empty('None yet.'));
  const m = await nova.dash('models');
  if (m) $('model-names').textContent = `Quick: ${pretty(m.quick || '')}. Careful: ${pretty(m.careful || '')}.`;
}

$('name').onchange = e => { const n = e.target.value.trim().replace(/\b\w/g, c => c.toUpperCase()).slice(0, 24); if (n) nova.set('local', { name: n }); };
$('lang').onchange = e => nova.set('local', { lang: e.target.value });
$('personality').onchange = e => nova.set('local', { personality: e.target.value.trim().slice(0, 200) });
$('wake').onchange = e => nova.set('local', { wake: e.target.checked ? 'on' : 'off', wakeChosen: true });
$('confirm').onchange = e => nova.set('session', { confirm: e.target.checked ? 'on' : 'off' });
$('narrate').onchange = e => nova.set('local', { narrate: e.target.checked ? 'on' : 'off' });
$('rate').oninput = e => { $('rate-out').textContent = `${(+e.target.value).toFixed(1)}×`; nova.set('local', { rate: e.target.value }); };
for (const b of document.querySelectorAll('.seg button')) b.onclick = () => nova.set('local', { tier: b.dataset.tier });
$('add-pref').onsubmit = async e => {
  e.preventDefault();
  const v = $('pref').value.trim();
  if (!v) return;
  const { prefs = [] } = await nova.get('local', ['prefs']);
  await nova.set('local', { prefs: [...prefs, v] });
  $('pref').value = '';
};
$('tx').onclick = () => nova.dash('transcripts');
$('keep').onchange = e => nova.set('local', { keepDays: +e.target.value, ...(+e.target.value === 0 && { transcript: [] }) });
$('debug').onchange = e => nova.set('local', { debugLogs: e.target.checked ? 'on' : 'off' });
$('forget').onclick = async () => { if (confirm('Forget everything Nova keeps on this computer?')) await nova.dash('forget'); };
nova.onChange(() => settings());
settings();
live();
setInterval(live, 30000);
