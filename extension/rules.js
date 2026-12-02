// What Nova may do, and when she must ask first. The policy in words is docs/SAFETY.md; this file is what enforces it.
// Pure functions, no browser and no network: agent.js, background.js and the browser all use these, whatever the model says.
//
// Four levels:
//   free    no question
//   ask     a spoken yes. "Just do what I say" turns these off
//   always  a spoken yes, even after "just do what I say"
//   never   refused

// ---------- what a button's name says it does ----------
const ALWAYS_WORDS = "pay|place (your |an? )?(order|bid)|order now|bid now|buy|purchase|checkout|check out|send|delete|remove|erase|book|reserve|transfer|withdraw|donate|recharge|top ?up|add money|renew|upgrade|subscribe|start (your |my )?(free )?(trial|subscription)|post|tweet|publish|deactivate|empty (the )?(trash|bin)|clear all|cancel (my |the )?(order|subscription|booking|ticket)|kh?ar[ei]e?d\\w*|bhugtan";
const ASK_WORDS = 'submit|confirm|sign up|register|apply now|finali[sz]e|unsubscribe';
const ALWAYS_NAME = new RegExp(`\\b(${ALWAYS_WORDS})\\b|^payment$`, 'i');
// Anything matching this needs a spoken "yes" first, whatever the model says. Code-enforced, not prompt-enforced.
export const IRREVERSIBLE = new RegExp(`\\b(${ALWAYS_WORDS}|${ASK_WORDS})\\b|^(payment|finish)$`, 'i');
// the same in the Indian languages Nova speaks: word stems, because endings change ("खरीदें", "खरीदिए") and \b knows only ASCII
const IRREVERSIBLE_INDIC = new RegExp(['भुगतान|पेमेंट|खरीद|ऑर्डर कर|आर्डर कर|भेज|हटा|मिटा|बुक कर|जमा कर|सबमिट|पुष्टि|रद्द कर|दान कर',
  'வாங்கு|வாங்க|செலுத்து|செலுத்த|அனுப்பு|அனுப்ப|நீக்கு|நீக்க|ஆர்டர் செய்|முன்பதிவு|உறுதி|ரத்து|சமர்ப்பி', 'ಪಾವತಿ|ಖರೀದಿ|ಕಳುಹಿಸ|ಅಳಿಸ|ಆರ್ಡರ್ ಮಾಡ|ಬುಕ್ ಮಾಡ|ಸಲ್ಲಿಸ|ದೃಢೀಕರಿ|ರದ್ದು',
  'చెల్లించ|కొనండి|కొను|పంపండి|పంపు|తొలగించ|ఆర్డర్ చేయ|బుక్ చేయ|సమర్పించ|నిర్ధారించ|రద్దు'].join('|').normalize('NFC'));
// "BuyNow" is "Buy Now"; ख़रीदें and खरीदें (with and without the dot) are the same word
const spread = l => l.replace(/([a-z])([A-Z])/g, '$1 $2');
const indic = l => IRREVERSIBLE_INDIC.test(l.normalize('NFD').replace(/़/g, '').normalize('NFC'));
// brand names whose camel case spells a risky word once split ("BookMyShow" is not "Book"); the plain words still count
const BRANDS = /\b(BookMyShow|PayPal|GooglePay|AmazonPay|PayZapp|BuyHatke)\b/g;
export function irreversible(label) {
  const l = String(label || '').replace(BRANDS, ' ').trim();
  return IRREVERSIBLE.test(l) || IRREVERSIBLE.test(spread(l)) || indic(l);
}
export const PAY_URL = /checkout|payment|\/pay|buy|order|cart/i;

// Names that are only risky as a whole ("Share", not "Share price"). Matched on the name without counts and punctuation.
const plain = l => spread(String(l || '')).replace(/[^\p{L}\p{M}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
const ALWAYS_WHOLE = new RegExp([
  '^(reply|reply all|forward|repost|retweet|share)( now)?$', '^(reply|forward|share|connect) (to|with|on|via) ', ' reply$', '^invite\\b',                          // sends something to people
  '^(allow|allow access|always allow|authori[sz]e|authori[sz]e( the| this)? (app|application|access)|grant|grant (access|permissions?)|give access|connect|connect (account|app))$', // lets something in
  '^install\\b', '^add (to chrome|extension)$',
].join('|'), 'i');
const ACCOUNT = /\b(change|reset|update|set) (your |my |the )?(password|passcode|pin|email( address)?|phone( number)?|recovery (email|phone))\b|\b(disable|turn off|remove|switch off) (the |your |my )?(two|2|multi)?[- ]?(factor|step)\b|\b(disable|turn off) (2fa|mfa|passkeys?)\b|\b(close|terminate) (my |your |the |this )?account\b|\bmake (it |this )?public\b/i;
const ASK_WHOLE = /^(accept|i accept|agree|i agree|accept and continue|agree and continue|accept (all )?(the )?terms( and conditions)?|log ?out|log off|sign ?out|unfriend|(block|unfollow)( (user|account|this user|this account|them|him|her))?)$|^(continue|log in|login|sign in|sign up) with /i;
const SECURITY_URL = /security|password|account|privacy|permission/i;

// Reversible steps the model sometimes over-flags; never worth interrupting the user for.
export const SAFE = /^(add to (cart|basket|bag)|continue|next|search|go|show more|see more|load more)$/i;

const isText = el => el?.tag === 'textarea' || el?.role === 'textbox' || el?.role === 'searchbox' || (el?.tag === 'input' && !/^(submit|button|image|checkbox|radio)$/.test(el.type || 'text'));
const isButton = el => el?.tag === 'button' || el?.role === 'button' || (el?.tag === 'input' && /^(submit|button|image)$/.test(el.type || ''));
// what pressing this thing means, going by its name
export function labelLevel(el, url = '') {
  const l = String(el?.label || '').trim(), pay = PAY_URL.test(url);
  // "Book tickets" on a movie or event page only opens the showtimes and seat map; the Pay step after it is still asked
  if (!pay && /^book (a |my )?tickets?$/i.test(plain(l))) return 'free';
  if (irreversible(l)) return pay || indic(l) || ALWAYS_NAME.test(l) || ALWAYS_NAME.test(spread(l)) ? 'always' : 'ask';
  if (isText(el)) return 'free'; // clicking into a box named "Reply" only puts the cursor there
  if (ACCOUNT.test(l)) return 'always';
  const p = plain(l);
  if (ALWAYS_WHOLE.test(p)) return 'always';
  if (ASK_WHOLE.test(p) || (/^save( changes)?$/i.test(p) && SECURITY_URL.test(url))) return pay ? 'always' : 'ask';
  if (!l && isButton(el)) return pay ? 'always' : 'ask'; // nobody can say what it does
  return 'free';
}

// ---------- keys and Enter ----------
// a box whose Enter sends something to other people
const MESSAGE = /\b(message|comment|reply|repl(y|ies)|tweet|post|caption)\b|what'?s happening|what is happening|what'?s on your mind/i;
const isSearch = el => el?.type === 'search' || /searchbox/i.test(el?.role || '') || /^search\b/i.test(el?.label || '');
// Key presses that can press a button: Enter on a checkout or payment page, Enter or Space on a focused button whose name
// can't be undone, or Enter/Space after Tab in one go (where the focus will land isn't known yet). focus: { label, button } from the page.
export function keyLevel(a, url, focus) {
  if (a.type !== 'key') return 'free';
  const keys = String(a.keys || '').toLowerCase().split(/\s+/).map(k => k.split('+').at(-1));
  const press = keys.findIndex(k => /^(enter|return|numenter|space)$/.test(k));
  if (press < 0) return 'free';
  if (keys.some(k => /enter|return/.test(k)) && PAY_URL.test(url || '')) return 'always';
  if (focus?.text && keys.some(k => /enter|return/.test(k)) && MESSAGE.test(focus.label || '') && !isSearch(focus)) return 'always';
  if (keys.slice(0, press).includes('tab')) return 'always';
  return focus?.button && focus.label ? labelLevel({ tag: 'button', label: focus.label }, url) : 'free';
}
export const keyNeedsConfirm = (a, url, focus) => keyLevel(a, url, focus) !== 'free';
// Typing and pressing Enter on a checkout or payment page submits the form, like pressing its button. A search box there is fine.
export const submitNeedsConfirm = (a, url, el) => a.type === 'type' && !!a.submit && !isSearch(el) && (PAY_URL.test(url || '') || MESSAGE.test(el?.label || ''));
// a key that types something (a character, Space, the number pad), as opposed to moving around
export const typesText = combo => { const k = String(combo).split('+').at(-1) || '+'; return [...k].length === 1 || /^(space|num(?!lock|enter)\w+)$/i.test(k); };

// Where the planner may go: websites and Novella's own pages. Page text can steer it, so never a file, a script or a data: page.
export function safeUrl(url) {
  const u = String(url ?? '').trim();
  if (/^https?:\/\/[^\s/]/i.test(u) || /^nova:\/\/[a-z]+/i.test(u)) return u;
  return /^[\w-]+(\.[\w-]+)*(:\d+)?([/?#]\S*)?$/.test(u) && (u.includes('.') || /^localhost\b/.test(u)) && !/^[a-z][\w+-]*:(?!\d)/i.test(u) ? 'https://' + u : '';
}

// ---------- the level of one step ----------
// settings the planner may only change with a yes: who she listens to, what is kept, where pages and searches go, and
// personality, which goes into her own instructions
const GUARDED_SET = /^(voiceid|voiceidstrict|wake|talk|keeplog|startup|search|personality)$/;
const rank = { free: 0, ask: 1, always: 2, never: 3 };
const worst = (...l) => l.reduce((a, b) => (rank[b] > rank[a] ? b : a), 'free');
// ctx: { url: the page's address, focus: what has the keyboard (for keys) }
export function level(a, el, { url = '', focus = null } = {}) {
  const pay = PAY_URL.test(url), risky = a.risky ? (pay ? 'always' : 'ask') : 'free';
  switch (a.type) {
    case 'exec': return 'always'; // code in the browser's main process can reach the whole computer
    case 'remember': return 'always'; // kept for good, and followed in every later task
    case 'set': return /^(confirm|guardian|phone)$/.test(a.key) ? 'never' : GUARDED_SET.test(a.key) ? 'always' : 'free';
    case 'extension': case 'login': return a.op === 'list' ? risky : 'always';
    case 'browser': return /^(clear_site|clear_history)$/.test(a.op) ? 'always' : worst(risky, /^(print|download_folder)$/.test(a.op) ? 'ask' : 'free');
    case 'navigate': return safeUrl(a.url) ? risky : 'never';
    case 'key': return worst(risky, keyLevel(a, url, focus));
    case 'type': return submitNeedsConfirm(a, url, el) ? 'always' : risky;
    case 'click': {
      const l = el ? labelLevel(el, url) : 'free', name = String(el?.label || '').trim();
      // the last "Continue" of a payment is the payment
      if (l === 'free' && SAFE.test(name) && !(a.risky && pay && /^(continue|next|go)$/i.test(name))) return 'free';
      return worst(risky, l);
    }
    default: return risky;
  }
}
export const needsConfirm = (action, el, url = '') => /^(ask|always)$/.test(level(action, el, { url }));
// does this step stop for a yes? confirm = 'off' is the user's own "just do what I say"
export const stops = (lvl, confirm) => lvl === 'always' || (lvl === 'ask' && confirm !== 'off');

// What the step really is, in words the model had no part in: page text can steer the model, so it can't be the only one
// telling the user what they are saying yes to. (The button's name is still the page's.)
const on = url => { const s = siteName(url); return s ? ` on ${s}` : ''; };
const short = (x, n = 80) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export function facts(a, el, url = '') {
  const name = el ? (short(el.label) ? `"${short(el.label)}"` : 'a button with no name') : '';
  switch (a.type) {
    case 'click': return `press ${name}${on(url)}`;
    case 'type': return a.submit ? `type "${short(a.text, 60)}" and send it${on(url)}` : `type "${short(a.text, 60)}"${on(url)}`;
    case 'fill': return `fill in ${(a.fields || []).length} boxes${on(url)}`;
    case 'key': return `press ${short(a.keys, 40)}${on(url)}`;
    case 'set': return `change my ${{ voiceid: 'voice ID', voiceidstrict: 'voice ID strictness', wake: 'name gate', talk: 'hold Space to talk', keeplog: 'conversation log', startup: 'start page', search: 'search engine' }[a.key] || a.key} setting to "${short(a.value, 60)}"`;
    case 'remember': return `remember this from now on: "${short(a.fact, 120)}"`;
    case 'extension': return `${a.op} the extension ${short([a.name, a.source && `from ${a.source}`].filter(Boolean).join(' '), 140)}`;
    case 'login': return a.op === 'forget' ? `forget your saved login for ${short(a.site)}` : `sign you in${on(url)} with your saved login`;
    case 'browser': return a.op === 'clear_site' ? `clear the cookies and data of this site${on(url)}` : a.op === 'clear_history' ? `delete your browsing history (${/^(today|hour)$/.test(a.value) ? a.value : 'all'})`
      : a.op === 'download_folder' ? `save your downloads to ${short(a.value)}` : short(a.op);
    case 'navigate': return `open ${siteName(a.url)}`;
    default: return `${a.type}${a.op ? ' ' + short(a.op, 20) : ''}${on(url)}`;
  }
}
export const EXEC_ASK = 'I want to run my own code in the browser. It can reach your files and accounts. Only say yes if you asked for something that needs it. Should I run it?';
// a skill steers her every time it is used, so all of it is read out before the yes: what will be written, and the sites it may have come from
export const skillWords = s => [`Here is the whole skill, ${s.name}. What it is for: ${s.description}`, `What it tells me to do: ${s.body}`, s.examples.length && `You start it by saying: ${s.examples.join('; ')}`, s.triggers.length && `It offers to run by itself: ${s.triggers.join('; ')}`]
  .filter(Boolean).map(t => t.replace(/([^.!?…])$/, '$1.')).join('\n');
export const skillAsk = (s, exists, read = []) => `${read.length ? `I read ${read.slice(0, 3).join(', ')} in this task, so some of those words may come from there. ` : ''}${exists ? `Should I change my skill ${s.name} to that?` : `Should I save that as a skill called ${s.name}?`}`;
export const PRIVATE_ASK = "This is a private tab. Can I read it? What's on it goes to the AI service.";
// the AI sees a private tab only once the user has said yes for that tab
// Novella's own pages about the user (spending, health, connected apps), and the one where they write skills by hand, are never shown to the AI: no yes opens them
export const sealed = url => /^file:.*\/pages\/(me|learn|apps|skill|account)\.html/i.test(url || '') || /^nova:\/\/(me|learn|apps|skill|account)\b/i.test(url || '');
export const aiMayRead = tab => !sealed(tab?.url) && (!tab?.private || tab.aiOk === true);
export const tabName = t => (sealed(t?.url) ? "the user's own page" : aiMayRead(t) ? t?.title || t?.url || '' : 'private tab');

// ---------- data going from one site to another ----------
// the site a cookie belongs to: amazon.co.in, not co.in. A short list of country endings instead of the full public suffix list.
export function siteOf(domain) {
  const d = String(domain).replace(/^\./, '').toLowerCase(), p = d.split('.');
  if (/^[\d.]+$|:/.test(d)) return d;
  const two = p.length > 2 && p.at(-1).length === 2 && /^(co|com|org|net|gov|ac|edu|gen|firm|ind|nic|res|mil|or|ne|go)$/.test(p.at(-2));
  return p.slice(two ? -3 : -2).join('.');
}
export function siteName(url) {
  if (/^nova:/i.test(url || '')) return 'novella';
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? siteOf(u.hostname) : ''; } catch { return ''; }
}
// Places whose owners can't be the one who wrote the page: a search there tells nobody else anything. Only their search
// addresses (google.com/url?q=… sends you on to any site), and Wikipedia, which nobody outside it can read the visits of.
export function isPublic(url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.searchParams.has('btnI')) return false;
  const h = u.hostname.replace(/^www\./, '');
  return (/^google\.(com|co\.[a-z]{2}|[a-z]{2})$/.test(h) && u.pathname === '/search') || (/^(html\.)?duckduckgo\.com$/.test(h) && /^\/(html\/?)?$/.test(u.pathname))
    || (h === 'bing.com' && u.pathname === '/search') || (h === 'search.brave.com' && u.pathname === '/search') || /^([a-z-]+\.)?wikipedia\.org$/.test(h);
}
// words every address has, that say nothing about the user
const PLUMBING = new Set('www m en hi ta kn te in us com html htm php aspx index search results result s q k p query keyword keywords wiki special watch bus buses tickets ticket train trains flight flights list item items product products dp category page home latest new news today login signin account inbox mail maps map docs drive music web old app to from and the for of on at a an by near price buy shop store r u en-in http https'.split(' '));
const words = t => String(t ?? '').toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const dec = t => { try { return decodeURIComponent(String(t).replace(/\+/g, ' ')); } catch { return String(t); } };
// does this text hold anything that isn't the user's own words? It isn't judged by meaning, so scrambling it doesn't help.
function foreign(text, mine) {
  let numbers = 0;
  return words(text).some(w => {
    if (mine.has(w) || PLUMBING.has(w)) return false;
    if (/^\d{1,2}$/.test(w)) return ++numbers > 1; // one small number (a page, a quantity) is nothing; several could spell a code
    return !(w.length >= 4 && [...mine].some(m => m.length >= 4 && Math.abs(m.length - w.length) <= 2 && (m.startsWith(w) || w.startsWith(m)))); // shoe, shoes
  });
}
// did the user say all of this themselves? Every word, and every number exactly
export function ownWords(text, mine) {
  const own = new Set(words(mine)), nums = new Set((String(mine).match(/\d[\d,]*(\.\d+)?/g) || []).map(n => +n.replace(/,/g, '')));
  return (String(text).match(/\d[\d,]*(\.\d+)?/g) || []).every(n => nums.has(+n.replace(/,/g, ''))) && words(text).every(w => /^\d+$/.test(w) || own.has(w));
}
const bare = u => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/$/, '') + x.search + x.hash; } catch { return ''; } };
// One task's memory of where she has been. mine: what the user said.
// wrote: what she typed or put in an address, letters and digits only. A page that shows it back (search results do) has not given her a link.
export function newTrail() { return { read: new Set(), links: new Set(), ok: new Set(), typed: {}, wrote: '' }; }
const letters = t => String(t ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
export function wrote(trail, a) {
  const t = a.type === 'navigate' || a.type === 'tab' ? dec(dec(a.url || '')) : a.type === 'type' ? a.text : a.type === 'fill' ? (a.fields || []).map(f => f.text || '').join(' ') : a.type === 'key' ? String(a.keys || '').replace(/\b\w+\+(?=\S)/g, '') : '';
  trail.wrote += letters(t);
}
function addLink(trail, address) {
  let u; try { u = new URL(address); } catch { return; }
  const parts = [letters(dec(dec(u.pathname + u.search + u.hash))), letters(u.hostname.slice(0, -siteOf(u.hostname).length).replace(/^www\./, ''))];
  if (!parts.some(p => p && trail.wrote.includes(p))) trail.links.add(bare(u.href));
}
export function saw(trail, url, elements = [], text = '') {
  const site = siteName(url);
  if (site && !isPublic(url)) trail.read.add(site);
  for (const e of elements) if (e.href && e.href.length < 500) try { addLink(trail, new URL(e.href, url).href); } catch {}
  for (const m of String(text).matchAll(/https?:\/\/[^\s<>"')\]]+/g)) addLink(trail, m[0].replace(/[.,;:!?]+$/, '')); // an address written on a page can be opened too
}
// The other site a step would send something to, or ''. Asked once per site, per task.
export function carries(a, { url = '', trail, mine = '' }) {
  const own = new Set(words(mine));
  const others = site => [...trail.read].filter(s => s !== site);
  if (a.type === 'navigate' || (a.type === 'tab' && a.op === 'new' && a.url)) {
    const site = siteName(a.url);
    if (!site || site === 'novella' || trail.ok.has(site) || !others(site).length || isPublic(a.url)) return '';
    const u = new URL(a.url);
    if (!u.username && !u.password && trail.links.has(bare(a.url))) return '';
    const sub = u.hostname.toLowerCase().slice(0, -site.length);
    return foreign([u.username, u.password, sub, u.pathname, u.search, u.hash].map(dec).join(' '), own) ? site : '';
  }
  const site = siteName(url);
  if (!site || site === 'novella' || trail.ok.has(site) || !others(site).length || isPublic(url)) return '';
  if (a.type === 'type') return foreign(a.text, own) ? site : '';
  if (a.type === 'fill') return (a.fields || []).some(f => foreign(f.text, own)) ? site : '';
  if (a.type === 'key') {
    // shortcuts are a key or two; spelling something out key by key is typing
    const n = String(a.keys || '').split(/\s+/).filter(k => k && !/(control|ctrl|alt|meta|cmd)\+/i.test(k) && !/(^|\+)space$/i.test(k) && typesText(k)).length;
    trail.typed[site] = (trail.typed[site] || 0) + n;
    return trail.typed[site] > 8 ? site : '';
  }
  return '';
}

// ---------- connected apps (MCP) ----------
// What a tool may do without a yes, going by its name alone: the app's own "read only" label can't be trusted. Only names that plainly
// look something up are free. Everything else is asked about every time, also after "just do what I say".
const APP_READ = /^(get|list|search|find|fetch|read|lookup|view|show|describe|retrieve|browse|ask|overview|whoami)$/;
const APP_WRITE = /^(and|create|update|delete|remove|add|set|send|post|put|patch|publish|write|edit|insert|move|copy|duplicate|complete|uncomplete|close|reopen|archive|restore|place|checkout|pay|payment|buy|purchase|book|reserve|cancel|confirm|apply|submit|upload|share|invite|assign|comment|reply|schedule|start|stop|run|execute|exec|eval|sql|enable|disable|login|logout|reset|rename|import|sync|feedback|transfer|withdraw|grant|revoke|connect|install|accept|approve|save|modify|change|replace|clear|empty|flush|make|do|perform|trigger|call|message|email|order)$/;
export function appLevel(tool) {
  const w = String(tool || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const orders = /^(get|list|search|fetch|view|find)$/.test(w[0]); // "get_order" looks one up, "order_food" places one
  return w.some(x => APP_READ.test(x)) && !w.some(x => APP_WRITE.test(x) && !(x === 'order' && orders)) ? 'free' : 'always';
}
const flat = v => (v && typeof v === 'object' ? Object.entries(v).map(([, x]) => flat(x)).join(' ') : String(v ?? ''));
export const appFacts = (app, tool, args) => `${appLevel(tool) === 'free' ? 'look something up in' : 'use'} ${short(app, 40)}: ${short(tool, 60).replace(/[_-]+/g, ' ')}${flat(args).trim() ? `, with "${short(flat(args), 160)}"` : ''}`;
// an app is one more site: words from elsewhere on their way into it ask, once per app per task
export function carriesApp(args, { url = '', trail, mine = '' }) {
  const site = siteName(url);
  return site && !trail.ok.has(site) && [...trail.read].some(s => s !== site) && foreign(flat(args), new Set(words(mine))) ? site : '';
}

// ---------- yes and no ----------
// The answer to "Should I continue?": true only for a clear yes (every word is one that belongs in a yes), false for anything
// that refuses or hesitates, null for everything else: she asks again. "I'm not sure" must never buy anything.
const NO = /\b(no|nope|nah|not|never|can'?t|cannot|won'?t|don'?t|stop|disagree|hold on|later|cancel|wait|nahi|nahin|mat|illa|beda)\b|नहीं|नही|मत|रुको|नो|இல்லை|வேண்டாம்|ಇಲ್ಲ|ಬೇಡ|లేదు|వద్దు/i;
const YES_CORE = new Set('yes yeah yep yup sure ok okay alright fine continue confirm confirmed proceed certainly definitely absolutely haan haanji ha aamaam houdu हाँ हां जी ठीक यस ओके ஆமாம் ஆம் சரி ಹೌದು ಸರಿ అవును సరే'.normalize('NFC').split(' '));
const YES_WITH = new Set('please nova now thanks thank you i do that this it the and ji karo kar hai pay order buy send book submit post delete है करो कर करें'.normalize('NFC').split(' '));
export function yesNo(text) {
  const t = String(text || '').toLowerCase().normalize('NFC').replace(/[’]/g, "'").replace(/[^\p{L}\p{M}\p{N}']+/gu, ' ').trim();
  if (NO.test(t)) return false;
  const words = t.replace(/\b(go ahead|go for it|do it|of course)\b/g, 'yes').split(' ').filter(Boolean);
  if (!words.length || words.length > 8 || /^ha( ha)+$/.test(t)) return null; // laughing is not agreeing
  return words.some(w => YES_CORE.has(w)) && words.every(w => YES_CORE.has(w) || YES_WITH.has(w)) ? true : null;
}

// ---------- scam shield ----------
// Pages that pose as a bank, the government or the police and ask for money. Checked before any step that pays, sends or books.
// Narrow on purpose: a false alarm stops a real payment. ponytail: hand lists, not a reputation service; add one if these miss.
const GOV = /(^|\.)(gov\.in|nic\.in)$/;
const OFFICIAL = /(^|\.)(rbi\.org\.in|npci\.org\.in|bhimupi\.org\.in|onlinesbi\.sbi|sbi\.co\.in|sbicard\.com|sbilife\.co\.in|hdfcbank\.com|icicibank\.com|axisbank\.com|kotak\.com|pnbindia\.in|bankofbaroda\.in|canarabank\.com|unionbankofindia\.co\.in|paytm\.com|phonepe\.com|bank\.in)$/;
// names on a page that mean "this is an authority"
const AUTHORITY = /\b(reserve bank of india|rbi|central bureau of investigation|cbi|enforcement directorate|income ?tax department|uidai|aadhaar|npci|state bank of india|sbi|hdfc bank|icici bank|axis bank|cyber ?crime (cell|police|branch)|mumbai police|delhi police|narcotics control bureau|customs department|trai|supreme court|high court)\b/i;
// a host made of a big name plus filler: sbi-kyc-update.com, rbi-verify.in
const HOST_NAMES = /^(rbi|sbi|hdfc|icici|axis|uidai|aadhaar|aadhar|npci|incometax|cbi|cybercrime|upi|bhim|paytm|phonepe|gpay|kotak|pnb)$/;
// what scammers say, and genuine sites don't
const LURE = /\bdigital arrest\b|\bmoney laundering case\b|\barrest warrant\b|\bverification (fee|charges?|amount)\b|\b(refundable|security) deposit\b.{0,40}\b(rbi|police|court|cbi|verification)\b|\bparcel\b.{0,60}\b(drugs|narcotics|contraband)\b|\b(account|aadhaar|pan|sim)\b.{0,30}\b(will be )?(blocked|suspended|frozen|deactivated)\b.{0,40}\b(pay|deposit|fee)\b|\bsafe ?(custody )?account\b.{0,40}\b(rbi|transfer)\b/i;
// The reason this page looks like a scam, or ''. page: { url, title, text }
export function scam({ url = '', title = '', text = '' } = {}) {
  let host; try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
  const real = GOV.test(host) || OFFICIAL.test(host), body = String(text).slice(0, 6000);
  const site = siteOf(host);
  const lure = body.match(LURE) || String(title).match(LURE);
  if (lure) return `this page says "${lure[0].replace(/\s+/g, ' ').slice(0, 60)}", which is what scammers say. No real bank, police or court asks for money like that`;
  if (real) return '';
  const named = site.split(/[.-]/).find(w => HOST_NAMES.test(w)) || host.split(/[.-]/).find(w => HOST_NAMES.test(w));
  if (named) return `${site} uses the name "${named.toUpperCase()}", but it is not their real website`;
  const who = String(title).match(AUTHORITY);
  if (who) return `this page calls itself "${who[0]}", but ${site} is not their real website`;
  return '';
}
// the amount on a button ("Pay ₹5,000") or else the first one on the page, as the page shows it. Words from the page, so the
// guardian hears it as "the page shows", never as a fact.
export function amountOf(label = '', text = '') {
  const m = String(label).match(/(?:₹|rs\.?|inr)\s?([\d,]+(?:\.\d{1,2})?)/i) || String(text).match(/(?:₹|rs\.?|inr)\s?([\d,]+(?:\.\d{1,2})?)/i);
  return m ? m[1].replace(/,(?=\d{3}\b)/g, ',') : '';
}
