// AccessNull — content script. The page's hands and eyes: snapshot, numbered marks, actions.
// Stateless on purpose: the agent loop lives in the side panel and survives navigation;
// this script is re-injected on every page load.
(() => {
  if (window.__accessnull) return; // injected twice (manifest + scripting fallback)

  const INTERACTIVE =
    'a[href],button,input:not([type=hidden]),select,textarea,summary,[contenteditable=""],[contenteditable=true],' +
    '[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=option],[role=combobox],[role=searchbox],[role=textbox],[onclick],[tabindex="0"]';
  const MAX = 250;
  let refs = []; // mark number -> live DOM node, rebuilt on every snapshot

  const clean = s => (s || '').replace(/\s+/g, ' ').trim();

  function labelFor(el) {
    const by = el.getAttribute('aria-labelledby');
    const labelled = by && clean(by.split(/\s+/).map(id => document.getElementById(id)?.textContent).join(' '));
    const forLabel = el.id && clean(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent);
    const wrapLabel = clean(el.closest('label')?.textContent);
    const img = el.querySelector?.('img[alt]')?.alt;
    return clean(
      el.getAttribute('aria-label') || labelled || forLabel ||
      (el.tagName === 'INPUT' && ['submit', 'button'].includes(el.type) && el.value) ||
      el.placeholder || wrapLabel || el.title || el.alt || img ||
      (el.tagName !== 'SELECT' && el.textContent) || el.name || ''
    ).slice(0, 90);
  }

  function visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return null;
    return r;
  }

  function describe(el, i, r) {
    const tag = el.tagName.toLowerCase();
    const d = { i, tag, label: labelFor(el) };
    const role = el.getAttribute('role');
    if (role) d.role = role;
    if (tag === 'input') d.type = el.type;
    if (tag === 'a') d.href = (el.getAttribute('href') || '').slice(0, 500); // the planner never sees it; installs and downloads need the whole address
    // secrets never leave the page: the planner only learns that the field is filled
    if ('value' in el && tag !== 'button' && el.type !== 'submit' && el.value) d.value = isSecret(el) ? '(filled, hidden)' : String(el.value).slice(0, 60);
    if (tag === 'select') d.options = [...el.options].slice(0, 15).map(o => clean(o.text));
    if (el.checked) d.checked = true;
    if (el.disabled) d.disabled = true;
    if (r.bottom < 0 || r.top > innerHeight) d.offscreen = true;
    return d;
  }

  // Whole-page snapshot: in-view elements first, then the rest, up to MAX.
  function snapshot({ marks = true } = {}) {
    refs = [];
    const inView = [], below = [];
    for (const el of document.querySelectorAll(INTERACTIVE)) {
      if (el.closest('#accessnull-root')) continue;
      const r = visible(el);
      if (!r) continue;
      (r.bottom >= 0 && r.top <= innerHeight ? inView : below).push([el, r]);
    }
    const elements = [];
    for (const [el, r] of [...inView, ...below]) {
      const d = describe(el, elements.length + 1, r);
      if (!d.label && !['input', 'textarea', 'select'].includes(d.tag)) continue; // unlabeled icon: vision fallback territory
      refs[d.i] = el;
      elements.push(d);
      if (elements.length >= MAX) break;
    }
    if (marks) drawMarks();
    return {
      url: location.href,
      title: document.title,
      scroll: { y: Math.round(scrollY), max: Math.round(document.documentElement.scrollHeight - innerHeight) },
      elements,
      // Spotify & co. play from a media element that is never put in the page: the media session still says so
      media: [...document.querySelectorAll('video,audio')].some(m => !m.paused && !m.ended && m.currentTime > 0) || navigator.mediaSession?.playbackState === 'playing'
        ? `playing${navigator.mediaSession?.metadata?.title ? `: "${navigator.mediaSession.metadata.title}" by ${navigator.mediaSession.metadata.artist}` : ''}${(v => v ? `, volume ${v.muted ? 'muted' : Math.round(v.volume * 100) + '%'}` : '')([...document.querySelectorAll('video,audio')].find(m => !m.paused))}`
        : 'nothing is playing',
      text: pageText(3500),
      ...((view.presets.length || view.hide.length) && { view: `restyled for the user: ${view.presets.join(', ') || 'no style'}; ${view.hide.length} parts hidden (use view original to see everything)` }),
    };
  }

  // dates drawn inside a shadow root (GitHub's <relative-time>) have no text for innerText: write the exact time next to them,
  // clipped to nothing on screen, so reading the page gets "3 hours ago (1 Dec 2026, 11:40 pm)"
  function stampTimes() {
    for (const t of document.querySelectorAll('relative-time[datetime], time-ago[datetime], local-time[datetime], time[datetime]')) {
      if (t.nextSibling?.dataset?.novaTime) continue;
      const d = new Date(t.getAttribute('datetime'));
      if (isNaN(d)) continue;
      const s = document.createElement('span');
      s.dataset.novaTime = '1';
      s.style.cssText = 'position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important';
      s.textContent = ` (${d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })})`;
      t.after(s);
    }
  }

  function pageText(limit) {
    try { stampTimes(); } catch {} // a page that fights DOM changes still gets read
    // an open dialog (a seat picker, a sign-in popup) is what's in front: read that, not the page behind it
    const dlg = [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]')].find(d => visible(d) && clean(d.innerText).length > 200);
    if (dlg) return clean(dlg.innerText).slice(0, limit);
    const body = clean(document.body?.innerText);
    // <main>/<article> is the content, unless it's a small box (a promo, a cookie notice) on a page with far more
    const main = clean(document.querySelector('main,[role=main],article')?.innerText);
    let text = main && main.length > body.length * 0.3 ? main : body;
    // a long page read from the top never reaches what the user scrolled to: start just above the viewport
    if (text.length > limit && scrollY > innerHeight) {
      const at = text.indexOf(clean(document.elementFromPoint(innerWidth / 2, innerHeight * 0.2)?.innerText).slice(0, 40));
      if (at > 0) text = text.slice(Math.max(0, at - 300));
    }
    return text.slice(0, limit);
  }

  // ---------- read aloud: readable blocks from where the user is, with a soft highlight ----------
  let blocks = [], lit = null;
  function readable() {
    const root = document.querySelector('main,article,[role=main]') || document.body;
    blocks = [...root.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre')].filter(el => {
      if (el.closest('nav,header,footer,aside,#accessnull-root') || el.querySelector('p,li')) return false;
      const r = visible(el);
      return r && r.bottom > 60 && clean(el.innerText).length > 2;
    });
    return blocks.map((el, i) => ({ i, text: clean(el.innerText).slice(0, 1200) }));
  }
  function highlight(i) {
    if (lit) { lit.style.backgroundColor = lit.dataset.anBg || ''; lit.style.boxShadow = lit.dataset.anShadow || ''; }
    lit = blocks[i];
    if (!lit) return;
    lit.dataset.anBg = lit.style.backgroundColor; lit.dataset.anShadow = lit.style.boxShadow;
    lit.style.transition = 'background-color .3s';
    lit.style.backgroundColor = 'rgba(255, 214, 10, .28)';
    lit.style.boxShadow = '0 0 0 6px rgba(255, 214, 10, .28)';
    lit.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // ---------- numbered marks overlay (set-of-marks, so users can also say "click 7") ----------
  let overlay = null;
  function drawMarks() {
    clearMarks();
    overlay = document.createElement('div');
    overlay.id = 'accessnull-root';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
    for (let i = 1; i < refs.length; i++) {
      const el = refs[i];
      const r = el?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > innerHeight) continue;
      const tag = document.createElement('div');
      tag.textContent = i;
      tag.style.cssText =
        `position:fixed;left:${Math.max(0, r.left - 4)}px;top:${Math.max(0, r.top - 8)}px;` +
        'background:#ffd60a;color:#000;font:700 11px/14px system-ui;padding:0 4px;border-radius:7px;' +
        'box-shadow:0 0 0 1.5px #000';
      overlay.appendChild(tag);
    }
    document.documentElement.appendChild(overlay);
  }
  function clearMarks() {
    overlay?.remove();
    overlay = null;
  }
  // marks go stale when the page moves
  addEventListener('scroll', () => overlay && clearMarks(), { passive: true });

  function flash(el) {
    const ring = document.createElement('div');
    const r = el.getBoundingClientRect();
    ring.style.cssText =
      `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;` +
      'border:3px solid #ffd60a;border-radius:8px;box-shadow:0 0 0 3px #000,0 0 24px #ffd60a;' +
      'pointer-events:none;z-index:2147483647;transition:opacity .6s';
    ring.id = 'accessnull-root';
    document.documentElement.appendChild(ring);
    setTimeout(() => (ring.style.opacity = 0), 700);
    setTimeout(() => ring.remove(), 1400);
  }

  // ---------- actions ----------
  // React/Vue track value via the prototype setter; plain `el.value = x` is silently ignored by them.
  function setValue(el, text) {
    el.focus();
    // contenteditable, or a div acting as a textbox/combobox: the input setter would throw "Illegal invocation"
    if (el.isContentEditable || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      document.execCommand('selectAll');
      document.execCommand('insertText', false, text);
      return;
    }
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // a date or number box silently empties itself when the text isn't in its own format
  const FORMAT = { date: 'Use YYYY-MM-DD.', time: 'Use HH:MM (24 hours).', month: 'Use YYYY-MM.', week: 'Use YYYY-Www.', 'datetime-local': 'Use YYYY-MM-DDTHH:MM.', number: 'Digits only.' };
  const refusedValue = (el, text) => el.type in FORMAT && String(text ?? '') !== '' && el.value === '';

  function pressEnter(el) {
    let free = true; // the page handled Enter itself (a chat box sending): submitting the form as well would do it twice
    for (const type of ['keydown', 'keypress', 'keyup'])
      free = el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })) && free;
    if (!free) return;
    const form = el.form || el.closest?.('form');
    if (form) form.requestSubmit ? form.requestSubmit() : form.submit();
  }

  // the options of a suggestion list that opened under a box just typed into (visible, below it, within 500 px)
  const suggestionItems = () => [...document.querySelectorAll('[role=option], [role=listbox] > *, [class*=suggest] li, [class*=autocomplete] li, [class*=Suggest] li, [class*=dropdown] li, [class*=search] li')];
  // only items that appeared after typing: a listing already on the page (search results, bus rows) is not a suggestion list
  async function suggestionsBelow(el, before = new Set()) {
    await new Promise(r => setTimeout(r, 700));
    const box = el.getBoundingClientRect();
    const items = suggestionItems().filter(x => !before.has(x))
      .filter(x => { const r = x.getBoundingClientRect(); return r.height > 4 && r.top >= box.top && r.top - box.bottom < 500 && clean(x.innerText).length > 1; });
    return [...new Set(items.map(x => clean(x.innerText).replace(/\s+/g, ' ').slice(0, 60)))].slice(0, 6);
  }

  function isSecret(el) {
    const ac = [el.autocomplete, el.name, el.id, el.placeholder, el.getAttribute?.('aria-label'), el.dataset?.novaWallet].join(' ');
    // a PIN as a word of its own (PIN, mPIN, atmPin, atm_pin, "PIN code"), not the letters inside shipping, pincode or opinion
    const pin = /(^|[^a-z])m?pin(?![a-z])/i.test(ac.replace(/([a-z])(?=[A-Z])/g, '$1 '));
    // a site may name the box only in its visible label ("Enter OTP"), or split a code over one-letter boxes
    const label = /^(INPUT|TEXTAREA)$/.test(el.tagName) ? labelFor(el) : '';
    if (/\b(password|passcode|cvv|cvc|otp|one[- ]time (password|passcode|code|pin)|card (number|no)|(debit|credit) card( number)?|upi ?pin|atm ?pin|m?pin(?! ?code))\b/i.test(label)) return true;
    if (el.maxLength === 1) for (let p = el.parentElement, k = 0; p && k < 3; p = p.parentElement, k++) if ([...p.querySelectorAll('input')].filter(x => x.maxLength === 1).length >= 4) return true;
    return el.type === 'password' || el.dataset?.novaSecret === '1' || /cc-|card|cvv|cvc|otp|one-time|passcode|upi.?pin|wallet/i.test(ac) || (el.autocomplete !== 'postal-code' && pin);
  }

  // what a key press would land on: Nova never types into a secret box, and asks before pressing a button that can't be undone
  function focusInfo() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body) return { label: '', button: false, secret: false, frame: false, text: false };
    const button = el.matches('button,a[href],summary,[role=button],[role=link],input[type=submit],input[type=button],input[type=image]');
    return { label: labelFor(el), button, secret: isSecret(el), frame: /^I?FRAME$/.test(el.tagName), type: el.type, role: el.getAttribute('role'),
      text: el.isContentEditable || el.matches('textarea,[role=textbox],input:not([type=button]):not([type=submit])') };
  }

  // ---------- chibi Nova on the page (Novella only: browser/guide.js; the Chrome extension has no __novaGuide) ----------
  // She is there only with her avatar on, in a tab the user is looking at; otherwise everything works as before.
  const nova = () => { try { const g = globalThis.__novaGuide; return g?.ready() ? g : null; } catch { return null; } };
  // runs one of her moves; false if she couldn't (then the caller does the plain thing)
  const withNova = async f => { try { return (await f()) !== false; } catch (e) { console.warn('Nova on the page:', e?.message); return false; } };

  // the exact words on the page, as a Range. Spaces and line breaks are ignored (text is split across nodes and lines),
  // and so are citation marks ("1998[1]"); if the whole quote isn't there, its first words, then its most telling word
  function findText(q) {
    const norm = x => x.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-');
    const map = []; let hay = '';
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement?.closest('script,style,noscript,template,#accessnull-root,sup.reference') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n; (n = w.nextNode());) {
      if (!n.data.trim() || !n.parentElement.getClientRects().length) continue;   // hidden text can't be shown
      const t = norm(n.data);
      for (let i = 0; i < t.length; i++) if (!/\s/.test(t[i])) { hay += t[i]; map.push([n, i]); }
    }
    const range = (at, len) => { const r = document.createRange(); r.setStart(map[at][0], map[at][1]); r.setEnd(map[at + len - 1][0], map[at + len - 1][1] + 1); return r; };
    const main = document.querySelector('main,[role=main],article,#content');
    const find = needle => {
      needle = norm(needle).replace(/\[(\d+|[a-z]|citation needed|note \d+)\]/g, '').replace(/\s+/g, '');
      if (needle.length < 2) return null;
      let best = null;
      for (let at = hay.indexOf(needle), k = 0; at >= 0 && k < 30; at = hay.indexOf(needle, at + 1), k++) {
        const r = range(at, needle.length);
        if (!main || main.contains(r.startContainer)) return r;   // the article itself beats the menus and footers
        best ||= r;
      }
      return best;
    };
    const words = String(q || '').trim().split(/\s+/);
    return find(q) || (words.length > 5 && find(words.slice(0, 5).join(' '))) || (words.length > 2 && find(words.slice(0, 3).join(' ')))
      || find([...words].sort((x, y) => /\d/.test(y) - /\d/.test(x) || y.length - x.length)[0] || '');
  }

  async function act(a) {
    const el = a.i != null ? refs[a.i] : null;
    if (a.i != null && !el?.isConnected) return { ok: false, error: `element ${a.i} is gone, take a new snapshot` };
    if (a.expect != null && el && labelFor(el) !== a.expect) return { ok: false, error: `the page changed: element ${a.i} is no longer "${a.expect}", take a new snapshot` };
    clearMarks();
    switch (a.type) {
      case 'click': {
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { ok: false, error: `"${labelFor(el)}" is disabled (greyed out): something else has to be filled in or chosen first` };
        const g = nova();
        // she's out on the page: she hops onto the button and stamps on it
        if (!(g?.here && await withNova(() => g.stomp(el)))) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); flash(el); await new Promise(r => setTimeout(r, 250)); }
        el.focus?.();
        // new tabs disorient someone who can't see them: keep the journey in one tab
        el.closest('a[target]')?.removeAttribute('target');
        el.click();
        return { ok: true, did: `clicked "${labelFor(el)}"` };
      }
      case 'type': {
        if (!el) return { ok: false, error: 'type needs an element number' };
        if (isSecret(el)) return { ok: false, error: 'refused: passwords and card details must be typed by the user' };
        const g = nova();
        const before = new Set(suggestionItems().filter(x => x.getBoundingClientRect().height > 4)); // already showing before typing
        // she writes it in, letter by letter, with a giant pencil
        if (!(g && a.text && await withNova(() => g.write(el, a.text, setValue)))) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); flash(el); }
        setValue(el, a.text ?? '');
        if (refusedValue(el, a.text)) return { ok: false, error: `"${labelFor(el)}" did not accept "${a.text}". ${FORMAT[el.type] || ''}` };
        if (a.submit) pressEnter(el);
        // an autocomplete box (city, airport, address): most such sites ignore typed text until a suggestion is picked
        const sugg = a.submit ? [] : await suggestionsBelow(el, before);
        if (sugg.length) return { ok: true, did: `typed "${a.text}" into "${labelFor(el)}". A suggestion list opened: ${sugg.map(x => `"${x}"`).join(', ')}. Sites like this usually accept only a picked suggestion: click the right one (it is in the element list) before searching` };
        return { ok: true, did: `typed "${a.text}" into "${labelFor(el)}"${a.submit ? ' and pressed Enter' : ''}` };
      }
      case 'fill': {
        const done = [], failed = [];
        for (const f of a.fields || []) {
          const el = refs[f.i];
          if (!el?.isConnected) { failed.push(`${f.i} gone`); continue; }
          if (isSecret(el)) { failed.push(`refused secret field "${labelFor(el)}"`); continue; }
          const g = nova();
          const shown = g && await withNova(() => f.check != null ? g.stomp(el)   // stamps the box
            : f.option != null && el.tagName === 'SELECT' ? g.show(el) : f.text ? g.write(el, f.text, setValue) : false);
          if (!shown) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); flash(el); }
          if (f.check != null) {
            // only a real box gets ticked: a "Terms & Conditions" link opens a popup, and closing it cleared the form (BMS, 2 Dec)
            const box = /^(checkbox|radio)$/.test(el.type) || /^(checkbox|radio|switch|menuitemcheckbox)$/.test(el.getAttribute('role') || '') || el.hasAttribute('aria-checked');
            if (!box) { failed.push(`"${labelFor(el)}" is not a checkbox (a link or button), so nothing was ticked; don't click it unless the page needs it`); continue; }
            if ((el.checked ?? el.getAttribute('aria-checked') === 'true') !== !!f.check) el.click(); // a drawn checkbox says so in aria-checked
          } else if (f.option != null && el.tagName === 'SELECT') {
            const opt = [...el.options].find(o => clean(o.text).toLowerCase().includes(String(f.option).toLowerCase()));
            if (!opt) { failed.push(`no option "${f.option}"`); continue; }
            el.value = opt.value;
            el.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            setValue(el, f.text ?? '');
            if (refusedValue(el, f.text)) { failed.push(`"${labelFor(el)}" did not accept "${f.text}". ${FORMAT[el.type] || ''}`); continue; }
          }
          done.push(labelFor(el));
          await new Promise(r => setTimeout(r, 180)); // visible, one field at a time
        }
        return { ok: done.length > 0, did: `filled ${done.join(', ')}${failed.length ? `; problems: ${failed.join(', ')}` : ''}`, error: failed.join(', ') };
      }
      case 'select': {
        if (el?.tagName !== 'SELECT') return { ok: false, error: 'not a dropdown' };
        const opt = [...el.options].find(o => clean(o.text).toLowerCase() === String(a.text).toLowerCase()) ||
          [...el.options].find(o => clean(o.text).toLowerCase().includes(String(a.text).toLowerCase()));
        if (!opt) return { ok: false, error: `no option "${a.text}"` };
        const g = nova();
        if (!(g && await withNova(() => g.show(el)))) flash(el);
        el.value = opt.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, did: `selected "${clean(opt.text)}"` };
      }
      case 'scroll': {
        const dy = a.dir === 'up' ? -0.8 * innerHeight : 0.8 * innerHeight;
        if (a.dir === 'top') scrollTo({ top: 0 });
        else if (a.dir === 'bottom') scrollTo({ top: document.documentElement.scrollHeight });
        else scrollBy({ top: dy });
        return { ok: true, did: `scrolled ${a.dir}` };
      }
      case 'read':
        return { ok: true, did: 'read the page', text: pageText(9000) };
      case 'point': {   // show the user where something is: she goes there (hangs off the words / stands on the field)
        const target = el || findText(a.text);
        if (!target) return { ok: false, error: `"${a.text}" is not on this page word for word: copy the exact words from the page text, or point at an element number` };
        const g = nova();
        if (g && await withNova(() => g.show(target))) { /* she is there */ }
        else if (target instanceof Range) {   // no Nova here (the extension, avatar off): scroll there and select the words
          target.startContainer.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          getSelection().removeAllRanges(); getSelection().addRange(target);
        } else { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); flash(target); }
        return { ok: true, did: `showed the user ${el ? `"${labelFor(el)}"` : `"${clean(target.toString()).slice(0, 80)}"`} on the page` };
      }
      case 'media': {
        // the page's main player: the biggest video, else any audio
        const m = [...document.querySelectorAll('video')].sort((x, y) => y.clientWidth * y.clientHeight - x.clientWidth * x.clientHeight)[0] || document.querySelector('audio');
        if (!m) return { ok: false, error: 'no video or audio on this page' };
        // a page's media counts only if it is real playback: playing, already played, or long (not a 2-second pronunciation clip)
        if (a.op === 'info') return { ok: !m.paused || m.currentTime > 0 || m.duration > 30, paused: m.paused, t: m.currentTime };
        const v = a.value;
        if (a.op === 'play') await m.play().catch(() => {});
        else if (a.op === 'pause') m.pause();
        else if (a.op === 'mute') m.muted = true;
        else if (a.op === 'unmute') m.muted = false;
        else if (a.op === 'volume') { m.muted = false; m.volume = Math.min(1, Math.max(0, v === 'up' ? m.volume + 0.2 : v === 'down' ? m.volume - 0.2 : (+v || 50) / 100)); }
        else if (a.op === 'seek') m.currentTime = /^[+-]/.test(String(v)) ? m.currentTime + +v : +v || 0;
        else if (a.op === 'fullscreen') await (m.closest('[class*=player]') || m).requestFullscreen().catch(() => {});
        else if (a.op === 'exit_fullscreen') await document.exitFullscreen?.().catch(() => {});
        return { ok: true, did: `${a.op}${v != null ? ' ' + v : ''}: ${m.paused ? 'paused' : 'playing'}, volume ${Math.round(m.volume * 100)}%${m.muted ? ' (muted)' : ''}` };
      }
      case 'key': {
        if (focusInfo().secret) return { ok: false, error: 'refused: passwords and card details must be typed by the user' };
        const target = document.activeElement || document.body;
        const [mods, key] = (() => { const parts = String(a.keys).split('+'); return [parts.slice(0, -1).map(x => x.toLowerCase()), parts.at(-1)]; })();
        for (let n = 0; n < Math.min(20, a.times || 1); n++)
          for (const type of ['keydown', 'keyup'])
            target.dispatchEvent(new KeyboardEvent(type, { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, bubbles: true, ctrlKey: mods.includes('control') || mods.includes('ctrl'), shiftKey: mods.includes('shift'), altKey: mods.includes('alt') }));
        return { ok: true, did: `pressed ${a.keys}${a.times > 1 ? ' x' + a.times : ''}` };
      }
      default:
        return { ok: false, error: `unknown action ${a.type}` };
    }
  }


  // ---------- page remodel: Nova restyles the page for this user (presets) and hides what they don't need ----------
  // Only CSS is added, never nodes removed, so single-page apps that re-render keep the look; "original" takes it all away.
  const PRESETS = {
    bigger: 'html{zoom:1.3!important}',
    huge: 'html{zoom:1.7!important}',
    contrast: '*:not(img):not(video):not(svg):not(path){background-color:#000!important;color:#fff!important;border-color:#777!important;box-shadow:none!important;text-shadow:none!important;background-image:none!important} a,a *{color:#ffd60a!important} input,select,textarea{border:2px solid #fff!important} img,video{filter:contrast(1.1)}',
    dark: 'html{filter:invert(.92) hue-rotate(180deg)!important;background:#fff!important} img,video,picture,svg,iframe,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}',
    dyslexia: 'body,body *{font-family:"Comic Sans MS","Verdana",sans-serif!important;letter-spacing:.06em!important;word-spacing:.18em!important;line-height:1.8!important} p,li{max-width:70ch!important}',
    calm: '*,*::before,*::after{animation:none!important;transition:none!important} img,video,picture,iframe,[role=img],figure,[class*=ad-],[id*=ad-],[class*=banner],[class*=carousel]{display:none!important}',
    focus: ':focus,:focus-visible{outline:4px solid #ffd60a!important;outline-offset:3px!important;box-shadow:0 0 0 7px #000!important}',
    spacious: 'p,li{margin-bottom:1em!important;line-height:1.9!important} a,button{padding:.35em .5em!important}',
  };
  let view = { presets: [], hide: [], keep: '' };
  function applyView(v) {
    view = { presets: (v?.presets || []).filter(k => PRESETS[k]), hide: v?.hide || [], keep: v?.keep || '' };
    let style = document.getElementById('nova-view');
    if (!view.presets.length && !view.hide.length) return style?.remove(), view;
    if (!style) (style = Object.assign(document.createElement('style'), { id: 'nova-view' })), document.documentElement.appendChild(style);
    style.textContent = view.presets.map(k => PRESETS[k]).join('\n') + '\n' + view.hide.map(sel => `${sel}{display:none!important}`).join('\n');
    return view;
  }
  // a short, stable-enough selector: id if it has one, else tag + classes + position under the nearest id/body
  function selectorFor(el) {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 6; e = e.parentElement) {
      if (e.id && /^[a-zA-Z][\w-]*$/.test(e.id)) { parts.unshift('#' + e.id); break; }
      let p = e.tagName.toLowerCase();
      const cls = [...e.classList].filter(c => /^[a-zA-Z][\w-]*$/.test(c) && !/\d{3,}/.test(c)).slice(0, 2);
      if (cls.length) p += '.' + cls.join('.');
      const sib = e.parentElement ? [...e.parentElement.children].filter(x => x.tagName === e.tagName) : [];
      if (sib.length > 1) p += `:nth-of-type(${sib.indexOf(e) + 1})`;
      parts.unshift(p);
    }
    return parts.join(' > ');
  }
  // the page as blocks the model can keep or hide by number: big wrappers are split into their parts
  // (so a results grid becomes its cards, and "hide the sponsored ones" works), small leaves stay whole
  let blockSeq = 0;
  function sections() {
    const vp = innerWidth * innerHeight;
    const area = el => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    const shown = el => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
    const big = el => !el.closest('#accessnull-root,#nova-view') && shown(el) && area(el) >= vp * 0.012;
    const leaves = [];
    // `top` is the outermost box of a chain of single-child wrappers: hiding that one lets the grid close up
    (function walk(el, depth, top) {
      const kids = [...el.children].filter(big);
      const a = area(el);
      if (depth < 9 && kids.length === 1 && area(kids[0]) > a * 0.8) return walk(kids[0], depth + 1, top); // a plain wrapper
      if (depth < 9 && kids.length >= 2 && (el === document.body || a > vp * 0.35)) return kids.forEach(k => walk(k, depth + 1, k));
      if (el !== document.body) leaves.push(top);
    })(document.body, 0, document.body);
    // in reading order (top to bottom, then left to right): sites often put the sidebar after the results in the code
    const pos = new Map(leaves.map(el => { const r = el.getBoundingClientRect(); return [el, [Math.round((r.top + scrollY) / 40), r.left]]; }));
    leaves.sort((a, b) => pos.get(a)[0] - pos.get(b)[0] || pos.get(a)[1] - pos.get(b)[1]);
    return leaves.slice(0, 110).map((el, k) => {
      const r = el.getBoundingClientRect();
      el.dataset.novaBlock ||= ++blockSeq; // a handle unique on this page (class selectors repeat across card grids), kept across re-maps so earlier hides stay put
      const fields = [...el.querySelectorAll('input:not([type=hidden]),select,textarea,[role=searchbox]')].slice(0, 3).map(f => labelFor(f) || f.type).filter(Boolean);
      const text = clean(el.innerText);
      return {
        n: k + 1, sel: `[data-nova-block="${el.dataset.novaBlock}"]`, tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || '',
        heading: clean(el.querySelector('h1,h2,h3,[role=heading]')?.innerText).slice(0, 50), text: text.slice(0, 70),
        where: `${Math.round(r.left)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        links: el.querySelectorAll('a').length, images: el.querySelectorAll('img,video').length,
        ...(fields.length && { fields }), ...(/\b(sponsored|advertisement|\bad\b)/i.test(text.slice(0, 300)) && { sponsored: true }),
      };
    });
  }

  // this user's saved look for this site comes back on every visit
  globalThis.chrome?.storage?.local?.get('views').then(({ views }) => {
    const v = views?.[location.hostname];
    if (!v) return;
    applyView({ presets: v.presets, hide: [] });
    // what to keep is re-worked for each page (the cards on a new search are new): ask the brain once the page has settled
    if (v.keep) setTimeout(() => chrome.runtime.sendMessage({ type: 'reapplyView', keep: v.keep }), 1200);
  }).catch(() => {});

  // ---------- the glass pill: the only UI a user ever sees ----------
  // Shadow DOM so the site's CSS can't touch it; bottom-centre so it never covers the page's own controls for long.
  const PILL_CSS = `
    :host { all: initial; }
    .wrap { position: fixed; left: 50%; bottom: 28px; transform: translate(-50%, 140%); z-index: 2147483647;
      transition: transform .55s cubic-bezier(.16,1,.3,1), opacity .3s; opacity: 0; pointer-events: none; }
    .wrap.on { transform: translate(-50%, 0); opacity: 1; pointer-events: auto; }
    .pill { display: flex; align-items: center; gap: 12px; min-width: 220px; max-width: min(640px, calc(100vw - 32px));
      padding: 10px 18px 10px 10px; border-radius: 30px;
      background: rgba(255,255,255,.62); backdrop-filter: blur(28px) saturate(180%); -webkit-backdrop-filter: blur(28px) saturate(180%);
      border: 1px solid rgba(255,255,255,.7); box-shadow: 0 12px 40px rgba(0,0,0,.18), 0 1px 0 rgba(255,255,255,.8) inset;
      font: 500 16px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", system-ui, sans-serif;
      color: #111; letter-spacing: -.01em; transition: border-radius .4s; }
    .orb { flex: none; width: 34px; height: 34px; border-radius: 50%; position: relative; overflow: hidden;
      background: conic-gradient(from 0deg, #ffd60a, #ff9f0a, #ff375f, #bf5af2, #0a84ff, #ffd60a);
      box-shadow: 0 0 0 1px rgba(0,0,0,.06); }
    .orb::after { content: ""; position: absolute; inset: 7px; border-radius: 50%; background: rgba(255,255,255,.85); transition: inset .4s; }
    .listening .orb::after { inset: 11px; }
    .working .orb { animation: spin 1.4s linear infinite; }
    .working .orb::after { inset: 9px; }
    .listening .orb, .reading .orb { animation: breathe 1.8s ease-in-out infinite; }
    .reading .orb::after { inset: 9px; }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes breathe { 50% { transform: scale(.88); } }
    @media (prefers-reduced-motion: reduce) { .orb { animation: none !important; } }
    .text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .text.long { white-space: normal; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
    .heard .text { font-style: italic; color: #333; }
    .btns { display: none; gap: 8px; flex: none; }
    .confirm .btns { display: flex; }
    button { all: unset; cursor: pointer; padding: 8px 16px; border-radius: 20px; font: 600 15px/1 inherit; font-family: inherit; }
    .yes { background: #111; color: #fff; }
    .no { background: rgba(0,0,0,.07); color: #111; }
    button:focus-visible { outline: 3px solid #0a84ff; outline-offset: 2px; }
    .x { padding: 6px 8px; color: #666; font-size: 18px; }
    .confirm .x { display: none; }
    @media (prefers-color-scheme: dark) {
      .pill { background: rgba(30,30,32,.62); border-color: rgba(255,255,255,.12); color: #f5f5f7; box-shadow: 0 12px 40px rgba(0,0,0,.45); }
      .orb::after { background: rgba(30,30,32,.9); }
      .heard .text { color: #ccc; } .yes { background: #f5f5f7; color: #111; } .no { background: rgba(255,255,255,.12); color: #f5f5f7; } .x { color: #aaa; }
    }`;
  let host = null, pillEl = null, askedAt = 0, askedText = '';
  function pill() {
    if (host?.isConnected) return pillEl;
    host = document.createElement('accessnull-pill');
    host.id = 'accessnull-root';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${PILL_CSS}</style>
      <div class="wrap" role="status" aria-live="polite">
        <div class="pill"><div class="orb" aria-hidden="true"></div><div class="text"></div>
          <div class="btns"><button class="yes">Yes</button><button class="no">No</button></div>
          <button class="x" aria-label="Close Nova">×</button></div></div>`;
    pillEl = root.querySelector('.wrap');
    const meant = e => e.isTrusted && Date.now() - askedAt > 800;
    root.querySelector('.yes').onclick = e => meant(e) && chrome.runtime.sendMessage({ type: 'confirm', ok: true });
    root.querySelector('.no').onclick = e => e.isTrusted && chrome.runtime.sendMessage({ type: 'confirm', ok: false });
    root.querySelector('.x').onclick = () => chrome.runtime.sendMessage({ type: 'close' });
    document.documentElement.appendChild(host);
    return pillEl;
  }
  const IDLE_TEXT = 'Listening…';
  let hideTimer = 0;
  function render(ui, visible = true) {
    if (globalThis.__NOVA__) return; // the Nova browser shows this in its own strip
    const w = pill();
    clearTimeout(hideTimer);
    if (!visible) return w.classList.remove('on');
    const state = ui?.state || 'idle';
    w.className = `wrap on ${state === 'idle' ? 'listening' : state === 'ask' ? 'listening' : state}`;
    const text = w.querySelector('.text');
    text.textContent = state === 'heard' ? `“${ui.text}”` : ui?.text || IDLE_TEXT;
    text.classList.toggle('long', text.textContent.length > 70);
    // the question takes the focus, not its Yes: an Enter already on its way from the page must not answer it
    if (state === 'confirm' && (!askedAt || text.textContent !== askedText)) { askedAt = Date.now(); askedText = text.textContent; w.tabIndex = -1; w.focus(); }
    if (state !== 'confirm') askedAt = 0;
    // a finished answer stays long enough to read, then the pill relaxes back to listening
    if (state === 'done') hideTimer = setTimeout(() => render({ state: 'idle' }, listening), 9000);
  }

  // ---------- voice in ----------
  // ponytail: recognition runs in the page, so Chrome asks for the mic once per site; ElevenLabs Scribe in an offscreen doc removes that.
  let listening = false, rec = null;
  function listen(on) {
    if (globalThis.__NOVA__) return; // the Nova browser listens itself (streaming speech, no per-site prompt)
    listening = on;
    if (!on) return rec?.stop(), (rec = null);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || rec) return;
    rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    chrome.storage.local.get('lang').then(({ lang }) => (rec.lang = lang || 'en-IN'));
    rec.onresult = e => {
      const r = e.results[e.results.length - 1];
      const text = r[0].transcript.trim();
      if (r.isFinal) chrome.runtime.sendMessage({ type: 'heard', text });
    };
    rec.onend = () => listening && rec && setTimeout(() => { try { rec.start(); } catch {} }, 150);
    try { rec.start(); } catch {}
  }

  // "speak Hindi": the brain stores the new language; restart the recogniser in it (onend starts it again)
  globalThis.chrome?.storage?.onChanged?.addListener(c => {
    if (c.lang && rec) { rec.lang = c.lang.newValue || 'en-IN'; try { rec.stop(); } catch {} }
  });

  addEventListener('keydown', e => e.key === 'Escape' && listening && chrome.runtime.sendMessage({ type: 'stop' }));

  // on every page load: rejoin a running task / keep listening across navigations
  globalThis.chrome?.runtime?.sendMessage?.({ type: 'hello' }).then(r => {
    if (!r?.listening) return;
    listen(true);
    render(r.ui);
  }).catch(() => {});

  globalThis.chrome?.runtime?.onMessage?.addListener((msg, _s, reply) => {
    (async () => {
      try {
        if (msg.type === 'ui') reply(render(msg.ui));
        else if (msg.type === 'listen') reply((listen(msg.on), render(msg.ui, msg.on)));
        // the extension itself (never the page) can inject a heard phrase: used by the demo recorder
        else if (msg.type === 'heard') reply(chrome.runtime.sendMessage({ type: 'heard', text: msg.text }));
        else if (msg.type === 'focus') reply(focusInfo());
        else if (msg.type === 'readable') reply(readable());
        else if (msg.type === 'highlight') reply(highlight(msg.i));
        else if (msg.type === 'snapshot') reply(snapshot(msg));
        else if (msg.type === 'act') reply(await act(msg.action));
        else if (msg.type === 'clearMarks') reply(clearMarks());
        else if (msg.type === 'sections') reply(sections());
        else if (msg.type === 'applyView') reply(msg.view ? applyView(msg.view) : view);
        else if (msg.type === 'label') reply({ label: refs[msg.i] ? labelFor(refs[msg.i]) : null, secret: refs[msg.i] ? isSecret(refs[msg.i]) : false });
      } catch (e) {
        reply({ ok: false, error: String(e.message || e) });
      }
    })();
    return true;
  });

  window.__accessnull = { snapshot, act, labelFor, setValue, isSecret, sections, applyView }; // for test.html
})();
