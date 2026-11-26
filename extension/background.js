// AccessNull — the brain (Nova, the assistant). Lives in the service worker so a task survives page loads with no UI open.
// Pages show a small glass pill (content.js); voice plays from an offscreen document (offscreen.js).
import { run, activeTab, send, settle, matchLabel, needsConfirm, isEcho, look, goalLang, remodel, viewCommand, addressed, remember, unspell, STOP } from './agent.js';

const LANGS = { 'en-IN': 'English', 'hi-IN': 'Hindi', 'ta-IN': 'Tamil', 'kn-IN': 'Kannada', 'te-IN': 'Telugu' };
// JS \b only knows ASCII letters, so Indian-script words sit outside it
const YES = /\b(yes|yeah|yep|yup|sure|go ahead|go for it|do it|okay|ok|confirm|proceed|haan|ha|aamaam|houdu)\b|हाँ|हां|जी|ठीक है|यस|ओके|ஆமாம்|சரி|ಹೌದು|ಸರಿ|అవును|సరే/i;
const NO = /\b(no|nope|not yet|not now|hold on|later|don'?t|cancel|wait|nahi|nahin|illa|beda)\b|नहीं|नही|मत|रुको|नो|இல்லை|வேண்டாம்|ಇಲ್ಲ|ಬೇಡ|లేదు|వద్దు/i;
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
  if (s.tier === 'smart') s.model = s.smartModel || 'anthropic/claude-sonnet-5';
  s.lang ||= 'en-IN';
  s.langName = LANGS[s.lang];
  s.rate = +s.rate || 1;
  return s;
}

// ---------- tasks: every instruction, what she's doing on it, how it ended (the browser shows these on the right) ----------
let tasks = [], current = null, queue = [], tseq = 0;
function publish() { chrome.runtime.sendMessage({ type: 'tasks', tasks: tasks.slice(-20) }).catch(() => {}); }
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
function trace(kind, data) {
  const e = { t: Date.now() / 1000, kind, ...data };
  traceBuf.push(e);
  traceBuf = traceBuf.slice(-400);
  chrome.storage.session.set({ trace: traceBuf });
  // the lasting transcript (settings page -> download): what was heard, said and planned, not pill redraws
  if (kind !== 'ui') transcript.then(a => { a.push(e); a.splice(0, a.length - 3000); chrome.storage.local.set({ transcript: a }); });
}

// ---------- voice out, via the offscreen document (service workers can't play audio) ----------
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Speak to the user' }).catch(() => {});
}
async function speak(text, { wait } = {}) {
  if (!text) return;
  trace('say', { text });
  await ensureOffscreen();
  const settings = await getSettings();
  speaking++;
  lastSaid = text.toLowerCase();
  const done = chrome.runtime.sendMessage({ target: 'offscreen', type: 'speak', text, settings })
    .catch(() => {}).finally(() => (speaking--, (lastSpokeAt = Date.now())));
  if (wait) await done;
}
async function hush() {
  if (await chrome.offscreen.hasDocument()) chrome.runtime.sendMessage({ target: 'offscreen', type: 'hush' }).catch(() => {});
}

// ---------- io for the agent loop ----------
const io = {
  say(text, opts) { show(running ? 'working' : 'done', text); return speak(text, opts); },
  log(kind, text) {
    trace('log', { level: kind, text });
    if (kind === 'think' && ui.state !== 'working') show('working', ui.text || 'Working on it…');
    if (kind === 'error' || kind === 'stop') show('done', text);
  },
  async confirm(question) {
    await show('confirm', question);
    await speak(question, { wait: true });
    const ok = await new Promise(resolve => (pending = { kind: 'confirm', resolve }));
    await show('working', ok ? 'On it.' : 'Okay, not doing that.');
    return ok;
  },
  async ask(question) {
    await show('ask', question);
    await speak(question, { wait: true });
    return new Promise(resolve => (pending = { kind: 'ask', resolve }));
  },
  aborted: () => abort,
  inbox: [], // what the user says while a task runs; the planner sees it next step
  set: setSetting,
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
    msg = off ? "Okay, I won't ask before acting. I still never type passwords." : "Okay, I'll ask before anything that can't be undone.";
  } else if (key === 'narrate') {
    const off = /off|no|false|quiet|disable/.test(v);
    await chrome.storage.local.set({ narrate: off ? 'off' : 'on' });
    if (off) hush();
    msg = off ? "Okay, I'll work quietly and only speak when I have the answer." : "Okay, I'll tell you what I'm doing as I go.";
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
  } else if (key === 'rate') {
    const cur = (await getSettings()).rate;
    const rate = Math.min(1.6, Math.max(0.7, /fast|quick/.test(v) ? cur + 0.2 : /slow/.test(v) ? cur - 0.2 : +v || 1));
    await chrome.storage.local.set({ rate: String(rate) });
    msg = rate > cur ? "Okay, I'll speak faster." : rate < cur ? "Okay, I'll speak slower." : 'Okay.';
  } else msg = `I can't change ${key}.`;
  trace('set', { text: `${key}=${v}` });
  return { msg, settings: await getSettings() };
}
// the common phrasings answered instantly; anything else reaches the planner's "set" action
const SETTING_CMDS = [
  [/^(just do (it|what i say)|(disable|turn off|remove) (the )?(guardrails|confirmations?|safety)|stop asking|don'?t ask( me)?)\b/, 'confirm', 'off'],
  [/^((enable|turn on) (the )?(guardrails|confirmations?|safety)|ask (me )?(first|before))\b/, 'confirm', 'on'],
  [/^(stop (screen )?(reading|narrating|talking so much)|be quiet|work quietly|less talking|don'?t narrate)\b/, 'narrate', 'off'],
  [/^(start narrating|tell me what you'?re doing|narrate( again)?|keep me posted)\b/, 'narrate', 'on'],
  [/\b(use|switch to) (a |the )?(cheaper|faster|cheap|fast) model\b/, 'model', 'cheap'],
  [/\b(use|switch to) (a |the )?(smarter|better|best|smart|stronger) model\b/, 'model', 'smart'],
  [/^(speak|talk) (faster|quicker)\b/, 'rate', 'faster'],
  [/^(hide|close)( the| my)? (tasks|task list|task panel|panel|side ?bar|list)\b/, 'panel', 'off'],
  [/^(show|open)( the| me| my)*( the)? (tasks|task list|task panel|panel|side ?bar)\b/, 'panel', 'on'],
  [/^(stay on|stay awake|keep listening|always on|don'?t go to sleep)\b/, 'wake', 'off'],
  [/^(only listen when i call you|go to sleep|stop listening to everything)\b/, 'wake', 'on'],
  [/^(reset|normal|default|go back to your (normal|usual))( your)? personality\b|^be (normal|yourself)( again)?$/, 'personality', ''],
  [/^(listen to everything|always listen|you don'?t need (your|my) name|stop waiting for your name)\b/, 'wake', 'off'],
  [/^(only (listen|respond|answer) when i say (your name|nova)|wait for your name|use your name)\b/, 'wake', 'on'],
  [/^(speak|talk) (slower|more slowly)\b/, 'rate', 'slower'],
];
// phrases can carry two settings: "stop screen reading and just do what I say"
const CLAUSES = t => t.split(/,|\band\b|\balso\b/).map(x => x.trim()).filter(Boolean);
const voiceSettingMatch = async t => CLAUSES(t).some(c => SETTING_CMDS.some(([re]) => re.test(c)));
// "call yourself Aria", "your name is Jarvis", "I'll call you Meera"
const RENAME = /^(?:please |okay |ok |so )?(?:call yourself|your (?:new )?name is(?: now)?|change your name to|rename yourself(?: to)?|(?:can|could|may) i call you|i(?:'?ll| will| want to| wanna| would like to|'?d like to) call you|let me call you|i(?:'?ll| will) name you|from now on (?:you are|you're|your name is|i'?ll call you)|be called)\s+([a-z\u0900-\u0dff]+(?:\s[a-z]+)?)(?:\s+(?:instead|now|from now on|please))?$/i;
const PERSONA = /^(?:please )?(?:change your personality to|your personality is(?: now)?|from now on,? be|be more|be a bit more|talk like|speak like|act like|sound like|i want you to be)\s+(.+)$/;
async function voiceSetting(t) {
  const pm = !SETTING_CMDS.some(([re]) => re.test(t)) && t.match(PERSONA);
  if (pm) {
    const r = await setSetting('personality', /^(talk|speak|act|sound) like/.test(t) ? `like ${pm[1]}` : /^be (a bit )?more/.test(t) ? `more ${pm[1]}` : pm[1]);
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
function answer(value) {
  const p = pending;
  pending = null;
  p?.resolve(value);
}

// ---------- what the user said ----------
// what a follow-up request sounds like; chatter to someone else in the room ("so as you can see…") doesn't start this way
const FOLLOW_UP = /^((and|also|now|then|okay|ok|alright|all right|actually|like|so|no|wait|oh|hey)\s+)*(can you|could you|would you|will you|please|play|open|search|find|show|go|read|tell|what|who|where|when|how|why|is |are |add|buy|book|send|scroll|click|press|tap|make|keep|hide|close|switch|take|create|reply|type|check|look|describe|bigger|smaller|zoom|start|stop|pause|resume|skip|next|previous|put|turn|set|mute|unmute|increase|decrease|raise|lower|volume|full ?screen|exit|back|forward|refresh|reload|remember|forget|give|get|bring|move|select|choose|pick|download|save|share|copy|paste|delete|remove|sign|log|i want|i need|i'?d like|let'?s|try|do )/;
const FILLERS = /\b(uh+|um+|erm|hmm+|you know|like,)\s*/gi;
let engagedUntil = 0;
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
  const followUp = Date.now() < Math.max(engagedUntil, lastSpokeAt + 10000) && FOLLOW_UP.test(t.replace(FILLERS, '').replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim());
  const named = typed || rest !== null || followUp;
  if (named) engagedUntil = Date.now() + 12000;
  trace('heard', { text });
  if (STOP.test(t) && (named || running || speaking || reading?.token) && !(await voiceSettingMatch(t))) return stopAll();
  if (!pending && !named && (await getSettings()).wake === 'on') return trace('ignored', { text });
  if (!pending && (await voiceSetting(t))) return addTask(text, 'done', ui.text); // "stop narrating" is a setting, not a stop
  if (isEcho(t, lastSaid, speaking > 0, Date.now() - lastSpokeAt, pending?.kind === 'confirm')) return trace('echo', { text });

  if (pending?.kind === 'confirm') {
    if (NO.test(t)) return answer(false);
    if (YES.test(t)) return answer(true);
    return io.say('Please say yes or no.');
  }
  if (pending?.kind === 'ask') return show('working', text), answer(text);
  if (running) {
    // questions about the screen are answered alongside the task; anything else steers it
    if (DESCRIBE.test(t)) return describe();
    if (/^(what are you doing|where are you|what'?s happening|status)/.test(t)) return speak(ui.text || "I'm working on it.");
    if (/^(actually|instead|no|nope|wait|make it|also|and|but|change|not|only|just|rather|sorry|oh)\b/.test(t) || t.split(/\s+/).length <= 3) {
      io.inbox.push(text);
      if (current) { current.step = `You added: “${text}”`; publish(); }
      return speak('Got it.');
    }
    queue.push(addTask(text, 'queued', 'Up next'));
    return speak("Okay, I'll do that next.");
  }

  await show('heard', text);
  if (await quick(t)) return addTask(text, 'done', ui.text);
  startTask(text);
}

// ---------- read aloud ----------
const READ_CHUNK = 6; // paragraphs before pausing for "keep reading"
let reading = null; // { tab, list, next, token }
async function readAloud(resume = false) {
  const tab = (await activeTab())?.id;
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
    await speak(b.text, { wait: true });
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
async function quick(t) {
  // "can you close all the tabs now, please?" is the same instant command as "close all the tabs"
  t = t.replace(/^((can|could|would|will) you|please)\s+/, '').replace(/\s+(please|now|for me)$/g, '').replace(/[?.!]+$/, '').trim();
  const tab = await activeTab();
  const reply = text => (show('done', text), speak(text), true);
  const num = t.match(/^(?:click|press|tap|open)\s+(?:number\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/);
  if (num) {
    const n = +num[1] || ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].indexOf(num[1]) + 1;
    const r = await send(tab.id, { type: 'label', i: n });
    if (!r?.label) return reply(`There's no number ${n}.`);
    await send(tab.id, { type: 'act', action: { type: 'click', i: n } });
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
  // the video or music on the page: done at once, like pressing the button yourself
  const MEDIA = [[/^(pause|stop)( the| this)?( video| music| song| playing| playback)?$|^stop playing( the video| the music)?$/, 'pause'],
    [/^(play|resume|unpause|continue)( the| this)?( video| music| song| playing)?$/, 'play'], [/^mute( it| the video| the sound)?$/, 'mute'], [/^unmute( it| the video)?$/, 'unmute'],
    [/^(turn (the )?volume up|turn it up|volume up|louder|increase (the )?volume|make it louder)$/, 'volume', 'up'],
    [/^(turn (the )?volume down|turn it down|volume down|quieter|softer|lower (the )?volume|decrease (the )?volume|make it quieter)$/, 'volume', 'down'],
    [/^((put|make|go|play)( it| the video| this)?( in| into)? full ?screen|full ?screen)$/, 'fullscreen'], [/^(exit|leave|close|get out of)( the)? full ?screen$/, 'exit_fullscreen']];
  for (const [re, op, value] of MEDIA) if (re.test(t)) {
    const r = (op === 'fullscreen' || op === 'exit_fullscreen') && chrome.nova
      ? await chrome.nova.fullscreen(tab.id, op === 'fullscreen')
      : await send(tab.id, { type: 'act', action: { type: 'media', op, value } }).catch(() => ({ ok: false }));
    if (r?.ok) return show('done', r.did), true; // no voice: the video speaks for itself
    break; // no player here: let the planner work it out
  }
  if (/^skip( the| this)?( ad| ads| advert)?$/.test(t)) {
    const snap = await send(tab.id, { type: 'snapshot', marks: false });
    const el = matchLabel('skip', snap.elements);
    if (el) { await send(tab.id, { type: 'act', action: { type: 'click', i: el.i } }); return show('done', 'Skipped.'), true; }
  }
  // tabs, the dashboard and memory: done at once, no model call
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, last: -1 };
  const tabsNow = () => chrome.tabs.query({ currentWindow: true });
  if (/^(open |make |create |start )?(a |an )?(new|empty|blank)( empty| blank| new)? tab( please)?$/.test(t)) return chrome.tabs.create({}), reply('New tab.');
  if (/^close (this|the|current|that)? ?tab( please)?$/.test(t)) return chrome.tabs.remove(tab.id), reply('Closed it.');
  if (/^close (all )?(the )?other tabs/.test(t)) { const o = (await tabsNow()).filter(x => x.id !== tab.id).map(x => x.id); await chrome.tabs.remove(o); return reply(`Closed ${o.length} tabs.`); }
  if (/^close (all|every|all of)( the| those| these| my)? tabs/.test(t)) { const all = (await tabsNow()).map(x => x.id); await chrome.tabs.create({}); await chrome.tabs.remove(all); return reply(`Closed all ${all.length} tabs.`); }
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
  if (/^(open|show)( me)? (the |my )?downloads?( folder)?$/.test(t) && chrome.nova) return chrome.nova.openDownloads(), reply('Opening your Downloads folder.');
  if (/^(open|show)( me)? (your|the|my)? ?(dashboard|settings|preferences|memory|account|accounts|usage|costs?)( page)?$/.test(t)) {
    await (chrome.nova ? chrome.nova.openDashboard() : chrome.tabs.create({ url: chrome.runtime.getURL('options.html') }));
    return reply('Here is my dashboard.');
  }
  const rem = t.match(/^(?:please )?remember (?:that )?(.+)$/);
  if (rem) return reply(`Okay, I'll remember: ${(await remember(rem[1])).replace(/^remembered: /, '')}.`);
  const fg = t.match(/^(?:please )?forget (?:that |about )?(.+)$/);
  if (fg) {
    const { prefs = [] } = await chrome.storage.local.get('prefs');
    const words = fg[1].split(/\s+/).filter(w => w.length > 3);
    const keep = prefs.filter(p => !words.some(w => p.toLowerCase().includes(w)));
    await chrome.storage.local.set({ prefs: keep });
    return reply(prefs.length > keep.length ? 'Okay, forgotten.' : "I didn't have that saved.");
  }
  // "bigger text", "dark mode", "keep only the article", "always show this site like this": Nova restyles the page
  const vc = viewCommand(t);
  if (vc) {
    show('working', vc.keep ? 'Reshaping the page…' : 'Restyling…');
    const r = await remodel(tab.id, await getSettings(), vc).catch(() => ({ say: "Sorry, I couldn't change this page." }));
    return reply(r.say);
  }
  // "click sign in": matched locally. Unmatched commands fall through to the agent.
  const named = t.match(/^(?:click|press|tap|select|choose)\s+(?:on\s+)?(?:the\s+)?(.+?)(?:\s+button|\s+link)?$/);
  if (named) {
    const snap = await send(tab.id, { type: 'snapshot', marks: numbersOn });
    const el = matchLabel(named[1], snap.elements);
    if (!el) return (await getSettings()).apiKey ? false : reply(`I couldn't find ${named[1]} here.`);
    if (needsConfirm({ type: 'click' }, el) && !(await io.confirm(`"${el.label}" may not be undoable. Should I go ahead?`))) return reply('Okay, not doing that.');
    await send(tab.id, { type: 'act', action: { type: 'click', i: el.i } });
    return reply(`Clicked ${el.label}.`);
  }
  return false;
}

const DESCRIBE = /^(describe|read the screen|what('?s| is) (in |on )?(the |this |my )?(screen|page|picture|image|photo)|what do you see|what am i looking at|स्क्रीन पर क्या|यह क्या है)/;
async function describe() {
  const tab = await activeTab();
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
  current = task || addTask(goal, 'working', 'Thinking…');
  current.state = 'working';
  const settings = await getSettings();
  if (!settings.apiKey) {
    chrome.runtime.openOptionsPage();
    return io.say("Add an AI API key in Nova's settings first.");
  }
  running = true;
  abort = false;
  io.inbox = [];
  // answer in the language of this request: Indian scripts, or Hinglish typed by the English recogniser
  const spoken = goalLang(goal);
  if (spoken) settings.langName = spoken;
  settings.showMarks = numbersOn;
  taskTab = (await activeTab())?.id;
  // keep the worker alive through slow model calls and long confirmations
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  trace('task', { goal });
  try {
    await run(goal, settings, io);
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
    current.step = abort ? 'Stopped.' : ui.text;
    current.ended = Date.now();
    current = null;
    publish();
    const next = queue.shift();
    if (next && !abort) startTask(next.goal, next);
  }
}

function stopAll() {
  abort = true;
  for (const q of queue.splice(0)) (q.state = 'stopped'), (q.step = 'Cancelled.');
  publish();
  if (reading) reading.token = null;
  hush();
  activeTab().then(t => t?.id != null && chrome.tabs.sendMessage(t.id, { type: 'clearMarks' }).catch(() => {}));
  if (pending) answer(pending.kind === 'confirm' ? false : 'stop');
  show('done', 'Stopped.');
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
  else if (msg.type === 'stop') stopAll();
  else if (msg.type === 'close') setListening(false);
  else if (msg.type === 'toggle') toggle();
  else if (msg.type === 'getTasks') { reply(tasks.slice(-20)); return true; }
  else if (msg.type === 'downloaded') { addTask(`Download: ${msg.name}`, msg.ok ? 'done' : 'error', msg.ok ? `Saved to Downloads (${msg.size})` : 'The download failed.'); if (!running) speak(msg.ok ? `Downloaded ${msg.name}. It's in your Downloads folder.` : `The download of ${msg.name} failed.`); } // during a task, its answer says it
  else if (msg.type === 'clearTasks') { tasks = tasks.filter(t => t.state === 'working' || t.state === 'asking' || t.state === 'queued'); publish(); }
  else if (msg.type === 'reapplyView' && sender.tab?.id != null) getSettings().then(st => remodel(sender.tab.id, st, { keep: msg.keep }).catch(() => {}));
  else if (msg.type === 'hello') {
    // a page just loaded: should it show the pill, and in what state?
    chrome.storage.session.get('listening').then(({ listening }) =>
      reply({ listening: !!listening, ui: running || pending || ui.state === 'done' ? ui : { state: 'idle', text: '' } }));
    return true;
  }
});

// reachable only from the extension's own worker (DevTools, the demo recorder), never from web pages
self.__accessnull = { heard, setListening, stopAll, busy: () => speaking > 0 || Date.now() - lastSpokeAt < 1500, state: () => ({ running, pending: pending?.kind, ui }) };
