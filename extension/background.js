// AccessNull — the brain (Nova, the assistant). Lives in the service worker so a task survives page loads with no UI open.
// Pages show a small glass pill (content.js); voice plays from an offscreen document (offscreen.js).
import { run, activeTab, send, settle, matchLabel, needsConfirm, isEcho, look, goalLang, remodel, viewCommand, addressed, remember, unspell, STOP, isStop, politeCore, isDashboard, isNovellaAccount, wantsBackground, besideMedia, stripBackground, looksLikeRequest, yesNo, smallTalk, mayRead, aiMayRead, tabName, splitConcurrent, sealed, pick, askQuiz } from './agent.js';
import { parseMine } from './mine.js';
import { showcase, parseDemo, restore as demoRestore } from './showcase.js';

const LANGS = { 'en-IN': 'English', 'hi-IN': 'Hindi', 'ta-IN': 'Tamil', 'kn-IN': 'Kannada', 'te-IN': 'Telugu' };
// JS \b only knows ASCII letters, so Indian-script words sit outside it
// "talk to me in Hindi" / "हिंदी में बात करो": each language's name as people say it, in either script
const LANG_NAMES = { 'en-IN': /english|इंग्लिश|अंग्रेज़ी|अंग्रेजी|ஆங்கில|ಇಂಗ್ಲಿಷ್|ఇంగ్లీష్/i, 'hi-IN': /hindi|हिंदी|हिन्दी/i, 'ta-IN': /tamil|தமிழ்/i, 'kn-IN': /kannada|ಕನ್ನಡ/i, 'te-IN': /telugu|తెలుగు/i };
const SWITCHED = { 'en-IN': "Okay, I'll speak English now.", 'hi-IN': 'ठीक है, अब मैं हिंदी में बात करूँगी।', 'ta-IN': 'சரி, இனி தமிழில் பேசுகிறேன்.', 'kn-IN': 'ಸರಿ, ಇನ್ನು ಮುಂದೆ ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ.', 'te-IN': 'సరే, ఇకపై తెలుగులో మాట్లాడతాను.' };

let running = false, abort = false, speaking = 0, numbersOn = false;
let lastSaid = '', lastSpokeAt = 0; // echo guard: the mic hears our own voice
let pending = null; // { kind: 'confirm'|'ask', resolve }
let ui = { state: 'idle', text: '' }; // what the pill shows; re-sent to every page that loads mid-task
let taskTab = null;

// ---------- settings: keys.local.json (git-ignored) as defaults, options page overrides ----------
export async function getSettings() {
  const file = await fetch(chrome.runtime.getURL('keys.local.json')).then(r => r.json()).catch(() => ({}));
  const saved = await chrome.storage.local.get(null);
  delete saved.transcript;
  for (const k in saved) if (saved[k] === '') delete saved[k];
  const { confirm } = await chrome.storage.session.get('confirm'); // "just do what I say" lasts until the browser closes
  const s = { ...file, ...saved, confirm: confirm || 'on' };
  if (s.tier === 'smart') s.model = s.smartModel || s.model; // Quick (Haiku) unless the user picked Careful; a stuck task still steps up to Sonnet (agent.js)
  s.lang ||= 'en-IN';
  s.langName = LANGS[s.lang];
  s.rate = +s.rate || 1;
  return s;
}

// ---------- tasks: every instruction, what she's doing on it, how it ended (the browser shows these on the right) ----------
let tasks = [], current = null, queue = [], tseq = 0;
// plain copies: a repeating task carries its timer, which can't cross to the pills
// plain data only: a function (the demo's run) can't cross to the windows that draw the pills
const shown = () => tasks.slice(-20).map(({ repeat, extra, timer, run, ...t }) => ({ ...t, repeat: !!repeat }));
function publish() { chrome.runtime.sendMessage({ type: 'tasks', tasks: shown() }).catch(() => {}); }
function addTask(goal, state = 'working', step = '') {
  const t = { id: ++tseq, goal, state, step, t: Date.now() };
  tasks.push(t);
  publish();
  return t;
}

// ---------- pill ----------
async function show(state, text = '', extra = {}) {
  ui = { state, text, ...extra };
  if (current && state !== 'heard') { current.state = state === 'confirm' || state === 'ask' ? 'asking' : 'working'; if (text) current.step = text; publish(); }
  trace('ui', ui);
  const tab = taskTab ?? (await activeTab())?.id;
  if (tab != null) chrome.tabs.sendMessage(tab, { type: 'ui', ui }).catch(() => {});
  chrome.runtime.sendMessage({ type: 'ui', ui }).catch(() => {}); // the Nova browser's strip listens here
}

// timestamps of everything shown/spoken, read back by the demo recorder
// in-memory buffer: a get-then-set per entry raced and dropped lines written close together
let traceBuf = [];
const transcript = chrome.storage.local.get('transcript').then(r => r.transcript || []);
// "forget everything" / "don't keep": the cached copy empties too, or the next line would write it all back
chrome.storage.onChanged?.addListener(c => { if (c.transcript && !c.transcript.newValue?.length) transcript.then(a => { a.length = 0; }); });
function trace(kind, data) {
  const e = { t: Date.now() / 1000, kind, ...data };
  if (kind === 'log' && (data.level === 'error' || data.level === 'stop')) globalThis.chrome?.nova?.debug?.(data.level, data.text);
  // every step too (heard, said, planned, done), so a stuck task can be read back from NovellaBuilding's debug.log; never private tabs
  else if (!/^(ui|ignored)$/.test(kind) && !(kind === 'log' && data.level === 'think') && !globalThis.__novaNoLog?.()) globalThis.chrome?.nova?.debug?.(kind === 'log' ? data.level : kind, String(data.text || data.goal || '').slice(0, 600));
  traceBuf.push(e);
  traceBuf = traceBuf.slice(-400);
  chrome.storage.session.set({ trace: traceBuf });
  // the lasting transcript (settings page -> download): what was heard, said and planned, not pill redraws
  // private tabs and speech not meant for Nova never reach the lasting transcript
  if (kind !== 'ui' && kind !== 'ignored' && !globalThis.__novaNoLog?.()) transcript.then(a => { a.push(e); a.splice(0, a.length - 3000); chrome.storage.local.set({ transcript: a }); });
}

// ---------- voice out, via the offscreen document (service workers can't play audio) ----------
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Speak to the user' }).catch(() => {});
}
async function speak(text, { wait, local, secret } = {}) { // local: words off a private page, said by the computer's own voice. secret: not written down either
  if (!text) return;
  trace('say', { text: secret ? '(about your own page)' : text });
  await ensureOffscreen();
  const settings = await getSettings();
  speaking++;
  lastSaid = text.toLowerCase();
  const done = chrome.runtime.sendMessage({ target: 'offscreen', type: 'speak', text, settings: local ? { ...settings, localVoice: true } : settings })
    .catch(() => {}).finally(() => (speaking--, (lastSpokeAt = Date.now())));
  if (wait) await done;
}
async function hush() {
  if (await chrome.offscreen.hasDocument()) chrome.runtime.sendMessage({ target: 'offscreen', type: 'hush' }).catch(() => {});
}

// the browser asks the user things of its own (site permissions) through the same spoken yes/no
export const askUser = question => io.confirm(question);

// ---------- io for the agent loop ----------
const io = {
  say(text, opts) { show(running ? 'working' : 'done', text); if (!opts?.quiet) return speak(text, opts); },
  log(kind, text) {
    trace('log', { level: kind, text });
    if (kind === 'think' && ui.state !== 'working') show('working', ui.text || 'Working on it…');
    if (kind === 'error' || kind === 'stop') show('done', text);
  },
  async confirm(question) {
    do await freeSlot(); while (pending); // two asking at the same moment: the second finds it taken and waits on
    if (running && abort) return false; // stopped while waiting its turn: not asked any more
    const answered = new Promise(resolve => (pending = { kind: 'confirm', resolve })); // taken before speaking, so a background question can't slip in
    await show('confirm', question);
    await speak(question, { wait: true });
    const ok = await answered;
    await show('working', ok ? 'On it.' : 'Okay, not doing that.');
    return ok;
  },
  async ask(question, choices) { // choices: a quiz question, whose answer may well be words she has just read out
    do await freeSlot(); while (pending);
    if (running && abort) return 'stop';
    const answered = new Promise(resolve => (pending = { kind: 'ask', resolve, choices }));
    await show('ask', question);
    await speak(question, { wait: true });
    return answered;
  },
  aborted: () => abort,
  inbox: [], // what the user says while a task runs; the planner sees it next step
  set: setSetting,
  own: text => sayMine(text, { wait: true }), // about the user's own page: said here, never shown to the planner
};

// ---------- settings by voice: "speak Tamil", "just do what I say", "use a smarter model" ----------
async function setSetting(key, value) {
  const v = String(value ?? '').toLowerCase().trim();
  let msg;
  if (key === 'lang') {
    const lang = LANGS[value] ? value : Object.keys(LANG_NAMES).find(k => LANG_NAMES[k].test(v));
    if (!lang) msg = `I can speak ${Object.values(LANGS).join(', ')}.`;
    else await chrome.storage.local.set({ lang }), (msg = SWITCHED[lang]);
  } else if (key === 'confirm') {
    const off = /off|no|false|disable/.test(v);
    await chrome.storage.session.set({ confirm: off ? 'off' : 'on' });
    msg = off ? "Okay, I won't ask about small things. I still ask before money, sending, deleting, accounts and installs, and I never type passwords." : "Okay, I'll ask before anything that can't be undone.";
  } else if (key === 'narrate') {
    const off = /off|no|false|quiet|disable/.test(v);
    await chrome.storage.local.set({ narrate: off ? 'off' : 'on' });
    if (off) hush();
    msg = off ? "Okay, I'll work quietly and only speak when I have the answer." : "Okay, I'll tell you what I'm doing as I go.";
  } else if (key === 'announce') {
    const off = /off|no|false|quiet|disable/.test(v);
    await chrome.storage.local.set({ announce: off ? 'off' : 'on' });
    msg = off ? "Okay, when a task is done the task pill will show it. I'll still say answers." : "Okay, I'll tell you when each task is done.";
  } else if (key === 'model') {
    const tier = /smart|best|sonnet|better|power/.test(v) ? 'smart' : 'cheap';
    await chrome.storage.local.set({ tier });
    msg = tier === 'smart' ? 'Okay, using the smarter model. It costs a bit more.' : 'Okay, using the faster, cheaper model.';
  } else if (key === 'name') {
    const name = String(value).trim().replace(/\b\w/g, c => c.toUpperCase()).slice(0, 24);
    if (!name || ['stop', 'yes', 'no', 'okay'].includes(name.toLowerCase())) msg = "That name won't work. Pick another one.";
    else await chrome.storage.local.set({ name }), (msg = `Okay, I'm ${name} now. Say "${name}" and then what you want.`);
  } else if (key === 'personality') {
    const p = String(value ?? '').trim().slice(0, 200);
    await chrome.storage.local.set({ personality: p });
    msg = p ? `Okay. From now on I'll be ${p}.` : "Okay, I'm back to my usual self.";
  } else if (key === 'panel') {
    const on = !/off|no|false|hide/.test(v);
    await chrome.storage.local.set({ panel: on ? 'on' : 'off' });
    msg = on ? 'Here are your tasks.' : 'Task list hidden. Say "show tasks" to bring it back.';
  } else if (key === 'wake') {
    const on = !/off|no|false|disable/.test(v);
    await chrome.storage.local.set({ wake: on ? 'on' : 'off', wakeChosen: true });
    msg = on ? 'Okay, start with my name when you want me.' : "I'm staying on. I'll respond to anything you say.";
  } else if (key === 'talk') {
    const hold = !/open|free|off|always|everything|no/.test(v);
    await chrome.storage.local.set({ talkMode: hold ? 'hold' : 'open' });
    msg = hold ? 'Okay. Hold the space bar while you talk to me.' : "Okay, I'm listening hands-free again.";
  } else if (key === 'notes') {
    const off = /off|no|false|quiet|disable|stop/.test(v);
    await chrome.storage.local.set({ notes: off ? 'off' : 'on' });
    msg = off ? "Okay, I won't read out site notifications." : "Okay, I'll read out notifications from sites, like new messages.";
  } else if (key === 'rate') {
    const cur = (await getSettings()).rate;
    const rate = Math.min(1.6, Math.max(0.7, /fast|quick/.test(v) ? cur + 0.2 : /slow/.test(v) ? cur - 0.2 : +v || 1));
    await chrome.storage.local.set({ rate: String(rate) });
    msg = rate > cur ? "Okay, I'll speak faster." : rate < cur ? "Okay, I'll speak slower." : 'Okay.';
  } else if (key === 'theme') {
    const theme = /mono|black and white|plain|default/.test(v) ? 'mono' : /light|day|bright|white/.test(v) ? 'day' : /classic|original|old|soft/.test(v) ? 'classic' : /street|neon|loud/.test(v) ? 'street' : 'mono';
    await chrome.storage.local.set({ theme, customTheme: null }); // picking a theme also drops one she made (restyle-browser)
    msg = { mono: 'Okay, plain black and white.', day: 'Okay, the light theme.', classic: 'Okay, back to the classic look.', street: 'Okay, neon it is.' }[theme];
  } else if (key === 'accent') {
    const name = Object.keys(ACCENTS).find(k => v.includes(k));
    const hex = /^#[0-9a-f]{6}$/.test(v) ? v : ACCENTS[name];
    if (!hex) msg = `I can make the browser ${Object.keys(ACCENTS).slice(0, 9).join(', ')}.`;
    else { const { customTheme: ct } = await chrome.storage.local.get('customTheme'); if (ct?.['--accent']) { const { '--accent': _a, '--on-accent': _o, ...rest } = ct; await chrome.storage.local.set({ customTheme: rest }); } }
    if (hex) await chrome.storage.local.set({ accent: hex }), (msg = `Okay, the browser is ${name || 'that colour'} now.`);
  } else if (key === 'tabs') {
    const sideways = /side|left|vertical/.test(v);
    await chrome.storage.local.set({ tabLayout: sideways ? 'side' : 'top' });
    msg = sideways ? 'Your tabs are down the side now.' : 'Your tabs are back on top.';
  } else if (key === 'sidebar') {
    const side = /off|no|false|hide|remove/.test(v) ? 'off' : /right/.test(v) ? 'right' : 'left';
    await chrome.storage.local.set({ sidebar: side });
    msg = { off: 'Sidebar hidden. Say "show the sidebar" to bring it back.', left: 'The sidebar is on the left.', right: 'The sidebar is on the right.' }[side];
  } else if (key === 'bmbar') {
    const bm = /off|no|false|hide|never/.test(v) ? 'off' : /new ?tab|start/.test(v) ? 'newtab' : 'on';
    await chrome.storage.local.set({ bmbar: bm });
    msg = { off: 'Bookmarks bar hidden.', on: 'The bookmarks bar is on.', newtab: 'The bookmarks bar shows on new tabs.' }[bm];
  } else if (key === 'vibe') {
    const calm = /calm|quiet|off|less|down/.test(v);
    await chrome.storage.local.set({ vibe: calm ? 'calm' : 'loud' });
    msg = calm ? "Okay, I'll keep things still and quiet." : 'Okay, the full show.';
  } else if (key === 'wallpaper') {
    const W = ['plain', 'glow', 'burst', 'dots', 'dusk', 'sea', 'grid', 'paper'];
    const { wallpaper } = await chrome.storage.local.get('wallpaper');
    const named = W.find(w => v.includes(w)), next = named || W[(W.indexOf(wallpaper) + 1) % W.length];
    await chrome.storage.local.set({ wallpaper: next });
    msg = 'New wallpaper. Say it again for another.';
  } else if (key === 'voiceid') {
    const off = /off|no|false|disable|everyone|anyone/.test(v);
    const { voicePrint, voicePrintCal } = await chrome.storage.local.get(['voicePrint', 'voicePrintCal']);
    if (off) { await chrome.storage.local.set({ voiceIdOn: 'off', hearing: 'off' }); msg = "Okay, I'll listen to anyone again."; } // calibrated hearing too, or "anyone" would be untrue
    else if (voicePrintCal) { await chrome.storage.local.set({ hearing: 'on' }); msg = "Okay, I'll only listen to you."; }
    else if (!voicePrint?.length) { chrome.tabs.create({ url: 'nova://settings#nova' }); msg = "First I need to learn your voice. I've opened the page: read the three sentences out loud."; }
    else { await chrome.storage.local.set({ voiceIdOn: 'on' }); msg = "Okay, I'll only listen to you."; }
  } else if (key === 'calibrate') {
    chrome.tabs.create({ url: 'nova://calibrate' }); msg = "I've opened the calibration page. It takes about three minutes of reading aloud.";
  } else if (key === 'avatar') {
    const off = /off|no|false|hide/.test(v);
    await chrome.storage.local.set({ avatar: off ? 'off' : 'on' });
    msg = off ? "Okay, I'll stay out of sight. I'm still listening." : 'Here I am.';
  } else if (key === 'voice') {
    // a name ("George") or a feel ("softer", "a man's voice"); nothing recognised = the next one
    const { voiceId } = await chrome.storage.local.get('voiceId');
    const cur = VOICES.findIndex(x => x[0] === voiceId);
    const pick = VOICES.find(x => v.includes(x[1].toLowerCase())) || VOICES.find(x => x[2].test(v)) || VOICES[(cur + 1) % VOICES.length];
    await chrome.storage.local.set({ voiceId: pick[0] });
    msg = `${pick[3]} This is ${pick[1]}. Say "change your voice" for another.`;
  } else if (key === 'look') {
    // her character: a preset, hair, outfit, accessory, halo, or "<part> <colour>"
    const { look = {} } = await chrome.storage.local.get('look');
    const preset = Object.keys(LOOK.preset).find(k => v.includes(k)), part = Object.entries(LOOK.part).find(([w]) => v.includes(w));
    const HUES = { ...ACCENTS, black: '#1D1B26', white: '#EEF0F6', brown: '#5A3A2A', blonde: '#F2D16B', silver: '#C9CED6', grey: '#8A8F99', gray: '#8A8F99' };
    const colour = Object.keys(HUES).find(k => v.includes(k)), where = /eye/.test(v) ? 'eyes' : /streak|highlight/.test(v) ? 'streak' : /jacket|outfit|coat|clothes/.test(v) ? 'jacket' : /hair/.test(v) ? 'hair' : null;
    if (v === 'next') { const P = Object.values(LOOK.preset); await chrome.storage.local.set({ look: { preset: P[(P.indexOf(look.preset) + 1) % P.length] } }); msg = 'New look! Say it again for another.'; }
    else if (preset) await chrome.storage.local.set({ look: { preset: LOOK.preset[preset] } }), (msg = `How's this? The ${LOOK.preset[preset]} look.`);
    else if (part) await chrome.storage.local.set({ look: { ...look, [part[1][0]]: part[1][1] } }), (msg = 'How do I look?');
    else if (colour && where) await chrome.storage.local.set({ look: { ...look, c: { ...look.c, [where]: HUES[colour] } } }), (msg = `${colour[0].toUpperCase() + colour.slice(1)} ${where}. Cute?`);
    else msg = 'I can wear the Cyber, Neon Pop, Glitch or Street look, a bob, space buns, a wolf cut or a ponytail, a bomber, hoodie or tech vest, cat headphones, a visor or a star clip, and change my hair, streak, eye or jacket colour.';
  } else if (key === 'search') {
    const eng = /duck/.test(v) ? 'duckduckgo' : /bing/.test(v) ? 'bing' : /brave/.test(v) ? 'brave' : /google/.test(v) ? 'google' : null;
    if (!eng) msg = 'I can search with Google, DuckDuckGo, Bing or Brave.';
    else await chrome.storage.local.set({ search: eng }), (msg = `Okay, searching with ${{ google: 'Google', duckduckgo: 'DuckDuckGo', bing: 'Bing', brave: 'Brave' }[eng]}.`);
  } else if (key === 'startup') {
    const url = /\./.test(v) && !/\s/.test(v) ? (/^https?:/.test(v) ? v : 'https://' + v) : '';
    const st = url ? 'site' : /start|new ?tab|home/.test(v) ? 'start' : 'restore';
    await chrome.storage.local.set({ startup: st, ...(url && { startupUrl: url }) });
    msg = { site: `Okay, Novella will open ${url.replace(/^https?:\/\/(www\.)?/, '')} when it starts.`, start: 'Okay, Novella will open on the start page.', restore: 'Okay, Novella will open where you left off.' }[st];
  } else if (key === 'username') {
    const n = String(value ?? '').trim().replace(/\b\w/g, c => c.toUpperCase()).slice(0, 30);
    await chrome.storage.local.set({ userName: n });
    msg = n ? `Nice to meet you, ${n}.` : "Okay, I've forgotten your name.";
  } else if (key === 'keeplog') {
    const days = /nothing|never|don'?t|off|no\b|0/.test(v) ? 0 : /month|30/.test(v) ? 30 : /week|7/.test(v) ? 7 : 1;
    await chrome.storage.local.set({ keepDays: days, ...(!days && { transcript: [] }) });
    msg = days ? `Okay, I'll keep our conversation log for ${{ 1: 'a day', 7: 'a week', 30: 'a month' }[days]}.` : "Okay, I won't keep a log of what we say.";
  } else if (key === 'voiceidstrict') {
    const lvl = /relax|loose|easy|less/.test(v) ? 'relaxed' : /strict|more|tight/.test(v) ? 'strict' : 'normal';
    await chrome.storage.local.set({ voiceIdStrict: lvl, voiceIdGate: null }); // a mode by voice replaces an exact gate set in Settings
    msg = `Okay, voice ID is ${lvl} now.`;
  } else msg = `I can't change ${key}.`;
  trace('set', { text: `${key}=${v}` });
  return { msg, settings: await getSettings() };
}
// the common phrasings answered instantly; anything else reaches the planner's "set" action
const SETTING_CMDS = [
  [/^(just do (it|what i say)|(disable|turn off|remove) (the )?(guardrails|confirmations?|safety)|stop asking|don'?t ask( me)?)\b/, 'confirm', 'off'],
  [/^((enable|turn on) (the )?(guardrails|confirmations?|safety)|ask (me )?(first|before))\b/, 'confirm', 'on'],
  [/^(stop (screen )?(reading|narrating|talking so much)|be quiet|work quietly|less talking|don'?t narrate)\b/, 'narrate', 'off'],
  [/^(don'?t|stop|no need to) (tell|telling|announce|announcing|say|saying)( me)? (when|that) (you'?re|you are|it'?s|it is|the task is) (done|finished)\b/, 'announce', 'off'],
  [/^(tell|announce|say)( me)? (when|that) (you'?re|you are|it'?s|it is|the task is) (done|finished)\b/, 'announce', 'on'],
  [/^(start narrating|tell me what you'?re doing|narrate( again)?|keep me posted)\b/, 'narrate', 'on'],
  [/\b(use|switch to) (a |the )?(cheaper|faster|cheap|fast) model\b/, 'model', 'cheap'],
  [/\b(use|switch to) (a |the )?(smarter|better|best|smart|stronger) model\b/, 'model', 'smart'],
  [/^(speak|talk) (faster|quicker)\b/, 'rate', 'faster'],
  [/^(hide|close)( the| my)? (tasks|task list|task panel|task pills|list)\b/, 'panel', 'off'],
  [/^(show|open)( the| me| my)*( the)? (tasks|task list|task panel|task pills)\b/, 'panel', 'on'],
  // Novella's sidebar (bookmarks, history, apps), its bookmarks bar, its wallpaper and how loud it is
  [/^(hide|close|remove|turn off)( the| my)? side ?bar\b|^no side ?bar\b/, 'sidebar', 'off'],
  [/^(put|move|show)( the| my)? side ?bar (on|to) the right\b|^side ?bar (on the )?right\b/, 'sidebar', 'right'],
  [/^(put|move|show|open|bring back)( the| my)? side ?bar(?! (on|to) the right)( (on|to) the left)?\b|^side ?bar (on the )?left\b/, 'sidebar', 'left'],
  [/^(hide|remove|turn off)( the| my)? bookmarks? bar\b/, 'bmbar', 'off'],
  [/^(show|turn on|bring back)( the| my)? bookmarks? bar\b|^always show( the| my)? bookmarks\b/, 'bmbar', 'on'],
  [/^(tone it down|calm (it )?down|be (more )?calm|calm mode|quiet mode|less (animation|motion))\b/, 'vibe', 'calm'],
  [/^(go loud|be loud|loud mode|turn it up|more (animation|fun))\b/, 'vibe', 'loud'],
  [/^(turn off|disable|stop using) (the )?voice (id|identification|lock|match(ing)?)\b|^listen to (everyone|anyone|other people)\b/, 'voiceid', 'off'],
  [/^(turn on|enable|use) (the )?voice (id|identification|lock|match(ing)?)\b|^only (listen|respond) to (me|my voice)\b|^(learn|set up|record) my voice\b/, 'voiceid', 'on'],
  [/^(re)?calibrate (my |the |your )?(voice|mic(rophone)?|hearing|ears)\b/, 'calibrate', 'on'],
  [/^(change|switch|next|new|different)( my| the)? wallpaper\b|^change the background\b/, 'wallpaper', 'next'],
  [/^(push to talk|hold (the )?space( ?bar)? to (talk|speak)|use (the )?space( ?bar)?( to talk)?|only listen while i hold)\b/, 'talk', 'hold'],
  [/^(hands[- ]free( mode)?|open mic|stop (using )?(push|hold) to talk|no more (push|hold) to talk|listen without the space( ?bar)?)\b/, 'talk', 'open'],
  [/^(stay on|stay awake|keep listening|always on|don'?t go to sleep)\b/, 'wake', 'off'],
  [/^(only listen when i call you|go to sleep|stop listening to everything)\b/, 'wake', 'on'],
  [/^(reset|normal|default|go back to your (normal|usual))( your)? personality\b|^be (normal|yourself)( again)?$/, 'personality', ''],
  [/^(listen to everything|always listen|you don'?t need (your|my) name|stop waiting for your name)\b/, 'wake', 'off'],
  [/^(only (listen|respond|answer) when i say (your name|nova)|wait for your name|use your name)\b/, 'wake', 'on'],
  // any phrasing of "only when I say your name": "respond only when I call your name", "switch to name mode", "only answer if I say Nova"
  [/^(?!.*\b(don'?t|stop|no longer|not)\b)(?=.*\b(respond|listen|answer|react|reply|talk|wake up)\b)(?=.*\b(only|just)\b).*\b(when|if)\b.*\b(call|say|use|hear)\b.*\b(name|you|nova)\b|\bname[- ](mode|only|gate)\b|\bonly (listen|respond|answer|react) to (your|my|the) name\b/, 'wake', 'on'],
  [/\b(stop|don'?t) (waiting for|need(ing)?) (your|my|the) name\b|\b(respond|listen|answer) to everything\b|\bturn off (the )?name[- ]?(mode|gate)\b/, 'wake', 'off'],
  [/^(speak|talk) (slower|more slowly)\b/, 'rate', 'slower'],
  [/^(stop|don'?t) (reading|announcing|telling me)( out| me)? (the )?notifications\b|^(mute|silence) (the )?notifications\b/, 'notes', 'off'],
  [/^(read|announce|tell me)( out| me)? (the |my )?notifications\b/, 'notes', 'on'],
  // the browser's own look ("dark mode" alone stays the page restyle)
  [/^(put|move|show)( the| my)? tabs (on|to|down) the (side|left)\b|^(use )?(vertical|side) tabs\b|^tabs on the side\b/, 'tabs', 'side'],
  [/^(put|move)( the| my)? tabs (back )?(on|to|at|up) (the )?top\b|^(use )?(horizontal|top) tabs\b|^tabs on top\b/, 'tabs', 'top'],
  [/^((use|switch to|turn on) )?(the )?(light|day) theme\b|^make the browser (light|white|bright)\b/, 'theme', 'day'],
  [/^((use|switch to|turn on|go back to) )?(the )?(neon|street|loud) (theme|look)\b|^make the browser neon\b/, 'theme', 'street'],
  [/^((use|switch to|turn on|go back to) )?(the )?(dark|night|mono|black and white|plain|default) (theme|look)\b|^make the browser (dark|black|plain)\b/, 'theme', 'mono'], // "black and white" arrives as "black": clauses split on "and"
  [/^((use|switch to|go back to) )?(the )?(classic|original|old) (theme|look)\b/, 'theme', 'classic'],
  [/^(hide|remove)( your| the)? (avatar|character|chibi)\b|^hide yourself\b/, 'avatar', 'off'],
  [/^show( your| the)? (avatar|character|chibi)\b|^show yourself\b/, 'avatar', 'on'],
];
// her voices: ElevenLabs premade ids (the same list, with chips, is in browser/pages/settings.html), a feel to match, and her sample line
const VOICES = [
  ['cgSgspJ2msm6clMCkdW9', 'Jessica', /playful|cute|default|normal|usual|original|woman|female|girl/, "Hey, like my voice? I think it's pretty cute."],
  ['FGY2WhTYpPnrIDTdsKH5', 'Laura', /quirky|fun|excit|upbeat|energ/, "Ooh, hi! Pick me, pick me. I promise I'm fun."],
  ['EXAVITQu4vr4xnSDxMaL', 'Sarah', /soft|gentle|calm|quiet|kind/, "Hi there. I'll keep things calm and easy for you."],
  ['Xb7hH8MSUJpSbSDYk0k2', 'Alice', /crisp|british|clear|professional|serious/, 'Good day. Clear, quick and to the point. Shall we?'],
  ['pFZP5JQG7iQjIQuC4Bku', 'Lily', /velvet|smooth|elegant|posh|sultry/, 'Hello, darling. Shall I read you something lovely?'],
  ['SAz9YHcvj6GT2YYXdXww', 'River', /relax|chill|laid|neutral/, 'Hey. No rush. Just tell me what you need.'],
  ['N2lVS1w4EtoT3dr4eOWO', 'Callum', /mischie|cheeky|husky|trick|naughty/, "Heh. Like my voice? Bet you can't stop listening."],
  ['JBFqnCBsd6RMkjVDRZzb', 'George', /warm|deep|\b(male|man|guy|boy|old|grandpa)\b|story/, "Hello, friend. Pull up a chair, I'll walk you through it."],
];
// her character's parts by the words people use (browser/chibi.js has the art)
const LOOK = {
  preset: { cyber: 'Cyber', 'neon pop': 'Neon Pop', glitch: 'Glitch', street: 'Street' },
  part: { bob: ['hair', 'bob'], bun: ['hair', 'buns'], 'wolf': ['hair', 'spiky'], spiky: ['hair', 'spiky'], ponytail: ['hair', 'tail'], 'pony tail': ['hair', 'tail'],
    bomber: ['jacket', 'bomber'], hoodie: ['jacket', 'hoodie'], vest: ['jacket', 'vest'], headphone: ['acc', 'phones'], visor: ['acc', 'goggles'], goggle: ['acc', 'goggles'],
    star: ['acc', 'star'], 'no accessor': ['acc', 'none'], 'no halo': ['halo', 'off'], 'halo off': ['halo', 'off'], halo: ['halo', 'on'] },
};
// the browser's accent colours (the shell's swatches use the same values)
const ACCENTS = { lime: '#D4FF2A', yellow: '#FFD400', orange: '#FF7A1A', red: '#FF4545', pink: '#FF3B8D', purple: '#A66BFF', blue: '#4D8BFF', cyan: '#2AD4FF', green: '#3DFF8B',
  gold: '#FFD400', magenta: '#FF3B8D', violet: '#A66BFF', teal: '#2AD4FF' };
// "make the browser purple", "turn it pink", "change the colour to cyan"
const ACCENT = new RegExp(`^(?:please )?(?:make|turn|change|set|paint)(?: the)?(?: browser| theme| app| accent| colou?r| tabs| it)*(?: to| into)? (${Object.keys(ACCENTS).join('|')})\\b`);
// looser, as people actually say it: "can you, like, make this whole browser, like, something purple?" (the browser itself must be named)
const ACCENT_LOOSE = new RegExp(`\\b(?:make|turn|change|set|paint|colou?r)\\b.*\\b(?:browser|theme|accent)\\b.*?\\b(${Object.keys(ACCENTS).join('|')})\\b`);
// phrases can carry two settings: "stop screen reading and just do what I say"
const CLAUSES = t => t.split(/,|\band\b|\balso\b/).map(x => x.trim()).filter(Boolean);
const voiceSettingMatch = async t => CLAUSES(t).some(c => SETTING_CMDS.some(([re]) => re.test(c)));
// "call yourself Aria", "your name is Jarvis", "I'll call you Meera"
const RENAME = /^(?:please |okay |ok |so )?(?:call yourself|your (?:new )?name is(?: now)?|change your name to|rename yourself(?: to)?|(?:can|could|may) i call you|i(?:'?ll| will| want to| wanna| would like to|'?d like to) call you|let me call you|i(?:'?ll| will) name you|from now on (?:you are|you're|your name is|i'?ll call you)|be called)\s+([a-z\u0900-\u0dff]+(?:\s[a-z]+)?)(?:\s+(?:instead|now|from now on|please))?$/i;
const PERSONA = /^(?:please )?(?:change your personality to|your personality is(?: now)?|from now on,? be|be more|be a bit more|talk like|speak like|act like|sound like|i want you to be)\s+(.+)$/;
const VOICE_NAMES = VOICES.map(x => x[1].toLowerCase()).join('|');
// the whole rest of the sentence must be her hair or clothes: "put on some Bob Marley" is music, not a bob
const LOOK_ITEM = `(?:(?:cat |space |tech |star |wolf )?(?:${Object.keys(LOOK.part).concat(Object.keys(LOOK.preset)).join('|')})s?(?: cut| clip| look| outfit)?)`;
const FREE_SETTINGS = [
  [new RegExp(`^(?:change|switch|swap) (?:your|ur) voice(?: to (.+))?$|^(?:use|try|give me|switch to|talk in|speak in|talk with|speak with|use your) (?:a |an |the )?(.+?)(?:'s)? voice$|^(?:sound|talk|speak) like (${VOICE_NAMES})$`), 'voice'],
  [new RegExp(`^(?:wear|put on your|try on your|give yourself|change into|dress in) (?:a |an |the |your |some )?(${LOOK_ITEM})$`), 'look'],
  [/^(?:change|switch) your (?:look|outfit|style|clothes)(?: to (?:the )?(.+?)(?: look)?)?$/, 'look'],
  [/^(?:take off|remove|lose) (?:your |the )?(halo|headphones|visor|goggles|accessory|star clip)$/, 'look', null, w => /halo/.test(w) ? 'no halo' : 'no accessory'],
  [/^(?:make|change|turn|dye|colou?r) your (hair|eyes|streak|jacket|outfit)(?: colou?r)?(?: to)? (\w+)$/, 'look', null, (a, b) => `${a} ${b}`],
  [/^(?:use|switch to|search with|change (?:the )?search(?: engine)? to|make) (google|duckduckgo|duck duck go|bing|brave)(?: (?:for searching|for search|search|as (?:the |my )?(?:default )?search(?: engine)?))?$/, 'search'],
  [/^(?:open|start (?:with|on)|show) (.+?) when (?:novella|the browser|you|it|i) (?:starts?|opens?|launch(?:es)?|start (?:it|the browser|novella))$/, 'startup'],
  [/^(?:call me|my name is) ([a-z]+(?: [a-z]+)?)$/, 'username', /^(?!a |an |back|later|when|if|now|maybe)/],
];
async function freeSetting(t) {
  for (const [re, key, guard, shape] of FREE_SETTINGS) {
    const m = t.match(re);
    if (!m || (guard && !guard.test(key === 'username' ? m[1] : t))) continue;
    const got = m.slice(1).filter(Boolean);
    const r = await setSetting(key, shape ? shape(...got) : key === 'look' && !got.length ? 'next' : got.join(' ') || t);
    show('done', r.msg);
    speak(r.msg);
    return true;
  }
  return false;
}
async function voiceSetting(t) {
  if (await freeSetting(t)) return true; // before the personality: "talk like George" is his voice, not a persona
  const pm = !SETTING_CMDS.some(([re]) => re.test(t)) && t.match(PERSONA);
  if (pm) {
    const r = await setSetting('personality', /^(talk|speak|act|sound) like/.test(t) ? `like ${pm[1]}` : /^be (a bit )?more/.test(t) ? `more ${pm[1]}` : pm[1]);
    show('done', r.msg);
    speak(r.msg);
    return true;
  }
  const ac = t.match(ACCENT) || (!/\b(page|site|website|text|video)\b/.test(t) && t.match(ACCENT_LOOSE));
  if (ac) {
    const r = await setSetting('accent', ac[1]);
    show('done', r.msg);
    speak(r.msg);
    return true;
  }
  const rn = t.match(RENAME);
  if (rn) {
    const r = await setSetting('name', rn[1]);
    show('done', r.msg);
    speak(r.msg);
    return true;
  }
  const hits = [];
  for (const c of CLAUSES(t)) for (const [re, key, value] of SETTING_CMDS) if (re.test(c)) hits.push([key, value]);
  if (!hits.length) return false;
  const msgs = [];
  for (const [key, value] of hits) msgs.push((await setSetting(key, value)).msg);
  show('done', msgs.join(' '));
  speak(msgs.join(' '));
  return true;
}
// the single yes/no slot: whoever asks waits until nobody else's question is open
async function freeSlot(job = null) { while (pending && !(job?.abort)) await new Promise(r => setTimeout(r, 300)); }
function answer(value) {
  const p = pending;
  pending = null;
  p?.resolve(value);
}

// ---------- what the user said ----------
// what a follow-up request sounds like; chatter to someone else in the room ("so as you can see…") doesn't start this way
const FOLLOW_UP = /^((and|also|now|then|okay|ok|alright|all right|actually|like|so|no|wait|oh|hey)\s+)*(can you|could you|would you|will you|please|play|open|search|find|show|go|read|tell|what|who|where|when|how|why|is |are |add|buy|book|send|scroll|click|press|tap|make|keep|hide|close|switch|take|create|reply|type|check|look|describe|bigger|smaller|zoom|start|stop|pause|resume|skip|next|previous|put|turn|set|mute|unmute|increase|decrease|raise|lower|volume|full ?screen|exit|back|forward|refresh|reload|remember|forget|give|get|bring|move|select|choose|pick|download|save|share|copy|paste|delete|remove|sign|log|i want|i need|i'?d like|let'?s|try|do )/;
// ---------- the demo of Novella (showcase.js) ----------
let demoPill = null;
const demoIo = () => ({
  say: (t, o) => io.say(t, o), aborted: () => abort, get inbox() { return io.inbox; }, log: io.log,
  // nobody has to answer in a demo: after a while the question counts as a no (or a skip) and the show goes on
  async gate(q) { const t = setTimeout(() => pending?.kind === 'confirm' && ui.text === q && answer(false), 20000); try { return await io.confirm(q); } finally { clearTimeout(t); } },
  async question(q, choices) { const t = setTimeout(() => pending?.kind === 'ask' && ui.text === q && answer('skip'), 25000); try { return await io.ask(q, choices); } finally { clearTimeout(t); } },
  pill(text, state) { // a sample errand, taken off the list again: it never stays in her memory of what she did
    if (demoPill) tasks = tasks.filter(x => x !== demoPill);
    demoPill = text ? addTask(text, state, state === 'done' ? 'From ₹650, at 10 pm. A sample.' : 'Comparing three sites…') : null;
    if (demoPill && state === 'done') demoPill.ended = Date.now();
    publish();
  },
});
io.demo = async o => { if (!chrome.nova?.demoChips) return 0; if (current) current.show = true; return showcase(o, demoIo()); };
function startDemo(o) { const rec = Object.assign(addTask('Demo of Novella', 'queued', 'Up next'), { show: true, run: () => showcase(o, demoIo()) }); return startTask(rec.goal, rec); }
setTimeout(() => demoRestore().catch(() => {}), 1200); // closed in the middle of a demo last time: the settings come back

// ---------- the user's own page (browser/book.js): what they spent, drank, walked and slept ----------
let mineAt = 0, mineKind = 'spend', mineMute = false;
async function mine(p) {
  const B = chrome.nova.book, kind = p.kind || p.list?.[0]?.kind || mineKind;
  if (p.op === 'review') return startReview();
  mineAt = Date.now(); mineKind = kind;
  const r = p.op === 'add' ? await B('add', p.list) : p.op === 'undo' ? await B('undo') : p.op === 'goal' ? await B('goal', p.kind, p.n, p.per) : p.op === 'strip' ? await B('strip', p.kind, p.on)
    : p.op === 'page' ? await B('page') : await B('ask', kind, p.period, p.cat);
  return sayMine(r.text);
}
// "review my cards": the questions that are due, from before. No AI, so it costs nothing and works offline
function startReview() {
  const list = chrome.nova.learn('due');
  if (!list.length) { show('done', 'Nothing to review today.'); return speak('Nothing to review today.'); }
  const rec = Object.assign(addTask('Review my cards', 'queued', 'Up next'), { run: async io => {
    const out = await askQuiz(list, { io, move: chrome.nova.move, review: true });
    chrome.nova.learn('graded', out);
    if (!io.aborted() && out.length) await io.say(`${out.filter(x => x.ok).length} of ${out.length}. ${out.length < list.length ? 'The rest will wait.' : "That's all for today."}`);
  } });
  return startTask(rec.goal, rec);
}
// shown in the browser's own frame only (never sent to a page), and said by the computer's own voice unless the user chose hers
async function sayMine(text, { wait } = {}) {
  if (!running) chrome.runtime.sendMessage({ type: 'ui', ui: { state: 'done', text } }).catch(() => {});
  if ((await getSettings()).meVoice === 'nova') return speak(text, { secret: true, wait });
  if (chrome.nova?.sysVoice?.() !== false) return speak(text, { local: true, secret: true, wait });
  // a computer with no voice of its own: the words are on the screen, and she says only that much
  const line = mineMute ? "It's on your screen." : "It's on your screen. This computer has no voice of its own, and I don't send your numbers to mine. You can allow that on your page.";
  mineMute = true;
  return speak(line, { wait });
}

const FILLERS = /\b(uh+|um+|erm|hmm+|you know|like,)\s*/gi;
let engagedUntil = 0;
const CUT_MS = 8000; // said this soon after the last request started, without her name: the rest of that sentence
// a new request while one runs takes over: the old one stops at its next step and this one starts
// (merged: the old one was only the start of this sentence, so its pill goes)
function takeOver(goal, merged = false) {
  trace('note', { text: merged ? `heard the rest: ${goal}` : `taking over from: ${current?.goal}` });
  abort = true;
  hush();
  if (reading) reading.token = null;
  if (pending) answer(pending.kind === 'confirm' ? false : 'stop');
  if (merged && current) tasks = tasks.filter(x => x !== current);
  for (const q of queue.splice(0)) (q.state = 'stopped'), (q.step = 'Replaced.');
  queue.push(Object.assign(addTask(goal, 'queued', 'Up next'), { merged }));
  show('working', goal);
}
async function heard(text, typed = false) {
  // "Nova, …": with the name gate on (the browser's default) she only acts when spoken to, so a presenter
  // or a family member talking nearby never starts a task. Stop, yes/no and answers to her questions need no name.
  const myName = (await getSettings()).name || 'Nova';
  const rest = addressed(text, myName);
  if (rest !== null) text = rest;
  text = unspell(text); // "K U K Y O S" → "kukyos"
  const t = text.toLowerCase().replace(/[.!?,;:]+$/, '').trim(); // some recognisers add punctuation
  // her name on its own ("Nova." then a pause): answer, and listen for the request without the name
  if (!t) { if (rest !== null && !running) { engagedUntil = Date.now() + 12000; trace('heard', { text: myName }); speak('Yes?'); } return; }
  // a conversation: right after she speaks or is called, a follow-up that sounds like a request needs no name
  const followUp = (Date.now() < Math.max(engagedUntil, lastSpokeAt + 10000) && FOLLOW_UP.test(t.replace(FILLERS, '').replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()))
    || (running && current && !current.run && !current.show && Date.now() - current.started < CUT_MS); // the rest of a sentence a pause cut off
  const named = typed || rest !== null || followUp;
  // the user's own spending and health: answered here, with no AI, no task entry and no line in the log
  const own = !pending && chrome.nova?.book && (named || (await getSettings()).wake !== 'on') ? parseMine(politeCore(t) || t, { recent: Date.now() - mineAt < 90000 }) : null;
  if (own) {
    if (named) engagedUntil = Date.now() + 12000;
    if (rest === null && isEcho(t, lastSaid, speaking > 0, Date.now() - lastSpokeAt, false)) return trace('echo', {});
    trace('heard', { text: '(about your own page)' });
    return mine(own);
  }
  if (named) engagedUntil = Date.now() + 12000;
  if (named || pending || (await getSettings()).wake !== 'on') trace('heard', { text }); // talk not meant for her is never written down
  // "stop the video" means pause it, not "cancel everything"
  if (/^(stop|pause)( playing)?( the| this| my)? ?(video|music|song|movie|show|playback|playing)?$/.test(politeCore(t)) && /video|music|song|movie|show|playback|playing/.test(t) && (named || running || bgBusy() || speaking)) {
    const tab = await activeTab();
    const r = await send(tab.id, { type: 'act', action: { type: 'media', op: 'pause' } }).catch(() => null);
    if (r?.ok) return trace('heard', { text }), show('done', r.did);
  }
  // stop works with or without her name, mid-sentence politeness and all: it's the one word that must always work
  if (isStop(t) && !/^(stop|cancel|end) (checking|repeating)/.test(politeCore(t)) && !TIMER_OFF.test(politeCore(t)) && (reading?.token || speaking || !(await voiceSettingMatch(t)))) return stopAll(t); // while she's talking, "stop reading" means stop now, not a setting
  if (!pending && !named && (await getSettings()).wake === 'on') return trace('ignored', {}); // bystanders' words are not kept, not even in memory
  if (!pending && (await voiceSetting(t))) return addTask(text, 'done', ui.text); // "stop narrating" is a setting, not a stop
  // a command that starts with her name is the user, never her own voice coming back (she doesn't say her name);
  // a pending yes/no keeps the strict check, since "yes" alone carries no name
  if (!(pending?.choices && !speaking && pick(t, pending.choices) != null) && (rest === null || pending?.kind === 'confirm') && isEcho(t, lastSaid, speaking > 0, Date.now() - lastSpokeAt, pending?.kind === 'confirm')) return trace('echo', { text });

  if (pending?.kind === 'confirm') {
    const said = yesNo(t);
    if (said !== null) return answer(said);
    return io.say('Please say yes or no.');
  }
  if (pending?.kind === 'ask' && pending.job && looksLikeRequest(t) && t.split(/\s+/).length > 3) answer('(the user moved on to something else without answering: finish now with done, briefly)');
  else if (pending?.kind === 'ask') return show('working', text), answer(text);
  const chat = smallTalk(t);
  if (chat) return show('done', chat), speak(chat);
  // the user switched to a background task's tab: what they say now is about that task
  const watched = bgJobs.get((await activeTab())?.id);
  if (watched && !watched.ended && !running && !isStop(t) && !(await quick(t, true))) {
    watched.inbox.push(text);
    watched.rec.step = `You added: “${text}”`;
    publish();
    return show('working', `Noted: “${text}”`);
  }
  const demo = chrome.nova?.demoChips && chrome.nova.skills?.get('novella-demo') && parseDemo(politeCore(t));
  if (demo && !running) return startDemo(demo);
  if (running) {
    // questions about the screen are answered alongside the task; anything else steers it
    if (DESCRIBE.test(t)) return describe();
    if (/^(what are you doing|where are you|what'?s happening|status)/.test(t)) return speak(ui.text || "I'm working on it.");
    if (await quick(t, true)) return; // switch to it, timers, mute, find: browser things, not steering
    // a pause cut the sentence ("Nova, can you" … "open youtube and play X"): one request, started again whole
    // once per request, so her own voice coming back can never restart it over and over
    if (rest === null && current && !current.merged && !current.run && !current.show && Date.now() - current.started < CUT_MS) return takeOver(`${current.goal} ${text}`, true);
    // "also … in the background" is a second task beside this one, not a change to it (no tab state passed: only the spoken words count)
    if (wantsBackground(t)) return show('done', 'Doing that in the background. Say “switch to it” to see it.'), startBackground(text);
    const two = splitConcurrent(text);
    if (two) return startBackground(two.bg), takeOver(two.here);
    if (/^(actually|instead|no|nope|wait|make it|also|and|but|change|not|only|just|rather|sorry|oh)\b/.test(t) || (t.split(/\s+/).length <= 3 && !looksLikeRequest(t))) {
      io.inbox.push(text);
      if (current) { current.step = `You added: “${text}”`; publish(); }
      return; // the pill shows it; no voice for every remark
    }
    const here = await activeTab();
    if (wantsBackground(t, { audible: here?.audible, url: here?.url })) return show('done', 'Doing that in the background. Say “switch to it” to see it.'), startBackground(text);
    // anything else is a new request: it takes over now, like talking over a person
    return takeOver(besideMedia(text, { audible: here?.audible, url: here?.url }));
  }

  await show('heard', text);
  // said "in the background": that wins over quick commands and follow-ups, which would run it here (no tab state: only the words count)
  if (wantsBackground(t) && looksLikeRequest(t)) return show('done', 'Doing that in the background. Say “switch to it” to see it.'), startBackground(text);
  if (await quick(t)) return /^(clear|hide|dismiss|remove)\b.*\b(tasks|list|pills)\b/.test(t) || addTask(text, 'done', ui.text); // "clear the tasks" leaves no pill of its own
  // watching or listening to something: the errand runs in a tab of its own, and the video keeps playing
  const last = tasks.filter(x => x.ended && !x.repeat && x.state !== 'queued').at(-1);
  if (!looksLikeRequest(t) && last && Date.now() - last.ended < 90000) return startTask(`${text} (said right after my request "${String(last.goal).replace(/\s+\(said right after[\s\S]*$/, '')}", which you answered: "${String(last.step).slice(0, 240)}")`);
  const here = await activeTab();
  // two requests joined by "while": both at once, one in its own tab
  const two = splitConcurrent(text);
  if (two) return startBackground(two.bg), startTask(two.here);
  if (wantsBackground(t, { audible: here?.audible, url: here?.url })) return show('done', 'Doing that in the background. Say “switch to it” to see it.'), startBackground(text);
  startTask(besideMedia(text, { audible: here?.audible, url: here?.url }));
}

// ---------- read aloud ----------
const READ_CHUNK = 6; // paragraphs before pausing for "keep reading"
let reading = null; // { tab, list, next, token }
async function readAloud(resume = false) {
  const from = await activeTab(), tab = from?.id, local = !aiMayRead(from);
  if (!resume || !reading || reading.tab !== tab) {
    const list = await send(tab, { type: 'readable' }).catch(() => []);
    if (!list?.length) return io.say("I couldn't find anything to read here.");
    reading = { tab, list, next: 0 };
  }
  const token = (reading.token = Symbol());
  const end = Math.min(reading.list.length, reading.next + READ_CHUNK);
  trace('read', { from: reading.next, to: end });
  for (; reading.next < end; reading.next++) {
    if (reading.token !== token) return; // stopped or restarted
    const b = reading.list[reading.next];
    await send(tab, { type: 'highlight', i: b.i }).catch(() => {});
    show('reading', b.text.length > 90 ? b.text.slice(0, 88) + '…' : b.text);
    await speak(b.text, { wait: true, local });
  }
  if (reading.token !== token) return;
  await send(tab, { type: 'highlight', i: -1 }).catch(() => {});
  if (reading.next < reading.list.length) {
    show('idle', 'Say “keep reading” to go on.');
    speak('Say keep reading to go on.');
  } else {
    show('done', 'That’s the end of this page.');
    speak("That's the end of this page.");
    reading = null;
  }
}
io.readAloud = () => readAloud(false);

// Instant commands: no AI round trip.
// ---------- everyday browser features: zoom, print, PDF, picture-in-picture, bookmarks, download folder, clearing data ----------
async function featureCommand(t, tab, reply) {
  const B = chrome.nova?.browser;
  if (!B) return false;
  const run = async (op, arg) => { const r = await B(op, arg, tab.id); return reply(cap(r.ok ? r.did : r.error).replace(/\.?$/, '.')); };
  const cap = x => String(x || '').replace(/^./, c => c.toUpperCase());
  let m;
  if ((m = t.match(/^zoom (in|out)$|^(?:reset|undo) (?:the )?zoom$|^zoom (?:to |at )?(\d+)(?: ?%| percent)?$|^(?:normal|actual|default) size$/)))
    return run('zoom', m[1] || m[2] || 'reset');
  if (/^print( this| the page| this page| it)?$/.test(t)) {
    const p = (await B('printer', null, tab.id)).did;
    if (!p) return reply("There's no printer set up. I can save it as a PDF instead: say save as PDF.");
    return (await askUser(`Print this page on ${p}?`)) ? run('print') : reply('Okay, not printing.');
  }
  if (/^(save|download|export|keep)( this| the page| this page| it)?( as| to| into)( a)? pdf$|^(make|turn) (this|it|the page) into a pdf$/.test(t)) return run('pdf');
  if (/^(pop out|pop up|float|detach)( the| this)?( video)?$|^(picture in picture|mini ?player)( mode)?$|^(put|pop) (the|this) video (out|in a (small|mini) window)$|^(close|exit|end|stop) (the )?(picture in picture|mini ?player|pop out)$/.test(t)) return run('pip');
  if (/^(bookmark|favou?rite|star)( this| this page| it)?$|^(add|save) (this|it|this page) (to|in|as) (my )?(bookmarks?|favou?rites?)$/.test(t)) return run('bookmark');
  if (/^(remove|delete) (this|it|this page) from (my )?bookmarks$|^unbookmark( this| it)?$/.test(t)) return run('unbookmark');
  if ((m = t.match(/^(?:remove|delete) (?:the |my )?bookmark (?:for |called )?(.+)$/))) return run('unbookmark', m[1]);
  if (/^(what are|show|list|read)( me)? my (bookmarks|favou?rites)$|^what (have i|did i) bookmark(ed)?$/.test(t)) {
    const r = await B('bookmarks', null, tab.id);
    return reply(r.text === 'no bookmarks yet' ? 'You have no bookmarks yet.' : 'Your bookmarks: ' + r.text.split('\n').map(x => x.replace(/ \(.+\)$/, '')).join('; ') + '.');
  }
  if ((m = t.match(/^(?:open|go to|show me|take me to) (?:my )?bookmark(?:ed)? (?:for |called |page )?(.+)$|^(?:open|go to) (.+?) from (?:my )?bookmarks$/))) {
    const r = await B('find_bookmark', m[1] || m[2], tab.id);
    if (!r.ok) return false; // not a bookmark: maybe the planner knows the site
    await chrome.tabs.update(tab.id, { url: r.url });
    return reply(`Opening ${r.did}.`);
  }
  if ((m = t.match(/^(?:save|put|send|keep) (?:my |all )?(?:downloads|downloaded files|files i download) (?:to|in|into|on) (?:the |my )?(.+?)(?: folder)?$|^(?:change|set|move) (?:the |my )?download(?:s)? (?:folder|location|place) to (?:the |my )?(.+?)(?: folder)?$/)))
    return run('download_folder', m[1] || m[2]);
  if (/^(clear|delete|remove|wipe) (the |my )?(cookies|site data|data|saved data|cookies and data)( for| on| of| from)? (this|the) (site|page|website)$/.test(t)) {
    const host = (tab.url || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    return (await askUser(`Clear cookies and saved data for ${host}? You'll be signed out there.`)) ? run('clear_site') : reply('Okay, nothing cleared.');
  }
  // "go forward" on a video page with no forward page is the player's skip, so only a real forward page takes it here
  if (/^(go )?forward( a page| one page)?$|^next page$|^(go to the )?page forward$/.test(t) && (await B('forward', null, tab.id)).ok) return reply('Forward.');
  if (/^(reload|refresh)( the| this)?( page| tab| site)?$/.test(t)) return run('reload');
  if (/^(duplicate|copy|clone)( the| this)? tab$/.test(t)) return run('duplicate');
  if ((m = t.match(/^(?:open|show)(?: me)?(?: the| my)? (tasks|errands|bookmarks|history|downloads|notes)(?: (?:in|on) the side ?bar| panel)$|^(?:open|show)(?: me)?(?: the| my)? (notes|errands)$/))) return run('panel', m[1] || m[2]);
  if ((m = t.match(/^open (.+?) (?:in|on) the side ?bar$/))) return run('panel', m[1]);
  if (/^(add|pin|put) (this|this site|this page|it) (to|in|on) the side ?bar$/.test(t)) return run('add_app');
  if ((m = t.match(/^(?:remove|take|delete) (.+?) (?:from|off|out of) the side ?bar$/))) return run('remove_app', m[1]);
  if ((m = t.match(/^(?:import|bring over|copy)(?: my)? bookmarks from (chrome|edge)$/))) return run('import', m[1]);
  if (/^(run|start|open|redo|do)( the)? (setup|first[- ]run|welcome|walkthrough)( again)?$/.test(t)) return run('setup');
  if ((m = t.match(/^(?:add|put|write|jot down) (.+?) (?:to|in|into|on) (?:my |the )?notes$|^(?:take a )?note(?: that|:)? (.+)$/))) return run('note', m[1] || m[2]);
  if (/^(read|what'?s in|what are)( me)? my notes$/.test(t)) { const r = await B('note', '', tab.id); return reply(r.text === 'the notes are empty' ? 'Your notes are empty.' : r.text); }
  if ((m = t.match(/^(?:clear|delete|erase|wipe) (?:my |the )?(?:browsing )?history(?: (?:from |for )?(today|the last hour|everything|all))?$/))) {
    const arg = m[1] === 'today' ? 'today' : m[1] === 'the last hour' ? 'hour' : 'all';
    return (await askUser(`Delete ${arg === 'all' ? 'all your' : arg === 'today' ? "today's" : "the last hour's"} browsing history?`)) ? run('clear_history', arg) : reply('Okay, kept it.');
  }
  return false;
}

// ---------- media in any tab ----------
const MEDIA_OPS = [[/^(pause|stop)( the| this| that)?( video| music| song| playing| playback| audio)?( for now)?$|^stop playing( the video| the music)?$/, 'pause'],
  [/^(play|resume|unpause|continue)( the| this| that)?( video| music| song| playing| audio)?$/, 'play'], [/^mute( it| that| the video| the sound| the music)?$/, 'mute'], [/^unmute( it| that| the video| the music)?$/, 'unmute'],
  [/^(turn (the )?volume up|turn it up|volume up|louder|increase (the )?volume|make it louder)$/, 'volume', 'up'],
  [/^(turn (the )?volume down|turn it down|volume down|quieter|softer|lower (the )?volume|decrease (the )?volume|make it quieter)$/, 'volume', 'down'],
  [/^(restart|start over|play from the (start|beginning)|go to the (start|beginning))( it| the video| the song)?$/, 'seek', '0'],
  [/^((put|make|go|play)( it| the video| this)?( in| into)? full ?screen|full ?screen)$/, 'fullscreen'], [/^(exit|leave|close|get out of)( the)? full ?screen$/, 'exit_fullscreen']];
const WORD_NUM = { five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90 };
export function parseMedia(t) {
  for (const [re, op, value] of MEDIA_OPS) if (re.test(t)) return { op, value };
  // "skip ahead 30 seconds", "go back 10", "fast forward a minute", "rewind"
  const sk = t.match(/^(?:(skip|go|jump|fast[- ]?forward|forward|move)(?: it)?(?: ahead| forward| forwards)|(fast[- ]?forward|forward)|(?:go |skip |jump |move )?back(?:wards)?|rewind)(?: by)?(?: (\d+|a|an|one|five|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety)(?: (seconds?|secs?|s|minutes?|mins?))?)?$/);
  if (sk) {
    const back = !sk[1] && !sk[2];
    if (back && !sk[3] && !/^rewind/.test(t)) return null; // a bare "go back" is the page's back button
    let n = +sk[3] || WORD_NUM[sk[3]] || (/^(a|an|one)$/.test(sk[3] || '') ? 1 : 10);
    if (/^min/.test(sk[4] || '') || (/^(a|an)$/.test(sk[3] || '') && !sk[4])) n *= 60;
    return { op: 'seek', value: (back ? '-' : '+') + n };
  }
  return null;
}
// which tab a media command means: the one named ("in the other tab", "on YouTube", "in tab 2"); else this one if it
// has a player; else whatever is making sound; for "play", a tab with a paused player
const SITES = 'youtube|spotify|soundcloud|netflix|prime video|hotstar|jiosaavn|gaana|wynk|twitch|vimeo';
const MEDIA_WHERE = new RegExp(`\\s+(?:in|on|from|of)\\s+(?:the\\s+|my\\s+)?(other|background|first|second|third|last|\\d+|[\\w.]+(?:\\s[\\w.]+)?)\\s+tab$|\\s+(?:in|on|of)\\s+(?:the\\s+)?(${SITES})$`);
export function mediaTarget(t) {
  const bare = t.match(new RegExp(`^(pause|play|resume|mute|unmute|stop)\\s+(?:the\\s+)?(${SITES})$`));
  if (bare) return { core: bare[1], where: bare[2] };
  // "unmute the youtube tab", "pause the other tab", "volume down in tab 2"
  const named = t.match(/^(.+?)\s+(?:the\s+|my\s+)?(other|background|[\w.]+)\s+tab$/) || t.match(/^(.+?)\s+(?:in|on)\s+tab\s+(\d+)$/);
  if (named && parseMedia(named[1].replace(/\s+(in|on|of)$/, ''))) return { core: named[1].replace(/\s+(in|on|of)$/, ''), where: named[2].toLowerCase() };
  const m = t.match(MEDIA_WHERE);
  return m ? { core: t.slice(0, m.index).trim(), where: (m[1] || m[2]).toLowerCase() } : { core: t, where: null };
}
async function mediaCommand(t, here) {
  const { core, where } = mediaTarget(t);
  const cmd = parseMedia(core);
  if (!cmd) return null;
  const info = id => send(id, { type: 'act', action: { type: 'media', op: 'info' } }).catch(() => null);
  const all = await chrome.tabs.query({});
  let target;
  if (where) {
    const win = all.filter(x => x.windowId === here.windowId);
    const ord = { first: 1, second: 2, third: 3, last: win.length }[where] || +where;
    if (/^(other|background)$/.test(where)) {
      const others = all.filter(x => x.id !== here.id).sort((a, b) => (b.audible - a.audible) || ((b.lastAccessed || 0) - (a.lastAccessed || 0)));
      for (const x of others) if ((await info(x.id))?.ok) { target = x; break; }
    } else if (ord) target = win[ord - 1];
    else target = all.find(x => `${x.title} ${x.url}`.toLowerCase().includes(where.replace(/\s+/g, '')) || (x.title || '').toLowerCase().includes(where));
    if (!target) return /^(other|background)$/.test(where) ? 'No other tab has a video or music.' : `I can't find a ${where} tab.`;
  } else {
    if ((await info(here.id))?.ok) target = here;
    else if (cmd.op === 'play') { for (const x of all) if ((await info(x.id))?.paused) { target = x; break; } }
    else target = all.find(x => x.audible);
    if (!target) return null; // nothing to act on: the planner works it out (it may be "play" on a page with a play button)
  }
  const r = cmd.op === 'volume' && chrome.nova?.volume ? await chrome.nova.volume(target.id, cmd.value)
    : (cmd.op === 'fullscreen' || cmd.op === 'exit_fullscreen') && chrome.nova ? await chrome.nova.fullscreen(target.id, cmd.op === 'fullscreen')
    : await send(target.id, { type: 'act', action: { type: 'media', ...cmd } }).catch(() => ({ ok: false }));
  if (!r?.ok) return target.id === here.id ? null : 'That tab has no video or music I can control.';
  // no voice for the tab in front (the video speaks for itself); for another tab, a short word saying which one
  if (target.id === here.id) show('done', r.did);
  else { const name = (tabName(target) || 'the other tab').replace(/ - YouTube$/, ''); show('done', `${name}: ${r.did}`); speak({ pause: 'Paused', play: 'Playing', mute: 'Muted', unmute: 'Unmuted' }[cmd.op] ? `${{ pause: 'Paused', play: 'Playing', mute: 'Muted', unmute: 'Unmuted' }[cmd.op]} ${name.slice(0, 40)}.` : 'Done.'); }
  return true;
}

async function quick(t, onlyBrowser = false) {
  // "can you close all the tabs now, please?" is the same instant command as "close all the tabs"
  t = t.replace(/^((can|could|would|will) you|please)\s+/, '').replace(/\s+(please|now|for me)$/g, '').replace(/[?.!]+$/, '').trim();
  const tab = await activeTab();
  const reply = text => (show('done', text), speak(text), true);
  if (await browserQuick(t, tab, reply)) return true;
  if (onlyBrowser) return false;
  const num = t.match(/^(?:click|press|tap|open)\s+(?:number\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/);
  if (num) {
    const n = +num[1] || ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].indexOf(num[1]) + 1;
    const r = await send(tab.id, { type: 'label', i: n });
    if (!r?.label) return reply(`There's no number ${n}.`);
    if (needsConfirm({ type: 'click' }, { label: r.label }, tab.url) && !(await io.confirm(`"${r.label}" may not be undoable. Should I go ahead?`))) return reply('Okay, not doing that.');
    await send(tab.id, { type: 'act', action: { type: 'click', i: n, expect: r.label } });
    reply(`Clicked ${r.label}.`);
    await settle(tab.id);
    if (numbersOn) await send(tab.id, { type: 'snapshot', marks: true });
    return true;
  }
  const scroll = t.match(/^scroll (up|down|to the top|to the bottom)$/);
  if (scroll) {
    const dir = { 'to the top': 'top', 'to the bottom': 'bottom' }[scroll[1]] || scroll[1];
    await send(tab.id, { type: 'act', action: { type: 'scroll', dir } });
    if (numbersOn) await send(tab.id, { type: 'snapshot', marks: true });
    return show('idle'), true;
  }
  if (/^go back$/.test(t)) return chrome.tabs.goBack(tab.id), show('idle'), true;
  if (/^(read (it|this|this page|the page|it to me|this to me|to me)|start reading)$/.test(t)) return readAloud(false), true;
  if (/^(keep reading|continue reading|go on|continue|carry on)$/.test(t)) return readAloud(true), true;
  const nums = t.match(/^(show|hide) (the )?numbers$/);
  if (nums) {
    numbersOn = nums[1] === 'show';
    await send(tab.id, numbersOn ? { type: 'snapshot', marks: true } : { type: 'clearMarks' }).catch(() => {});
    return show('idle'), true;
  }
  // language switch: "speak Hindi", "talk to me in Tamil", "हिंदी में बात करो". Whole short phrase only, so "search Tamil talk shows" stays a task
  const en = t.match(/^(?:please |can you |now )?(?:speak|talk|reply|answer|switch)(?: to me| with me)?(?: in| to)? (\S+)(?: language)?(?: please| now| from now on)?$/);
  const indic = t.split(/\s+/).length <= 5 && /बात|बोल|பேசு|ಮಾತನಾಡ|మాట్లాడ/.test(t);
  if (en || indic) {
    const lang = Object.keys(LANG_NAMES).find(k => LANG_NAMES[k].test(en ? en[1] : t));
    if (lang) {
      await chrome.storage.local.set({ lang }); // the page's recogniser restarts in the new language (content.js)
      return reply(SWITCHED[lang]);
    }
  }
  // describe what's on screen (photos, charts, pages with no text): the vision model, no planner step
  if (DESCRIBE.test(t)) return describe(), true;
  // pinned tabs and tab groups: instant
  if (chrome.nova?.groups) {
    const G = async (op, name) => { const r = chrome.nova.groups(op, name, tab.id); return reply(r.ok ? r.did.replace(/^./, c => c.toUpperCase()) + '.' : r.error.replace(/^./, c => c.toUpperCase()) + '.'); };
    let g;
    if (/^pin (this|the|this) tab$|^pin (it|this)$/.test(t)) return G('pin');
    if (/^unpin (this|the) tab$|^unpin (it|this)$/.test(t)) return G('unpin');
    if (/^(stack|group|organi[sz]e|sort|tidy)( up)?( all)?( my| the)? tabs( by site| by website)?$/.test(t)) return G('stack');
    if ((g = t.match(/^(?:put|move|add) (?:this tab|this|it) (?:in|into|to) (?:a |the )?(?:new )?(?:group )?(?:called |named )?(.+?)(?: group)?$|^group (?:this tab|this|it) (?:as|under|into|in) (?:a |the )?(?:group )?(?:called |named )?(.+?)(?: group)?$/))) return G('group', g[1] || g[2]);
    if (/^ungroup (all|everything|every group|all tabs)$/.test(t)) return G('ungroup', 'all');
    if ((g = t.match(/^(collapse|hide|fold|expand|show|open|unfold|close|ungroup|remove) (?:the |my )?(.+?) group$/))) {
      const op = { collapse: 'collapse', hide: 'collapse', fold: 'collapse', expand: 'expand', show: 'expand', open: 'expand', unfold: 'expand', close: 'close_group', ungroup: 'ungroup', remove: 'ungroup' }[g[1]];
      return G(op, g[2]);
    }
    if (/^(take|remove) (this tab|it|this) out of (its|the|this) group$|^ungroup (this|it|this tab)$/.test(t)) return G('ungroup');
    if (/^(what|which) (tab )?groups( do i have| are there)?$|^(list|read|show)( me)? my (tab )?groups$/.test(t)) {
      const r = chrome.nova.groups('list');
      return reply(r.text === 'no groups' ? 'You have no tab groups.' : r.text.split('\n').join('. ') + '.');
    }
  }
  // everyday browser features (features.js in the browser): instant, no planner
  const feat = await featureCommand(t, tab, reply);
  if (feat) return true;
  // the video or music, in this tab or another: done at once, like pressing the button yourself.
  // "pause the video in the other tab", "mute YouTube", "skip ahead 30 seconds", "what's playing"
  const vol = t.match(/^(?:(?:re-?)?(?:decrease|lower|reduce|cut|turn down|drop)(?: the)? volume (?:by )?(half|50 ?(?:%|percent))|(half|halve)(?: the)? volume|(double)(?: the)? volume|(?:set |turn |put |change )?(?:the )?volume (?:to |at )(\d+)(?: percent| %|%)?)$/);
  if (vol && chrome.nova?.volume) {
    const r = await chrome.nova.volume(tab.id, vol[1] || vol[2] ? 'half' : vol[3] ? 'double' : vol[4]);
    if (r?.ok) return show('done', r.did.replace(/^volume /, 'Volume ')), true;
  }
  if (/^what('s| is)( this| that)?( song| video| music)?( (is )?playing)?( now)?$|^what am i (listening to|watching)$/.test(t)) {
    const loud = (await chrome.tabs.query({})).filter(x => x.audible);
    return reply(loud.length ? loud.map(x => tabName(x).replace(/ - YouTube$/, '')).join(', and ') : 'Nothing is playing.');
  }
  const media = await mediaCommand(t, tab);
  if (media) return media === true || reply(media);
  if (/^skip( the| this)?( ad| ads| advert)?$/.test(t)) {
    const snap = await send(tab.id, { type: 'snapshot', marks: false });
    const el = matchLabel('skip', snap.elements);
    if (el) { await send(tab.id, { type: 'act', action: { type: 'click', i: el.i } }); return show('done', 'Skipped.'), true; }
  }
  // tabs, the dashboard and memory: done at once, no model call
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, last: -1 };
  const tabsNow = () => chrome.tabs.query({ currentWindow: true });
  if (/^(open |make |create |start )?(a |an )?(new|empty|blank)( empty| blank| new)? tab( please)?$/.test(t)) return chrome.tabs.create({}), reply('New tab.');
  if (/^close (this|the|current|that)? ?tab( please)?$/.test(t)) return (await chrome.tabs.remove(tab.id)) === false ? reply('Okay, it stays open.') : reply('Closed it.');
  const then = t.match(/\b(?:and|then|,)\s+(?:then\s+)?((?:just\s+)?(?:open|show|go to|take me to|search|play|find|check|bring up).+)$/)?.[1]; // the rest of "close all the tabs and open …"
  const andThen = said => { reply(said); if (then) setTimeout(() => heard(then, true), 300); return true; };
  if (/^close (all )?(the )?other tabs/.test(t)) { const o = (await tabsNow()).filter(x => x.id !== tab.id).map(x => x.id); await chrome.tabs.remove(o); return andThen(`Closed ${o.length} tabs.`); }
  if (/^close (all|every|all of)( the| those| these| my)? tabs/.test(t)) { const all = (await tabsNow()).map(x => x.id); await chrome.tabs.create({}); await chrome.tabs.remove(all); return andThen(`Closed all ${all.length} tabs.`); }
  if (/^(go to |switch to )?(the )?(next|previous) tab$/.test(t)) {
    const all = await tabsNow(); const k = all.findIndex(x => x.id === tab.id);
    const to = all[(k + (/next/.test(t) ? 1 : -1) + all.length) % all.length];
    await chrome.tabs.update(to.id, { active: true }); return reply(to.title || 'Done.');
  }
  const tn = t.match(/^(?:go to|switch to|open) (?:the )?(?:tab (\d+|\w+)|(\w+) tab)$/);
  if (tn && (+(tn[1] || tn[2]) || NUM[tn[1] || tn[2]])) {
    const all = await tabsNow(); const n = +(tn[1] || tn[2]) || NUM[tn[1] || tn[2]];
    const to = n === -1 ? all.at(-1) : all[n - 1];
    if (!to) return reply(`There are only ${all.length} tabs.`);
    await chrome.tabs.update(to.id, { active: true }); return reply(to.title || 'Done.');
  }
  const tt = t.match(/^(?:go to|switch to|go back to) (?:the |my )?(.+?) tab$/);
  if (tt) {
    const to = (await tabsNow()).find(x => (x.title + ' ' + x.url).toLowerCase().includes(tt[1]));
    if (to) { await chrome.tabs.update(to.id, { active: true }); return reply(to.title); }
  }
  if (/^(open|show)( me)? (the |my )?downloads?( folder)?$/.test(t) && chrome.nova) return chrome.nova.openDownloads(), reply('Opening your downloads folder.');
  if (chrome.nova?.openAccount && isNovellaAccount(t)) return chrome.nova.openAccount(), reply('Here is your Novella account.');
  if (isDashboard(t) && /\b(spent|spend|spending|cost|costs|balance|credits)\b/.test(t) && chrome.nova?.spend) {
    const s = await chrome.nova.spend();
    await chrome.nova.openDashboard('plan'); // straight to the Spending card
    if (!s) return reply("Here is my dashboard. I couldn't reach Speko for the numbers just now.");
    const usd = n => n < 0.01 ? 'less than a cent' : n < 1 ? `${Math.round(n * 100)} cents` : `$${n.toFixed(2)}`;
    return reply(`This session cost ${usd(s.session)}, today ${usd(s.today)}. $${s.balanceUsd.toFixed(2)} left.`);
  }
  if (isDashboard(t)) {
    await (chrome.nova ? chrome.nova.openDashboard() : chrome.tabs.create({ url: chrome.runtime.getURL('options.html') }));
    return reply('Here is my dashboard.');
  }
  if (chrome.nova?.skills && aboutSkill(t, () => chrome.nova.skills.all().map(s => s.name))) return false; // the planner's, with make-a-skill: not something to remember or forget
  const rem = t.match(/^(?:please )?remember (?:that )?(.+)$/);
  if (rem) return reply(`Okay, I'll remember: ${(await remember(rem[1])).replace(/^remembered: /, '')}.`);
  const fg = t.match(/^(?:please )?forget (?:that |about )?(.+)$/);
  if (fg) {
    const { prefs = [] } = await chrome.storage.local.get('prefs');
    // the memory that has every word said; failing that, every word that carries meaning. "I like tea" must not take "I like window seats"
    const wordsOf = x => x.toLowerCase().split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);
    const SMALL = new Set("a an the i i'm me my mine you your it its is am are was be that this those these about and or of to in on for with like likes want have has do don't please always never".split(' '));
    const said = wordsOf(fg[1]), meant = said.filter(w => !SMALL.has(w));
    const has = list => prefs.filter(p => list.every(w => wordsOf(p).includes(w)));
    const gone = !meant.length ? [] : has(said).length ? has(said) : has(meant);
    const keep = prefs.filter(p => !gone.includes(p));
    await chrome.storage.local.set({ prefs: keep });
    return reply(prefs.length > keep.length ? 'Okay, forgotten.' : "I didn't have that saved.");
  }
  // "bigger text", "dark mode", "keep only the article", "always show this site like this": Nova restyles the page
  const vc = viewCommand(t);
  if (vc) {
    show('working', vc.keep ? 'Reshaping the page…' : 'Restyling…');
    if (vc.keep && !(await mayRead(tab, io))) return reply("Okay, I won't read this private tab.");
    const r = await remodel(tab.id, await getSettings(), vc).catch(() => ({ say: "Sorry, I couldn't change this page." }));
    return reply(r.say);
  }
  // "click sign in": matched locally. Unmatched commands fall through to the agent.
  const named = t.match(/^(?:click|press|tap|select|choose)\s+(?:on\s+)?(?:the\s+)?(.+?)(?:\s+button|\s+link)?$/);
  if (named) {
    const snap = await send(tab.id, { type: 'snapshot', marks: numbersOn });
    const el = matchLabel(named[1], snap.elements);
    if (!el) return (await getSettings()).apiKey ? false : reply(`I couldn't find ${named[1]} here.`);
    if (needsConfirm({ type: 'click' }, el, tab.url) && !(await io.confirm(`"${el.label}" may not be undoable. Should I go ahead?`))) return reply('Okay, not doing that.');
    await send(tab.id, { type: 'act', action: { type: 'click', i: el.i, expect: el.label } });
    return reply(`Clicked ${el.label}.`);
  }
  return false;
}

const DESCRIBE = /^(describe|read the screen|what('?s| is) (in |on )?(the |this |my )?(screen|page|picture|image|photo)|what do you see|what am i looking at|स्क्रीन पर क्या|यह क्या है)/;
async function describe() {
  const tab = await activeTab();
  if (!(await mayRead(tab, io))) return io.say(sealed(tab.url) ? "That page is yours alone, so I don't send it anywhere to describe it." : "Okay, I won't read this private tab.");
  if (!running) show('working', 'Looking…');
  const settings = await getSettings();
  try {
    const text = await look({ settings, windowId: tab.windowId, prompt: `Describe this screen for someone who is blind, in under 70 words, as a friend would. If there is a main photo or image, describe it first: who or what is in it, colours, mood, any text in it. Then say what the page is and what can be done here. Reply in ${settings.langName}.${settings.personality ? ` Speak in this personality: ${settings.personality}.` : ''}` });
    if (!running) show('done', text);
    return speak(text);
  } catch {
    return speak("Sorry, I couldn't see the screen just now.");
  }
}

async function startTask(goal, task = null) {
  // two requests heard at once both got past the "is she busy" check: the second waits its turn
  if (running) {
    const rec = task || addTask(goal, 'queued', 'Up next');
    rec.state = 'queued';
    queue.push(rec);
    return publish();
  }
  running = true; // taken before anything is awaited, so a "stop" from here on is kept
  abort = false;
  io.inbox = [];
  current = task || addTask(goal, 'working', 'Thinking…');
  current.state = 'working';
  current.started = Date.now();
  const settings = await getSettings().catch(() => ({}));
  if (!settings.apiKey && !current.run) {
    for (const t of [current, ...queue.splice(0)]) Object.assign(t, { state: 'error', step: 'No AI API key yet.', ended: Date.now() });
    running = false;
    current = null;
    publish();
    chrome.runtime.openOptionsPage();
    return io.say("Add an AI API key in Nova's settings first.");
  }
  // answer in the language of this request: Indian scripts, or Hinglish typed by the English recogniser
  const spoken = goalLang(goal);
  if (spoken) settings.langName = spoken;
  settings.showMarks = numbersOn;
  taskTab = (await activeTab().catch(() => null))?.id;
  if (current) current.tab ??= taskTab; // its pill opens up whenever this tab is in front
  // keep the worker alive through slow model calls and long confirmations
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  trace('task', { goal });
  try {
    await (current.run ? current.run(io) : run(goal, settings, io));
  } catch (e) {
    io.log('error', 'Something went wrong. Please try again.');
    speak('Something went wrong. Please try again.');
    console.error(e);
    current.failed = true;
  } finally {
    clearInterval(alive);
    running = false;
    taskTab = null;
    trace('end', {});
    if (ui.state === 'working') show('done', ui.text); // the last thing she said stays readable
    current.state = abort ? 'stopped' : current.failed ? 'error' : 'done';
    current.ended = Date.now();
    current.step = abort ? 'Stopped.' : ui.text;
    current.ended = Date.now();
    current = null;
    publish();
    const next = queue.shift();
    if (next) startTask(next.goal, next); // a stop empties the queue itself: whatever is in it was asked for after
  }
}

function stopAll(t = '') {
  // "stop" ends what's in front of the user; background errands keep going unless nothing else was happening,
  // or the user says "stop everything" / "cancel the background task"
  const bgToo = /\b(all|everything|every ?thing|background|both|errands?|checking)\b/.test(t);
  if (bgToo) for (const j of bgJobs.values()) if (!j.ended) j.abort = true;
  if (bgToo) tasks = tasks.filter(x => ['working', 'asking', 'scheduled'].includes(x.state)); // timers still go off, so they stay listed: "cancel the timer" ends them
  if (bgToo) { for (const q of bgQueue.splice(0)) (q.state = 'stopped'), (q.step = 'Cancelled.'); dropTriggers(repeats.map(r => r.trigger).filter(Boolean)); for (const r of repeats.splice(0)) clearInterval(r.timer); }
  abort = true;
  for (const q of queue.splice(0)) (q.state = 'stopped'), (q.step = 'Cancelled.');
  publish();
  if (reading) reading.token = null;
  hush();
  activeTab().then(t => t?.id != null && chrome.tabs.sendMessage(t.id, { type: 'clearMarks' }).catch(() => {}));
  if (pending) answer(pending.kind === 'confirm' ? false : 'stop');
  show('done', 'Stopped.');
}

// ---------- background tasks: an errand in its own hidden tab, side by side with whatever the user is doing ----------
// Quiet while it works (its pill shows the steps); it speaks only its answer, and questions wait for a free moment.
// The safety gate is the same code path: a background task that reaches "Pay" or a password box asks, or hands over.
const BG_MAX = 2; // each one is a planner loop on the user's bill
const bgJobs = new Map(); // tabId -> job
const bgQueue = [];
let lastBg = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bgBusy = () => [...bgJobs.values()].some(j => !j.ended) || bgQueue.length > 0;
const shortGoal = g => { const w = stripBackground(g).replace(/^(nova,?\s*)?(please |can you |could you )/i, '').split(/\s+/); return w.slice(0, 7).join(' ') + (w.length > 7 ? '…' : ''); };

async function startBackground(goal, rec = null, extra = '') {
  rec ||= addTask(stripBackground(goal), 'queued', 'Starting in the background…');
  rec.bg = true;
  if ([...bgJobs.values()].filter(j => !j.ended).length >= BG_MAX) {
    rec.step = 'Waiting: two errands are already running.';
    bgQueue.push(Object.assign(rec, { extra }));
    publish();
    return speak("I'm already running two errands. This one starts as soon as one finishes.");
  }
  const settings = await getSettings();
  if (!settings.apiKey) return io.say("Add an AI API key in Nova's settings first.");
  const spoken = goalLang(goal);
  if (spoken) settings.langName = spoken;
  Object.assign(settings, { background: true, narrate: 'off', showMarks: false });
  const tab = await chrome.tabs.create({ active: false }); // never pulls the user off their page
  const job = { rec, tab: tab.id, abort: false, inbox: [], ended: false, prefix: '' };
  bgJobs.set(tab.id, job);
  lastBg = job;
  chrome.nova?.busy?.(tab.id, true);
  Object.assign(rec, { state: 'working', step: 'Working in the background…', tab: tab.id });
  publish();
  if (!running && !rec.repeat && !rec.auto) speak('On it, in the background.');
  const label = shortGoal(goal);
  const quietTurn = async () => { while ((pending || speaking > 0) && !job.abort) await sleep(400); }; // then the slot is taken with no await in between
  const jio = {
    tabId: () => job.tab,
    step: text => { if (!job.ended) { rec.step = text; publish(); } },
    say(text, opts) {
      rec.step = text;
      publish();
      if (rec.repeat && /^nothing new\b/i.test(text)) return trace('log', { level: 'bg', text: `[bg ${rec.id}] nothing new` });
      if (job.prefix && !running && !pending) show('done', text); // the answer replaces "doing that in the background"
      if (!opts?.quiet) return speak(job.prefix ? `${job.prefix} ${text}` : text, opts);
    },
    log(kind, text) {
      trace('log', { level: kind, text: `[bg ${rec.id}] ${text}` });
      if (kind === 'done') job.prefix = 'From the background:';
      if (kind === 'error' || kind === 'stop') job.prefix = `About “${label}”:`;
    },
    // a question from the background waits until the user isn't already answering one, then names its task
    async confirm(question) {
      Object.assign(rec, { state: 'asking', step: question }); publish();
      do await quietTurn(); while (pending && !job.abort);
      if (job.abort) return false; // stopped while waiting its turn: never ask, never act
      const before = ui;
      const answered = new Promise(resolve => (pending = { kind: 'confirm', resolve, job }));
      await show('confirm', `${label}: ${question}`);
      speak(`About “${label}”: ${question}`);
      const line = new AbortController();
      const ok = await Promise.race([answered, byPhone(`About ${label}: ${question}`, job, line.signal, rec)]);
      line.abort(); // answered at the computer first: the phone stops ringing
      if (pending?.job === job) pending = null;
      Object.assign(rec, { state: 'working', step: ok ? 'On it.' : 'Stopped there.' }); publish();
      if (running) show(before.state, before.text); else show('done', ok ? 'On it.' : 'Okay, not doing that.');
      return ok;
    },
    async ask(question) {
      Object.assign(rec, { state: 'asking', step: question }); publish();
      do await quietTurn(); while (pending && !job.abort);
      if (job.abort) return 'stop';
      const before = ui;
      const answered = new Promise(resolve => (pending = { kind: 'ask', resolve, job }));
      await show('ask', `${label}: ${question}`);
      speak(`About “${label}”: ${question}`);
      const line = new AbortController();
      const reply = await Promise.race([answered, (rec.via === 'whatsapp' ? byChat(question, job, line.signal) : sleep(10 * 60000).then(() => '')).then(t => t || '(no answer: finish now with done)')]);
      line.abort();
      if (pending?.job === job) pending = null;
      Object.assign(rec, { state: 'working', step: 'Thanks.' }); publish();
      if (running) show(before.state, before.text);
      return reply;
    },
    gone() { job.abort = true; rec.step = 'Its tab was closed.'; },
    background: true,
    aborted: () => job.abort,
    instead: () => { const i = job.instead; job.instead = false; return i; }, // the last question was answered with a new instruction
    words: stripBackground(goal), // without `extra`, which can quote a page
    // a monitor that has done its job switches itself off; adding automations stays with the user, in a main task
    triggerOp: a => a.op === 'remove' ? io.triggerOp(a) : Promise.resolve('FAILED: a background task can only remove an automation, not add one'),
    triggers: io.triggers,
    inbox: job.inbox,
    own: text => sayMine(text, { wait: true }),
    set: setSetting,
  };
  trace('task', { goal: `[background] ${goal}` });
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000); // the extension's worker stays up for it
  // a time budget: a check that runs every 30 minutes must never sit on a page for ever. Waiting for the user's yes doesn't count.
  const budget = (rec.repeat || rec.auto ? 5 : 20) * 60000;
  let used = 0, tick = Date.now();
  const watch = setInterval(() => {
    const now = Date.now(); if (rec.state !== 'asking') used += now - tick; tick = now;
    if (used > budget && !job.abort) { job.abort = true; rec.step = `Ran out of time (${budget / 60000} minutes), so I stopped.`; trace('log', { level: 'bg', text: `[bg ${rec.id}] out of time` }); }
  }, 5000);
  try {
    await run(stripBackground(goal) + extra, settings, jio);
  } catch (e) {
    rec.failed = true;
    speak(`${label}: something went wrong.`);
    console.error(e);
  } finally {
    job.ended = true;
    clearInterval(alive); clearInterval(watch);
    chrome.nova?.busy?.(job.tab, false);
    rec.state = job.abort ? 'stopped' : rec.failed ? 'error' : 'done';
    rec.ended = Date.now();
    if (job.abort && !/^(Its tab was closed|Ran out of time)/.test(rec.step)) rec.step = 'Stopped.';
    rec.ended = Date.now();
    publish();
    trace('end', { text: `[bg ${rec.id}]` });
    if (rec.via === 'whatsapp') chrome.nova?.whatsapp?.send(`Nova: ${rec.step}`);
    // a repeating check that found nothing leaves no tabs behind; one that found something keeps its tab (a held booking, a QR)
    if (rec.repeat) { if (!/^nothing new\b/i.test(rec.step)) rec.repeat.last = rec.step; else chrome.tabs.remove(job.tab).catch(() => {}); bgJobs.delete(job.tab); }
    else if (!job.abort) chrome.nova?.notify?.('Nova', `${label}: ${rec.step}`);
    const next = bgQueue.shift();
    if (next) startBackground(next.goal, next, next.extra); // cancelling one errand doesn't cancel the next ("stop everything" empties the queue)
  }
}

// "switch to it", "show me", "take me to the mail one": bring a background task's tab to the front
async function switchTo(tabId) {
  const job = bgJobs.get(tabId) || lastBg;
  const to = await chrome.tabs.get(job?.tab ?? tabId).catch(() => null);
  if (!to) return false;
  await chrome.tabs.update(to.id, { active: true });
  return true;
}

// Nobody answered a background question at the computer: it goes to the user's own phone (browser/phone.js), straight away if
// they're away from the computer, else after 45 s. Without a phone line, 60 s of silence is a no, as before.
// Only a real answer decides. No phone line, a call that fails (Speko KYB), silence or no reply: keep waiting for the answer at
// the computer. (These used to count as "no" after 60 s, so a "go ahead" said a bit later found the errand already stopped.)
const never = () => new Promise(() => {});
async function byPhone(question, job, signal, rec) {
  // a reply that is neither yes nor no ("send me a screenshot of the seats instead") is a new instruction for this errand, in its
  // own tab: not a "no" that ends it
  if (rec.via === 'whatsapp') return byChat(`${question} Reply yes or no.`, job, signal).then(t => {
    if (!t) return never();
    const yn = yesNo(t);
    if (yn === null) { job.inbox.push(t); job.instead = true; return false; }
    return yn;
  });
  const phone = chrome.nova?.phone;
  if (!phone || !(await phone.who('me'))) return never();
  if (!(await phone.away())) await sleep(45000);
  if (signal.aborted || pending?.job !== job) return false; // answered (or stopped) meanwhile
  Object.assign(rec, { step: 'Calling your phone…' }); publish();
  trace('log', { level: 'bg', text: `[bg ${rec.id}] calling the user's phone` });
  const r = await phone.ask('me', `Hello, this is Nova. ${question}`, signal);
  trace('log', { level: 'bg', text: `[bg ${rec.id}] phone: ${r.why}` });
  if (r.ok && pending?.job === job) speak('You said yes on the phone. Carrying on.');
  return r.ok || (r.heard ? false : never());
}

// WhatsApp (browser/whatsapp-worker.js): only the owner's messages arrive here, handled like a spoken command:
// stop, "what are you doing", settings and quick browser commands at once; an answer to a question Nova asked on WhatsApp
// resolves it; anything else is a new errand, done in the background, with its answer (and screenshots) sent back.
const chatWaits = new Set();
const CHAT_NOTE = ' (The user sent this from WhatsApp on their phone: they are away from the computer. Your final answer is sent back to them on WhatsApp automatically, so keep it short and don\'t send it again yourself. When the page itself is the answer or they must see it (a QR code to pay, seats, a result card, a human check), use the whatsapp action with screenshot true. When they ask for a screenshot or picture of something, open the page that shows it first (e.g. the GitHub page of the repo for its folders), then send it with screenshot true; sending words alone is not a screenshot, and never say you sent a picture unless the whatsapp action with screenshot true came back ok.)';
async function fromChat(text) {
  trace('heard', { text: `[WhatsApp] ${text}` });
  const reply = m => chrome.nova?.whatsapp?.send(`Nova: ${m}`);
  const t = text.toLowerCase().replace(/[.!?,;:]+$/, '').trim();
  const mine = [...bgJobs.values()].filter(j => !j.ended && j.rec.via === 'whatsapp');
  // stop comes before the answer to a waiting question: "stop" ends the errand, it isn't the answer
  if (isStop(t) && !(await voiceSettingMatch(t))) { // "stop narrating" is a setting
    if (/\b(all|everything|every ?thing)\b/.test(t)) stopAll('everything');
    const queued = bgQueue.filter(q => q.via === 'whatsapp');
    for (const q of queued) bgQueue.splice(bgQueue.indexOf(q), 1), Object.assign(q, { state: 'stopped', step: 'Cancelled.' });
    for (const j of mine) j.abort = true;
    for (const w of [...chatWaits]) w('stop');
    publish();
    if (!mine.length) reply(queued.length ? 'Cancelled.' : 'Nothing to stop.'); // a running one says "Stopped." when it ends
    return;
  }
  const w = [...chatWaits][0];
  if (w) return w(text);
  if (/^(what are you doing|what'?s happening|status|where are you|are you done|how'?s it going)\b/.test(t)) {
    const busy = [...[...bgJobs.values()].filter(j => !j.ended).map(j => j.rec), ...bgQueue];
    return reply(busy.length ? busy.map(r => `${shortGoal(r.goal)}: ${r.step}`).join('\n') : 'Nothing running right now.');
  }
  const chat = smallTalk(t);
  if (chat) return reply(chat);
  // "send me a screenshot": the tab on the screen right now; a private page (bank, mail, passwords) never leaves the computer
  if (/^((send|show) me |take )?(a )?(screenshot|screen ?shot|picture of (the|my) screen)( of (the|my|this) (screen|page|tab))?( please)?$/.test(t)) {
    const tab = await activeTab();
    if (!tab || !aiMayRead(tab)) return reply("The page on the screen is private, so I won't send a picture of it.");
    return chrome.nova?.whatsapp?.send(`Nova: ${tab.title || 'Your screen'}`, tab.id);
  }
  // settings and quick browser commands work as if spoken (only the ones that never wait for a yes at the computer)
  // the safety gate is switched off only at the computer: a stolen phone or a hijacked linked device must not be able to
  if (SETTING_CMDS[0][0].test(t)) return reply('Turning off my confirmations only works at the computer.');
  const was = ui;
  if ((await voiceSetting(t)) || (await quick(t, true))) return reply(ui !== was && ui.text ? ui.text : 'Done.');
  if (!(await getSettings()).apiKey) return reply("I can't do that yet: add an AI API key in Nova's settings first.");
  // one errand from the chat still running: a new message is almost always about it ("send me a screenshot of the seats"),
  // and only it has the page open. It goes there (said_meanwhile), not to a fresh errand that starts from nothing
  if (mine.length === 1) { mine[0].inbox.push(text); return reply('Got it, adding that to what I’m doing now.'); }
  const rec = addTask(text, 'queued', 'From WhatsApp');
  rec.via = 'whatsapp';
  reply([...bgJobs.values()].filter(j => !j.ended).length >= BG_MAX ? 'Queued: two errands are running, this starts after one finishes.' : 'On it.');
  // a reply to a picture sent in the last 15 minutes (a payment QR: "another") is about that picture
  const { lastChatPic: p } = await chrome.storage.session.get('lastChatPic');
  const note = p && Date.now() - p.at < 15 * 60000
    ? `${CHAT_NOTE}\nContext: ${Math.round((Date.now() - p.at) / 60000)} min ago, for the task "${p.goal}", you sent the user this on WhatsApp with a picture of ${p.url}: "${p.text}". Their message is probably a reply to it (e.g. "another" = open that page again and send a fresh QR the same way).`
    : CHAT_NOTE;
  startBackground(text, rec, note);
}
// a question to the owner on WhatsApp; their next message is the answer. 10 minutes, then it counts as no answer.
async function byChat(question, job, signal) {
  const sent = await chrome.nova?.whatsapp?.send(`Nova: ${question}`);
  if (!sent?.ok) return sleep(60000).then(() => '');
  return new Promise(res => {
    const done = t => { chatWaits.delete(done); res(t); };
    chatWaits.add(done);
    signal?.addEventListener('abort', () => done(''));
    setTimeout(() => done(''), 10 * 60000);
  });
}

// "every 15 minutes, check my mail for job replies": the same errand again and again, speaking only when something changed
const repeats = [];
const NUMWORD = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, half: 0.5 };
function repeatEvery(n, unit, goal) {
  const mins = (+n || NUMWORD[n] || 1) * (/hour/.test(unit) ? 60 : 1);
  const r = { goal, mins, last: '' };
  const fire = () => {
    if (bgQueue.some(q => q.repeat === r) || [...bgJobs.values()].some(j => !j.ended && j.rec.repeat === r)) return; // still on the last round
    const rec = addTask(goal, 'queued', `Every ${mins} min`);
    rec.repeat = r;
    startBackground(goal, rec, r.last ? ` (This is a repeating check. Last time you found: "${r.last.slice(0, 200)}". If nothing has changed since then, answer only "nothing new".)` : ' (This is a repeating check.)');
  };
  r.timer = setInterval(fire, Math.max(1, mins) * 60000);
  repeats.push(r);
  fire();
  return r;
}

// ---------- triggers: what she does by herself, on a schedule or when something happens. Kept in settings (triggers), so
// they outlive a restart; "every 15 minutes, check my mail" is one too. Each firing is a background errand: her risky steps
// still wait for the user's yes. nova://skills shows them and turns them on and off.
const WHEN = /^(every \d{1,4}[mh]|(?:daily|weekdays|weekends) ([01]\d|2[0-3]):[0-5]\d|startup|download|site [a-z0-9.-]+\.[a-z]{2,})$/;
export const whenText = w => { const [k, a] = String(w).split(' ');
  return k === 'every' ? `every ${parseInt(a)} ${a.endsWith('h') ? (parseInt(a) === 1 ? 'hour' : 'hours') : (parseInt(a) === 1 ? 'minute' : 'minutes')}` : k === 'daily' ? `every day at ${a}` : k === 'weekdays' ? `every weekday at ${a}` : k === 'weekends' ? `every Saturday and Sunday at ${a}`
    : k === 'startup' ? 'each time the browser starts' : k === 'download' ? 'whenever a download finishes' : `whenever you open ${a}`; };
// the next time a clock trigger goes off: today if that time is still ahead and the day fits, else the next day that does
export function nextAt(kind, hhmm, now = Date.now()) {
  const [h, m] = hhmm.split(':').map(Number), at = new Date(now), fits = d => kind === 'daily' || (kind === 'weekends') === [0, 6].includes(d.getDay());
  at.setHours(h, m, 0, 0);
  while (at <= now || !fits(at)) at.setDate(at.getDate() + 1);
  return at.getTime();
}
// "remember how to order my groceries", "forget the coffee skill": about a skill, not about a memory
export function aboutSkill(t, names) {
  if (/^(?:please )?remember (?:how to\b|(?:this|that|it) as a skill\b)/.test(t)) return true;
  const m = t.match(/^(?:please )?forget (?:about )?(?:the |my |your |that |this )?(?:skill (?:called |named )?(.+)|(.*?) ?skill)$/);
  if (!m) return false;
  const said = (m[1] || m[2] || '').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  return !said.length || names().some(n => said.every(w => n.split('-').includes(w)));
}
let triggers = [], armed = [], booted = false;
const siteFired = new Map(); // trigger id -> last time a site trigger fired: once per 30 minutes, not on every page of the site
const getTriggers = async () => (await chrome.storage.local.get('triggers')).triggers || [];
const putTriggers = list => chrome.storage.local.set({ triggers: list });
function fireTrigger(tr, extra = '') {
  const rec = addTask(tr.goal, 'queued', `By itself: ${whenText(tr.when)}`);
  rec.auto = true;
  startBackground(tr.goal, rec, ` (Started by itself: an automation the user set up, "${whenText(tr.when)}". Nobody asked just now${extra}.)`);
}
function arm(list) {
  triggers = list.filter(t => t && WHEN.test(t.when) && t.goal);
  for (const a of armed) clearTimeout(a);
  armed = [];
  const live = triggers.filter(t => t.on !== false);
  for (const r of [...repeats]) if (r.trigger && !live.some(t => t.id === r.trigger && t.when === r.when)) { clearInterval(r.timer); repeats.splice(repeats.indexOf(r), 1); }
  for (const tr of live) {
    const [kind, arg] = tr.when.split(' ');
    if (kind === 'every' && !repeats.some(r => r.trigger === tr.id)) Object.assign(repeatEvery(parseInt(arg), arg.endsWith('h') ? 'hours' : 'minutes', tr.goal), { trigger: tr.id, when: tr.when });
    else if (/^(daily|weekdays|weekends)$/.test(kind)) {
      armed.push(setTimeout(() => { fireTrigger(tr); getTriggers().then(arm); }, nextAt(kind, arg) - Date.now()));
    } else if (kind === 'startup' && !booted) fireTrigger(tr);
  }
  booted = true;
}
setTimeout(() => getTriggers().then(arm), 6000); // ponytail: after the window and first tab are up; a ready signal if 6 s ever proves short
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.triggers) arm(c.triggers.newValue || []); });
// the repeating checks the user stopped by voice are gone for good, not back after a restart
const dropTriggers = ids => ids.length && getTriggers().then(l => putTriggers(l.filter(t => !ids.includes(t.id))));
function siteOpened(tab) {
  if (tab?.id == null || tab.private || bgJobs.has(tab.id)) return; // a private tab's address starts nothing; // her own errands open sites too: never a loop
  let host = '';
  try { host = new URL(tab.url).hostname.replace(/^www\./, ''); } catch { return; }
  for (const tr of triggers.filter(t => t.on !== false && t.when.startsWith('site '))) {
    const site = tr.when.slice(5);
    if ((host === site || host.endsWith('.' + site)) && Date.now() - (siteFired.get(tr.id) || 0) > 30 * 60000) { siteFired.set(tr.id, Date.now()); fireTrigger(tr, `: the user just opened ${host}`); }
  }
}
io.triggers = () => triggers.map(({ id, when, goal, on }) => ({ id, when: whenText(when), goal, on: on !== false }));
io.triggerOp = async a => {
  const list = await getTriggers();
  if (a.op === 'remove') {
    const tr = list.find(t => t.id === +a.id);
    if (!tr) return 'FAILED: there is no trigger with that id (your_triggers lists them)';
    await putTriggers(list.filter(t => t !== tr));
    return `removed: ${tr.goal}, ${whenText(tr.when)}`;
  }
  const when = String(a.when || '').trim().toLowerCase().replace(/^every (\d+) ?(?:minutes?|mins?)$/, 'every $1m').replace(/^every (\d+) ?(?:hours?|hrs?)$/, 'every $1h');
  if (a.op !== 'add' || !WHEN.test(when) || !String(a.goal || '').trim()) return 'FAILED: add needs a goal and a when: "every 15m", "every 2h", "daily 08:00", "weekdays 08:00", "weekends 08:00", "startup", "download" or "site example.com"';
  if (!(await io.confirm(`Should I ${String(a.goal).replace(/^./, c => c.toLowerCase()).replace(/\.$/, '')}, ${whenText(when)}, by myself?`))) return 'the user said no';
  const id = Math.max(0, ...list.map(t => t.id || 0)) + 1;
  const goal = String(a.goal).slice(0, 300), skill = chrome.nova?.skills?.using?.({ goal }); // taking that skill away then stops this too
  await putTriggers([...list, { id, when, goal, ...(skill && { skill }), on: true }]);
  return `added trigger ${id}: ${whenText(when)}`;
};

// ---------- what the planner sees of her task list, and what she can do to it ----------
// on now (running, waiting, asking, timers, repeating checks) and a short history: what finished in the last 15 minutes
const LIVE = ['working', 'asking', 'queued', 'scheduled'];
const TIMER_OFF = /^(?:cancel|stop|delete|remove|turn off|end)((?: the| that| this| my| all| all the| all my)? (?:timers?|reminders?|alarms?))\b/;
let cleared = []; // finished tasks the user cleared from view: gone from the pills, still in her 15-minute memory
function clearFinished() {
  cleared = [...cleared, ...tasks.filter(t => !LIVE.includes(t.state))].filter(t => Date.now() - (t.ended || t.t) < 15 * 60000);
  tasks = tasks.filter(t => LIVE.includes(t.state));
  publish();
}
function taskView() {
  const now = Date.now();
  // the request the planner is answering right now isn't a task to report on
  const live = t => ({ id: t.id, task: t.goal, state: t.state === 'scheduled' ? 'timer waiting to go off' : t.state, status: t.step, ...(t.bg && { background: true }) });
  const past = t => ({ id: t.id, request: t.goal, outcome: t.step, ended_as: t.state, minutes_ago: Math.round((now - (t.ended || t.t)) / 60000) });
  return {
    now: tasks.filter(t => LIVE.includes(t.state) && t !== current).map(live),
    recent: [...cleared, ...tasks].filter(t => !LIVE.includes(t.state) && t !== current && now - (t.ended || t.t) < 15 * 60000).slice(-8).map(past),
    repeating: repeats.map(r => ({ id: tasks.findLast(t => t.repeat === r)?.id, goal: r.goal, every_min: r.mins })),
  };
}
function cancelTask(id) {
  const rec = tasks.find(t => t.id === +id);
  if (!rec) return 'There is no task with that id.';
  if (rec === current) return 'That is the task running now; it ends when you finish with done.';
  clearTimeout(rec.timer);
  if (rec.repeat) { clearInterval(rec.repeat.timer); const i = repeats.indexOf(rec.repeat); if (i >= 0) repeats.splice(i, 1); if (rec.repeat.trigger) dropTriggers([rec.repeat.trigger]); }
  const job = [...bgJobs.values()].find(j => j.rec === rec && !j.ended);
  if (job) job.abort = true;
  for (const list of [bgQueue, queue]) { const i = list.indexOf(rec); if (i >= 0) list.splice(i, 1); }
  if (LIVE.includes(rec.state) || rec.repeat) Object.assign(rec, { state: 'stopped', step: 'Cancelled.', ended: Date.now() });
  publish();
  return `Cancelled: ${shortGoal(rec.goal)}.`;
}
io.tasks = taskView;
io.taskOp = (op, id) => {
  if (op === 'cancel') return cancelTask(id);
  clearFinished(); // running ones stay
  return 'Cleared the finished tasks.';
};

// a site's own notification (a new message, a reply): read out when nothing more important is happening
let lastNote = {};
async function siteNote({ title = '', body = '', host = '' }) {
  if ((await getSettings()).notes === 'off') return;
  const key = host + title + body;
  if (lastNote.key === key && Date.now() - lastNote.t < 30000) return;
  lastNote = { key, t: Date.now() };
  const parts = host.split('.'); // mail.google.com → google, amazon.co.in → amazon
  const site = parts.length > 2 && /^(co|com|org|net|gov|ac|edu)$/.test(parts.at(-2)) ? parts.at(-3) : parts.at(-2) || host;
  const line = `${site}: ${title}${body ? '. ' + body : ''}`.slice(0, 160);
  addTask(`Notification from ${site}`, 'done', line.slice(site.length + 2));
  trace('note', { text: line });
  if (!pending && !reading?.token) speak(line);
}

// reminders and timers: "remind me in 10 minutes to call mum", "set a timer for 5 minutes"
function remindIn(n, unit, what) {
  const mins = (+n || NUMWORD[n] || 1) * (/hour/.test(unit) ? 60 : /sec/.test(unit) ? 1 / 60 : 1);
  const rec = addTask(what ? `Remind me to ${what}` : `Timer: ${n} ${unit}`, 'scheduled', `In ${n} ${unit}`); // not a pill until it goes off
  // one setTimeout holds at most 24 days; asked for longer, it goes off at once
  const until = Date.now() + mins * 60000, later = f => { const left = until - Date.now(); rec.timer = left > 2e9 ? setTimeout(() => later(f), 2e9) : setTimeout(f, Math.max(0, left)); };
  later(() => { // kept so "cancel the timer" really stops it
    const line = what ? `Reminder: ${what}.` : `Your ${n} ${unit} timer is done.`;
    Object.assign(rec, { state: 'done', step: line, ended: Date.now() });
    publish();
    chrome.nova?.notify?.('Nova', line);
    speak(line);
  });
}

// browser-level instant commands: background tasks, tabs, sound, find, reminders. Also answered while a background tab is in front.
async function browserQuick(t, tab, reply) {
  // "switch to it" / "show me" / "take me to the mail one"
  const sw = t.match(/^(?:ok(?:ay)?,? )?(?:switch (?:over )?to|show me|take me to|bring up)(?: the)? (it|that|there|that tab|the (?:background|last) (?:task|tab|one|errand)|(.+?) (?:task|one|errand))$|^(?:show me|take me there|switch over|show me that)$/);
  if (sw && lastBg) {
    const words = (sw[2] || '').split(/\s+/).filter(w => w.length > 2);
    const job = words.length ? [...bgJobs.values()].reverse().find(j => words.some(w => j.rec.goal.toLowerCase().includes(w))) : lastBg;
    if (job && (await switchTo(job.tab))) return reply(job.ended ? 'Here it is.' : "Here it is. I'm still working on it.");

  }
  if (/^(clear|hide|dismiss|remove)( all)?( the| my)? (tasks|task list|list|pills|finished tasks)$/.test(t)) {
    clearFinished();
    return show('done', 'Cleared.'), true;
  }
  // back to what they were watching
  if (/^(switch back|go back to (my|the) (video|music|song|movie|show|previous tab|last tab|other tab|tab i was on))$/.test(t)) {
    const all = await chrome.tabs.query({});
    const prev = all.filter(x => x.id !== tab?.id).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    if (!prev) return reply('There is no other tab.');
    await chrome.tabs.update(prev.id, { active: true });
    return reply(prev.title || 'Back.');
  }
  // what's going on in the background
  if (/^(what are you doing|what'?s running|status|any (updates?|news)|how'?s it going|what are you working on)( in the background)?$/.test(t) && !running) {
    const live = [...bgJobs.values()].filter(j => !j.ended);
    if (!live.length && !bgQueue.length && !repeats.length) return reply('Nothing right now.');
    const parts = live.map(j => `${shortGoal(j.rec.goal)}: ${j.rec.step}`);
    if (bgQueue.length) parts.push(`${bgQueue.length} waiting`);
    if (repeats.length) parts.push(...repeats.map(r => `checking every ${r.mins} minutes: ${shortGoal(r.goal)}`));
    return reply(parts.join('. '));
  }
  const ev = t.match(/^(?:every|each) (\d+|a|an|one|two|three|five|ten|fifteen|twenty|thirty|half an?) (minutes?|mins?|hours?),? (.+)$/) || t.match(/^(.+?),? (?:every|each) (\d+|a|an|one|two|three|five|ten|fifteen|twenty|thirty) (minutes?|mins?|hours?)$/);
  if (ev) {
    const [n, unit, goal] = /^(every|each) /.test(t) ? [ev[1].replace(/ an?$/, ''), ev[2], ev[3]] : [ev[2], ev[3], ev[1]];
    const mins = Math.max(1, Math.round((+n || NUMWORD[n] || 1) * (/hour/.test(unit) ? 60 : 1)));
    const list = await getTriggers();
    await putTriggers([...list, { id: Math.max(0, ...list.map(t => t.id || 0)) + 1, when: mins % 60 ? `every ${mins}m` : `every ${mins / 60}h`, goal, on: true }]);
    return reply(`Okay. I'll check every ${mins === 1 ? 'minute' : mins + ' minutes'}, in the background, and only tell you when something changes. Say "stop checking" to end it.`);
  }
  // "cancel that timer", "stop the reminders": a timer isn't a task to stop, it's one to call off
  const toff = t.match(TIMER_OFF);
  if (toff) {
    const live = tasks.filter(x => x.state === 'scheduled');
    if (!live.length) return reply("There's no timer or reminder running.");
    const off = /\ball\b|s$/.test(toff[1]) ? live : live.slice(-1);
    for (const x of off) cancelTask(x.id);
    return reply(off.length === 1 ? `Cancelled: ${shortGoal(off[0].goal)}.` : `Cancelled ${off.length} timers and reminders.`);
  }
  if (/^(stop|cancel|end) (checking|repeating|the (repeat|repeating|checks?|schedule))\b/.test(t)) {
    const n = repeats.length;
    dropTriggers(repeats.map(r => r.trigger).filter(Boolean));
    for (const r of repeats.splice(0)) clearInterval(r.timer);
    return reply(n ? 'Okay, I stopped checking.' : "I wasn't checking anything.");
  }
  const rm = t.match(/^remind me (?:in|after) (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety) (seconds?|minutes?|mins?|hours?) (?:to |that |about )?(.+)$/) || t.match(/^remind me to (.+?) (?:in|after) (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety) (seconds?|minutes?|mins?|hours?)$/);
  if (rm) {
    const [n, unit, what] = /^remind me to /.test(t) ? [rm[2], rm[3], rm[1]] : [rm[1], rm[2], rm[3]];
    remindIn(n, unit, what);
    return reply(`Okay, I'll remind you in ${n} ${unit}.`);
  }
  const tm = t.match(/^(?:set |start )?(?:a )?timer (?:for )?(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety) (seconds?|minutes?|mins?|hours?)$|^(?:set |start )?(?:a )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|ninety) (seconds?|minutes?|mins?|hours?) timer$/);
  if (tm) { remindIn(tm[1] || tm[3], tm[2] || tm[4], ''); return reply(`Timer set for ${tm[1] || tm[3]} ${tm[2] || tm[4]}.`); }
  if (!chrome.nova) return false;
  // tabs the way a browser does them
  if (/^(reopen|restore|bring back|undo close)( the| that| my)?( last)?( closed)? tab( i closed)?$|^undo closing( the)? tab$/.test(t)) {
    const r = await chrome.nova.reopen();
    return reply(r ? `Reopened ${r}.` : 'There is no closed tab to bring back.');
  }
  if (/^(open |new |start )?(a )?(private|incognito|secret)( tab| window| browsing)?$/.test(t)) {
    await chrome.nova.privateTab();
    return reply("Private tab. Nothing you do here is saved, and it's forgotten when you close it. I won't read its pages unless you say I can.");
  }
  // sound
  if (/^(which|what) tabs? (is|are) (playing|making (sound|noise))|^what'?s playing$/.test(t)) {
    const loud = (await chrome.tabs.query({})).filter(x => x.audible);
    return reply(loud.length ? loud.map(tabName).join(', ') : 'No tab is playing sound.');
  }
  const mute = t.match(/^(mute|silence|unmute)( all)?( the)? (other tabs|this tab|all tabs|every tab|the other tab|background tabs?)$/);
  if (mute) {
    const on = mute[1] !== 'unmute';
    const others = /other|background/.test(mute[4]);
    const ids = /this/.test(mute[4]) ? [tab.id] : (await chrome.tabs.query({})).filter(x => !others || x.id !== tab.id).map(x => x.id);
    for (const id of ids) chrome.nova.mute(id, on);
    return reply(on ? (others ? 'Muted the other tabs.' : 'Muted.') : 'Unmuted.');
  }
  // find on this page, read out where it is
  const fd = t.match(/^(?:find|search for|look for|where does it say|where is|is there)\s+["“]?(.+?)["”]?\s+(?:on|in) (?:this|the) (?:page|article|site)$/);
  if (fd && tab?.id != null && /^https?:/.test(tab.url || '')) {
    const r = await chrome.nova.find(tab.id, fd[1]);
    if (!r.count) return reply(`I can't find "${fd[1]}" on this page.`);
    return reply(`Found it ${r.count === 1 ? 'once' : r.count + ' times'}. ${r.lines.join(' … ')}`);
  }
  return false;
}

// ---------- listening on/off (the pill shows on every page while on) ----------
async function setListening(on) {
  await chrome.storage.session.set({ listening: on });
  const tab = await activeTab();
  if (tab?.id != null) chrome.tabs.sendMessage(tab.id, { type: 'listen', on, ui }).catch(async () => {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
    chrome.tabs.sendMessage(tab.id, { type: 'listen', on, ui }).catch(() => {});
  });
  chrome.runtime.sendMessage({ type: 'listen', on, ui }).catch(() => {});
  if (on && !running) speak((await getSettings()).greeting || `Hi, I'm ${(await getSettings()).name || 'Nova'}. I'm listening.`);
}
async function toggle() {
  const { listening } = await chrome.storage.session.get('listening');
  setListening(!listening);
}
chrome.action.onClicked.addListener(toggle);
chrome.commands.onCommand.addListener(cmd => cmd === 'toggle-listen' && toggle());

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.target === 'offscreen') return;
  if (msg.type === 'heard') heard(msg.text, msg.typed);
  else if (msg.type === 'confirm') answer(!!msg.ok);
  else if (msg.type === 'chat') fromChat(msg.text);
  else if (msg.type === 'stop') stopAll(msg.all ? 'all' : '');
  else if (msg.type === 'close') setListening(false);
  else if (msg.type === 'toggle') toggle();
  else if (msg.type === 'getTasks') { reply(shown()); return true; }
  else if (msg.type === 'downloaded') { addTask(`Download: ${msg.name}`, msg.ok ? 'done' : 'error', msg.ok ? `Saved to ${msg.folder || 'Downloads'} (${msg.size})` : 'The download failed.'); if (!running) speak(msg.ok ? `Downloaded ${msg.name}. It's in your ${msg.folder || 'Downloads'} folder.` : `The download of ${msg.name} failed.`);
    if (msg.ok && !msg.priv) for (const tr of triggers.filter(t => t.on !== false && t.when === 'download')) fireTrigger(tr, `: the file ${msg.name} just finished downloading into ${msg.folder || 'Downloads'}`); } // during a task, its answer says it
  else if (msg.type === 'siteNote') siteNote(msg);
  else if (msg.type === 'switchTo') switchTo(msg.tab);
  else if (msg.type === 'clearTasks') clearFinished();
  else if (msg.type === 'reapplyView' && sender.tab?.id != null) getSettings().then(st => remodel(sender.tab.id, st, { keep: msg.keep }).catch(() => {}));
  else if (msg.type === 'hello') {
    siteOpened(sender.tab);
    // a page just loaded: should it show the pill, and in what state?
    chrome.storage.session.get('listening').then(({ listening }) =>
      reply({ listening: !!listening, ui: running || pending || ui.state === 'done' ? ui : { state: 'idle', text: '' } }));
    return true;
  }
});

// reachable only from the extension's own worker (DevTools, the demo recorder), never from web pages
self.__accessnull = { heard, setListening, stopAll, busy: () => speaking > 0 || Date.now() - lastSpokeAt < 1500,
  state: () => ({ running, pending: pending?.kind, ui, background: [...bgJobs.values()].filter(j => !j.ended).length + bgQueue.length, queued: queue.map(q => q.step) }) };
