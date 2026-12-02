// Assemble a portable Windows build of Novella: Electron's runtime + only the app files it needs. Never the keys.
const fs = require('fs'), path = require('path'); // npm run pack  →  dist/Novella (then zip it for a release)
const R = path.resolve(__dirname, '..', '..');
const B = path.join(R, 'dist'), O = B + '/Novella', A = O + '/resources/app';
fs.rmSync(B, { recursive: true, force: true });
fs.cpSync(R + '/browser/node_modules/electron/dist', O, { recursive: true });
fs.renameSync(O + '/electron.exe', O + '/Novella.exe');
const skip = /^(install-shortcut\.ps1|\.gitignore|package-lock\.json)$/;
fs.mkdirSync(A + '/browser/node_modules', { recursive: true });
for (const f of fs.readdirSync(R + '/browser', { withFileTypes: true })) if (f.isFile() && !skip.test(f.name)) fs.copyFileSync(`${R}/browser/${f.name}`, `${A}/browser/${f.name}`);
fs.cpSync(R + '/browser/pages', A + '/browser/pages', { recursive: true }); // Novella's own pages (start, settings, history…)
fs.cpSync(R + '/browser/skills', A + '/browser/skills', { recursive: true }); // the skills she ships with
// every production dependency npm knows about (a hand-kept list missed qrcode and baileys in 0.5)
const ls = (() => { try { return require('child_process').execSync('npm ls --omit=dev --all --parseable', { cwd: R + '/browser', encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return e.stdout || ''; } })();
for (const p of ls.split(/\r?\n/).filter(p => p.includes('node_modules') && fs.existsSync(p))) fs.cpSync(p, `${A}/browser/${path.relative(R + '/browser', p)}`, { recursive: true });
const missing = Object.keys(require('../package.json').dependencies).filter(d => !fs.existsSync(`${A}/browser/node_modules/${d}`));
if (missing.length) { console.error('missing from the build (run npm install):', missing.join(', ')); process.exit(1); }
const M ='models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01';
fs.cpSync(`${R}/browser/${M}`, `${A}/browser/${M}`, { recursive: true, filter: s => !/test_wavs/.test(s) });
if (fs.existsSync(R + '/browser/models/speaker')) fs.cpSync(R + '/browser/models/speaker', A + '/browser/models/speaker', { recursive: true }); // voice ID
if (fs.existsSync(R + '/browser/models/vad')) fs.cpSync(R + '/browser/models/vad', A + '/browser/models/vad', { recursive: true }); // calibrated hearing
fs.cpSync(R + '/extension', A + '/extension', { recursive: true, filter: s => !/keys\.local\.json$/.test(s) });
fs.writeFileSync(A + '/package.json', JSON.stringify({ name: 'novella', productName: 'Novella', version: require('../package.json').version, main: 'browser/main.js' }, null, 2));
// checks
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const all = walk(O);
const leaked = all.filter(f => /keys\.local\.json$/.test(f));
const mb = all.reduce((s, f) => s + fs.statSync(f).size, 0) / 1048576;
// any file in the app holding one of the real key values?
const keys = Object.values((fs.existsSync(R + '/extension/keys.local.json') ? JSON.parse(fs.readFileSync(R + '/extension/keys.local.json', 'utf8')) : {})).filter(v => typeof v === 'string' && v.length > 20);
const hits = walk(A).filter(f => fs.statSync(f).size < 5e6).filter(f => { const s = fs.readFileSync(f, 'latin1'); return keys.some(k => s.includes(k)); });
console.log({ files: all.length, mb: Math.round(mb), keysFile: leaked.length, filesContainingAKey: hits.length });
require('./fuses.cjs')(O + '/Novella.exe').then(() => console.log('cookie encryption on'), e => { console.error('fuses:', e.message); process.exitCode = 1; });
