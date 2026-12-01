// The demo of Novella: a scripted show that really uses the browser. No AI and no network, so it can't go off track in front of people.
// It opens its own practice page (nova://demo), the start page (which shows the user's sites and recent pages) and skills; spending and errands are samples.
// Every setting it touches is noted first (demoRestore) and put back at the end, after a stop, or at the next start if Novella was closed
// in the middle. A setting the user changed meanwhile is left as they made it.
import { ask } from './lessons.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// "show me a demo of novella", "give me the quick demo", "show off everything". null: not about this
export function parseDemo(text) {
  const t = String(text).toLowerCase().replace(/[.,!?]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/ (please|now|for us|to us|to everyone|to the judges|for the judges)$/, '').replace(/^(please|nova|so|okay|ok|hey) /, '');
  const what = "(?: (?:of|for|on) (?:the |this |your |my )?(?:whole |entire |full )?(?:novella|browser|novella browser|app|yourself|everything|features|all (?:of )?(?:your|its|the) features|what you can do|everything you can do))?";
  const m = t.match(new RegExp(`^(?:(?:can you )?(?:give|show)(?: me| us| them| everyone| the judges)?|start|run|play|do|begin|let'?s (?:see|do)|i (?:want|wanna)(?: to)? see) (?:a |the |your |an? )?(?:(quick|short|fast|90 second|full|whole|complete|live|novella|browser|big) )?demo(?:nstration)?${what}$`))
    || t.match(/^(?:demo|demonstrate) (?:(?:the )?(?:whole )?)(?:novella|browser|yourself|everything)$/) || t.match(/^demo mode$/)
    || t.match(/^show off(?: (?:everything|yourself|novella|the browser|the whole browser|all (?:of )?(?:your|its|the) features|what you can do|your features))?$/) || t.match(/^show (?:me|us) (?:everything (?:you|novella|this browser) can do|all (?:of )?(?:your|novella'?s|its) features)$/);
  return m ? { quick: /quick|short|fast|90/.test(m[1] || '') } : null;
}

export async function restore() {
  const { demoRestore: r } = await chrome.storage.local.get('demoRestore');
  if (!r) return;
  const now = await chrome.storage.local.get(Object.keys(r.was)), back = {};
  for (const k in r.was) if (same(now[k], r.did[k])) back[k] = r.was[k];
  await chrome.storage.local.set({ ...back, demoRestore: null });
}

const DANCE = 'dance';
// io: say, confirm-like gate and question, aborted, inbox. Everything else goes through chrome
function stage(io) {
  const own = new Set(), N = chrome.nova;
  let was = {}, did = {}, page = null;
  const S = {
    halted: () => io.aborted() || !!S.skip,
    holdSpace: async () => ((await chrome.storage.local.get('talkMode')).talkMode || 'hold') === 'hold', // main.js talkMode(): nothing is heard unless Space is held
    async pause(ms) { for (const end = Date.now() + ms; Date.now() < end && !S.halted(); ) { await sleep(Math.min(60, ms)); S.listen(); } },
    listen() { const w = (io.inbox || []).splice(0).join(' ').toLowerCase(); if (/\b(next|skip|move on|go on)\b/.test(w)) S.skip = true; },
    async say(text) { // at least as long as reading it takes: a computer with no voice still gives people time to look
      const t0 = Date.now(); S.listen(); if (S.halted()) return;
      await io.say(text, { wait: true }); S.listen();
      await S.pause(Math.max(0, (io.pace ?? 260) * text.split(/\s+/).length - (Date.now() - t0)));
    },
    async set(obj) {
      if (S.halted()) return;
      const before = await chrome.storage.local.get(Object.keys({ ...obj, customTheme: 0 }));
      const full = 'theme' in obj && !('customTheme' in obj) ? { ...obj, customTheme: null } : obj;
      for (const k in full) { if (!(k in was)) was[k] = before[k] ?? null; did[k] = full[k]; }
      await chrome.storage.local.set({ demoRestore: { was, did } }); // on disk first
      await chrome.storage.local.set(full);
    },
    async open(url) {
      if (S.halted()) return null;
      const t = await chrome.tabs.create({ url }); own.add(t.id);
      for (let i = 0; i < 40 && !io.aborted(); i++) { const x = await chrome.tabs.get(t.id).catch(() => null); if (!x || x.status === 'complete') break; await sleep(100); }
      await S.pause(500); return t.id;
    },
    front: id => chrome.tabs.update(id, { active: true }).catch(() => {}),
    async practice() { const t = page != null && await chrome.tabs.get(page).catch(() => null); if (t) await S.front(page); else page = await S.open('nova://demo'); return page; },
    async to(msg) { if (S.halted() || page == null) return null; return chrome.tabs.sendMessage(page, msg).catch(() => null); },
    point: text => S.to({ type: 'act', action: { type: 'point', text } }),
    async field(label) { const s = await S.to({ type: 'snapshot', marks: false }); return s?.elements?.find(e => e.label === label) || null; },
    async privateTab() { const before = new Set((await chrome.tabs.query({})).map(t => t.id)); await N.privateTab(); for (const t of await chrome.tabs.query({})) if (!before.has(t.id)) own.add(t.id); await S.pause(700); },
    async closeOwn(keep) { for (const id of own) if (id !== keep) { own.delete(id); await chrome.tabs.remove(id).catch(() => {}); } },
    move: m => { if (!S.halted()) N.move?.(m); },
    async home() { if (!S.halted() && N.comeHome?.()) await S.pause(io.climb ?? 5200); }, // off the page and back up on the strip, where her moves can be seen
    page: () => page,
    chips: list => { if (!S.halted()) N.demoChips?.(list); },
    pill: (text, state) => { if (!S.halted()) io.pill?.(text, state); },
    gate: q => io.gate(q), quiz: list => ask(list, { io: { ...io, ask: io.question, say: (t, o) => S.say(t, o) }, move: S.move, point: S.point }),
    own, N,
    async finish() { // whatever happened, the browser is as it was
      N.demoChips?.(null); io.pill?.(null);
      for (const id of own) await chrome.tabs.remove(id).catch(() => {});
      own.clear(); await restore().catch(() => {});
    },
  };
  return S;
}
const chip = (kind, label, value, of, pct, tone, name) => ({ kind, label, value, of, pct, tone, name });
const spend = (n, tone) => chip('spend', 'Spent today', `₹${n}`, '₹500', Math.round(n / 5), tone, `Spent today: ${n} rupees of 500, a sample`);

// id, what it is called, quick: also in the short version, and what happens
export const PARTS = [
  ['hello', 'Hello', true, async S => {
    await S.set({ avatar: 'on' }); await S.practice();
    await S.say("Hi, I'm Nova, and this is Novella: a browser you can run with just your voice."); S.move('cheer');
    await S.say(`I'll show you around. ${await S.holdSpace() ? 'Hold the space bar and say next' : 'Say next'} to skip a part, or stop to end it. Everything goes back to how it was.`);
  }],
  ['look', 'Your browser, your way', true, async (S, quick) => {
    await S.open('nova://start');
    await S.say('Tell me how it should look. Make the browser neon.'); await S.set({ theme: 'street' }); await S.pause(1100);
    await S.say('Purple.'); await S.set({ accent: '#A66BFF' }); await S.pause(900);
    if (!quick) {
      await S.say('The light theme, and the classic one.'); await S.set({ theme: 'day' }); await S.pause(1100); await S.set({ theme: 'classic' }); await S.pause(1100);
      await S.say('New wallpapers.'); for (const wallpaper of ['dusk', 'sea', 'burst']) { await S.set({ wallpaper }); await S.pause(900); }
    }
    await S.say('Or describe a look and I design it. A sunset.'); await S.set({ theme: 'mono', customTheme: { '--strip': '#2B1B3D', '--bar': '#3A2450', '--panel': '#47305E', '--ink': '#FFF4E8', '--muted': '#D9C3B0', '--line': '#5C4170', '--wash': '#4A3160', '--accent': '#FF8A5B', '--on-accent': '#1A0F24', '--radius': '16px' } }); await S.pause(1600);
    await S.say('Tabs down the side.'); await S.set({ tabLayout: 'side' }); await S.pause(1300);
    if (!quick) { await S.say('The sidebar on the right, or gone. The bookmarks bar too.'); await S.set({ sidebar: 'right' }); await S.pause(900); await S.set({ sidebar: 'off', bmbar: 'off' }); await S.pause(900); }
    await S.set({ tabLayout: 'top', sidebar: 'left', theme: 'street', accent: '#D4FF2A', customTheme: null });
  }],
  ['nova', 'Nova', false, async S => {
    await S.say("That's me on the tab strip. My eyes follow your mouse, and I react when I listen, think and talk.");
    await S.say('I can change my outfit.'); for (const preset of ['Neon Pop', 'Glitch', 'Street', 'Cyber']) { await S.set({ look: { preset } }); await S.pause(900); }
    await S.say('And I can dance. You can teach me moves.'); S.move(DANCE); await S.pause(5200);
    await S.set({ voiceId: 'JBFqnCBsd6RMkjVDRZzb' }); await S.say('I have eight voices. This is George.'); await S.set({ voiceId: 'cgSgspJ2msm6clMCkdW9' });
    await S.say('I understand English, Hindi, Tamil, Kannada and Telugu, and I answer in yours.'); await S.say('मैं हिंदी में भी बात करती हूँ।');
  }],
  ['tabs', 'Tabs', false, async S => {
    const a = await S.open('nova://skills'), b = await S.open('nova://demo#wall');
    await S.say('Tabs by voice. Put these in a group called demo.'); for (const id of [a, b]) if (id != null) S.N.groups?.('group', 'Demo', id); await S.pause(1300);
    await S.say('Fold the group away, and open it again.'); await S.practice(); S.N.groups?.('collapse', 'Demo'); await S.pause(1300); S.N.groups?.('expand', 'Demo'); await S.pause(800);
    await S.say('Pin a tab.'); if (a != null) S.N.groups?.('pin', null, a); await S.pause(1200); if (a != null) S.N.groups?.('unpin', null, a);
    await S.say('And private tabs. Nothing is saved there, and I read nothing unless you say I can.'); if (!S.halted()) await S.privateTab(); await S.pause(900);
  }],
  ['page', 'Any page, made for you', true, async (S, quick) => {
    await S.practice(); await S.say('Ask where something is, and I go and show you.');
    await S.point('1856'); await S.pause(1500); await S.say('Here: the year the lighthouse was built.');
    if (!quick) {
      await S.say('I read pages aloud and you can follow along.');
      const list = (await S.to({ type: 'readable' })) || [], b = list.find(x => /keepers/.test(x.text)) || list[1];
      if (b) { await S.to({ type: 'highlight', i: b.i }); await S.say(b.text); await S.to({ type: 'highlight', i: -1 }); }
    }
    await S.say('Text too small? Bigger.'); await S.to({ type: 'applyView', view: { presets: ['huge'], hide: [] } }); await S.pause(1300);
    await S.say('Dark, or high contrast.'); await S.to({ type: 'applyView', view: { presets: ['dark'], hide: [] } }); await S.pause(1200); await S.to({ type: 'applyView', view: { presets: ['contrast'], hide: [] } }); await S.pause(1200);
    if (!quick) { await S.say('Easier letters for dyslexia, and no motion.'); await S.to({ type: 'applyView', view: { presets: ['dyslexia', 'calm', 'spacious'], hide: [] } }); await S.pause(1500); }
    await S.to({ type: 'applyView', view: { presets: [], hide: [] } });
    await S.say('I can also keep only the article, hide the rest, and remember it for that site.');
  }],
  ['forms', 'Forms', true, async S => {
    await S.practice(); await S.say('I fill in forms with you, one box at a time.');
    for (const [label, text] of [['Your name', 'Asha Rao'], ['Your city', 'Bengaluru']]) { const f = await S.field(label); if (f) { await S.to({ type: 'act', action: { type: 'type', i: f.i, text } }); await S.pause(700); } }
    await S.point('Password'); await S.say("Passwords, card numbers and codes I never type. That's blocked in the code, whatever anyone tells me. Those are yours.");
  }],
  ['errands', 'Errands', false, async S => {
    const id = await S.open('nova://demo#wall'); if (id != null) S.N.busy?.(id, true); await S.practice();
    S.pill('Sample: cheapest bus to Chennai', 'working'); await S.say('Watching something? Send me on an errand. I work in a hidden tab, and my tasks float on the right.');
    S.pill('Sample: cheapest bus to Chennai', 'done'); if (id != null) S.N.busy?.(id, false); await S.say('Two at once, with timers, reminders, and checks every fifteen minutes. I speak up when there is something to say.');
    await S.say('I can also run by myself: every morning at eight, when you open a site, or when a download ends.');
  }],
  ['safety', 'You stay in charge', true, async S => {
    await S.practice(); await S.point('Pay ₹499'); await S.say('Before anything that pays, sends, deletes or posts, I stop and ask. Watch. ' + (await S.holdSpace() ? 'Hold the space bar to answer.' : 'You can answer.'));
    if (S.halted()) return;
    const ok = await S.gate("I'm about to press \"Pay ₹499\" in the practice shop. Should I continue?");
    await S.say(ok ? 'In a real shop I would press it now. This one is only for show, so nothing was paid.' : 'So I stop. Without a clear yes, nothing happens.');
    await S.say('Web pages can\'t order me around either, and with voice ID I only listen to you.');
  }],
  ['self', 'Know yourself', true, async S => {
    await S.practice(); await S.home(); await S.say('Novella knows your day, if you want it to. Say: I spent 250 on lunch. These are sample numbers.');
    S.chips([spend(250, 'ok')]); await S.pause(1300); await S.say('My spending for today, right on the tab bar.');
    S.chips([spend(420, 'warn'), chip('water', 'Water', '6', '8', 75, 'ok', 'Water: 6 of 8, a sample')]); S.move('worried'); await S.say('Near the budget, I get worried.'); await S.pause(1600);
    S.chips([spend(420, 'warn'), chip('water', 'Water', '8', '8', 100, 'done', 'Water: goal reached, a sample')]); S.move('cheer'); await S.say('Reach a goal, and I celebrate.'); await S.pause(1600);
    await S.point('A week at a glance'); await S.say('Steps, sleep, mood and more, with trends worked out on this computer. It is encrypted, and it is yours. The AI sees totals only if you say yes.');
  }],
  ['learn', 'Learn and work', true, async (S, quick) => {
    await S.practice(); await S.say('Say teach me this page, and I walk you through it and then check what stuck.');
    if (!quick) { await S.point('a lens made of glass rings'); await S.say('The light could be seen so far because of this lens. It bends the light into one beam.'); }
    if (S.halted()) return;
    await S.quiz([{ q: 'How far could the light be seen?', choices: ['Five kilometres', 'Thirty kilometres', 'Two hundred kilometres'], answer: 1, why: 'The lens gathered it into one beam.', quote: 'seen thirty kilometres out at sea' }]);
    await S.say('What you miss comes back tomorrow. Your real answers build a skill passport, and I match it to jobs and practise the interview with you.');
  }],
  ['apps', 'Apps and skills', true, async S => {
    await S.open('nova://skills'); await S.say('Everything I can do is a skill. Add one, take one away, or teach me your own, just by telling me.');
    await S.practice(); await S.point('Connected apps'); await S.say('And I work inside your apps through MCP: Notion, Todoist, flights, jobs. I look things up freely, and ask before I change anything.');
  }],
  ['more', 'And the rest', false, async S => {
    await S.practice();
    for (const [at, say] of [['Media by voice', 'Play, pause, skip, volume, full screen and pop-out video, even in another tab.'], ['Find and history', 'Find it on this page, or the recipe you read yesterday.'], ['Downloads and PDF', 'Downloads, print, or save the page as a PDF.'], ['Bookmarks and notes', 'Bookmarks, notes, and web apps in the sidebar.'],
      ['Saved logins', 'Saved logins, encrypted. I sign you in and never see them.'], ['Extensions', 'Extensions, installed by asking.'], ['Describe the screen', 'I describe photos and screens if you can\'t see them.'], ['Calibrated hearing', 'I can learn your voice and ignore everyone else.'], ['Site notifications', 'New messages, read out.']]) { if (S.halted()) return; await S.point(at); await S.say(say); }
  }],
];
export const PART_IDS = PARTS.map(p => p[0]);

export async function showcase({ parts, quick = false } = {}, io) {
  const pick = [].concat(parts || []).filter(p => PART_IDS.includes(p));
  const list = PARTS.filter(([id, , short]) => (pick.length ? pick.includes(id) : !quick || short));
  const S = stage(io), from = (await chrome.tabs.query({ active: true }))[0]?.id;
  let shown = 0;
  await restore().catch(() => {}); // a demo cut off before this one
  try {
    for (const [, , , play] of list) {
      S.skip = false; if (io.aborted()) break;
      try { await play(S, quick); shown++; } catch (e) { io.log?.('error', `demo: ${e.message}`); } // one part that fails never ends the show
      if (!io.aborted()) await S.closeOwn(S.page()); // the strip stays clear for the next part
    }
    S.skip = false;
    if (!io.aborted()) { await S.practice(); await S.home(); S.move(DANCE); await S.say(pick.length ? "That's it. Everything is back to how it was." : "That's Novella. Everything is back to how it was. What would you like to do first?"); }
  } finally { await S.finish(); if (from != null) await chrome.tabs.update(from, { active: true }).catch(() => {}); }
  return shown;
}
