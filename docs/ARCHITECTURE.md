# AccessNull architecture

## Components

| Piece | File | Job |
|---|---|---|
| Brain (service worker) | `extension/background.js` | Routes what the user said (stop / yes-no / answers / instant commands / new task), runs the agent loop, drives the pill, keeps itself alive during a task. Survives page navigations, which is why the loop lives here. |
| Agent | `extension/agent.js` | The loop, planner + vision calls (any OpenAI-compatible API), the safety gate, secret-field handover, echo guard, offline matcher, tab plumbing. |
| Page (content script) | `extension/content.js` | The glass pill (shadow DOM), speech recognition, snapshot, numbered marks, actions (click, type, fill, select, scroll, read). Rebuilt on every page load; asks the brain for the current state with `hello` and carries on. |
| Voice out | `extension/offscreen.{html,js}`, `extension/voice.js` | Offscreen document, because a service worker can't play audio and page audio would cut on navigation. ElevenLabs Flash v2.5, browser voice fallback, queued. |
| Settings | `extension/options.{html,css,js}` | Keys, voice, language, models. Defaults come from `keys.local.json` (git-ignored). |

## The loop (`agent.run`)

```
for step in 1..20:
  snap   = content.snapshot()            # url, title, scroll, ~3.5k chars of text, numbered elements (marks drawn)
  d      = planner(goal, last 10 steps, snap)   # JSON: {thought, say, action, risky}
  narrate(d.say)
  done?  → speak answer, stop
  ask?   → speak question, wait for the user's reply (voice or typed), continue
  gate:  needsConfirm(action, element)  → speak, wait for yes/no
  act:   click | type | fill | select | scroll | navigate | back | read (full text) | look (vision) | readaloud (hand over to read-aloud)
  settle: wait for tab load if the action can navigate
```

### Snapshot format sent to the model
One line per element, in-view first, capped at 140:
```
2 button "Search"
7 input:email "Email" ="a@b.c"
12 select "Size" [S|M|L] (offscreen)
```
About three times cheaper in tokens than JSON objects, which matters on Groq's free-tier tokens-per-minute limit.

## Background tasks

`agent.wantsBackground(goal, {audible, url})` decides where a new request runs (unit-tested in `test.mjs`):
- "switch to it" / "show me" → foreground.
- "in the background", "without leaving this page", "while I watch" → background.
- About the page in front ("this video", "pause", "summarise this page") or playing something new ("play…", "…chalao") → foreground.
- Otherwise background if the user's tab is playing sound or is a media page (YouTube watch, Netflix, Spotify…).
A request that arrives while a foreground task runs also goes to the background unless it mentions this/here/it/page, in which case it queues as before.

`background.startBackground` is a separate runner; the foreground path (`running`, `current`, `queue`) is unchanged. Each job opens its own tab with `chrome.tabs.create({active:false})` and calls `run()` with an `io` whose `tabId()` pins the loop to that tab (`run` uses `chrome.tabs.get(pinned)` instead of `activeTab()` every step). In a pinned tab, the loop:
- blocks tab switch/close and full screen;
- turns `readaloud` into "say switch to it";
- answers `look` with the page text (a hidden view isn't painted, so `capturePage` comes back empty).

Settings for the job have `narrate: off` and `background: true` (the planner is told the user can't see this tab). The pill shows each `say` as the step; only the final answer is spoken, prefixed "From the background:". Its caption then replaces "doing that in the background".

The safety gate is the same code. There is one yes/no slot (`pending`). Every asker, in the foreground or the background, waits in `freeSlot`/`quietTurn` until it's free, then takes it before speaking, with no `await` in between. A background question names its task ("About “…”: … Should I continue?"). A job stopped while it waits never asks and returns "no". `run()` re-checks `aborted()` after a yes. Tested live with a foreground and a background task reaching "Place your order" together (`nova-race-test.cjs`).

"Stop" is matched on the sentence with its polite front removed (`agent.isStop`: "can you stop", "okay, now can you stop talking?", "be quiet", "enough"), with or without her name, and always silences her. It ends the foreground task only. Background errands and repeats end only on "stop everything", "stop the background task" or "stop checking". A plain "stop" while only errands run tells the user so. "Stop the video/music" pauses the media and doesn't cancel anything. While a foreground task runs, browser commands ("switch to it", timers, mute, find) go to `quick(t, true)` before steering. Then, like talking over a person (`background.takeOver`): anything said without her name within 8 s of a request starting (`CUT_MS`) is the rest of that sentence, cut by a pause, so the task restarts with both halves joined. Corrections ("actually…", "and…", short remarks) steer the running task, and the planner can't finish with unread ones. Any other request stops the running task at its next step (waits included) and starts at once; it never queues behind it. It goes to the background by the same rule as when she is idle (`wantsBackground`: asked for, or a lookup while a video plays). Her final answer is spoken without holding the floor. "Open X" on its own is never a background errand; over a playing video it opens in a new tab beside it (`agent.besideMedia`). At most 2 jobs run; more queue. Only request-shaped sentences (`agent.looksLikeRequest`) become errands. Remarks ("my library is not empty") run in front, with the last task and its answer attached as context. Follow-ups ("I've logged in, play…") and anything with "play" also stay in front. Music sites count as "watching" only while they make sound. A background question nobody answers gives up after a minute. A remark mid-task is shown, not answered with "Got it". Repeats (`every N minutes, …`) re-run a job, feed it its last answer and stay silent on "nothing new"; their tabs close after each round.

Electron side (`browser/main.js`):
- `newTab(url, {activate:false})`.
- `backgroundThrottling: false` on pages, so hidden tabs type and wait at full speed.
- `chrome.nova.keys` only focuses the active tab.
- `busy` draws Nova's ring on the errand's tab.
- `duck()` drops any playing `video`/`audio` to 25% while she speaks.
- A native notification goes out when an errand finishes.

## Browser features (Electron only, instant commands in `browserQuick`)
- **Find on page**: `chrome.nova.find` counts matches, highlights them with `findInPage`, and reads the sentence from real text blocks (p, li, td…, skipping nav).
- **Reopen closed tab**: a stack of the last 20 closed tabs, also on Ctrl+Shift+T.
- **Links and new tabs**: `openWindow` in main.js. Ctrl+click and middle click open a tab behind, with Shift in front, beside the opener and private if it is; everything else stays in the tab.
- **Shortcuts**: `keys.js` is the list, `runKey` in main.js does them. LATE ones go to the page first (`page-key` from page-preload.cjs). `focusPage` keeps the keyboard on the page in front.
- **Right-click**: `menus.js` builds the lists, main.js pops them up.
- **Loading screen**: `cover`/`uncover` in main.js show the `veil` view (`loading.html`) over a tab with no web page yet, until `painted`.
- **Private tabs**: in-memory `nova-private` partition, no history, also on Ctrl+Shift+N.
- **Tab sound**: `info()` carries `audible`/`muted`; a speaker button on the tab mutes it. Voice: "which tab is playing", "mute the other tabs".
- **Site notifications**: the page preload wraps the page's `Notification` and `showNotification` in the main world and posts the text to the brain, which reads it out unless a question or reading is in progress. "Stop reading notifications" turns this off (`notes` setting).
- **History**: `{url, title, t}` per visit outside private tabs, last 2000, in `chrome.storage.local.history`. The planner's `history` action searches it.
- **Session restore**: `openTabs` is saved 1.5 s after any tab change. Start-up reopens them unless an address was passed, it's a test run, or `--demo-reset`.
- **Sleeping tabs**: tabs unseen for 30 min that aren't playing, busy, mail/chat sites or tabs that have sent a notification load `about:blank` and keep their address, title and icon. They wake on select. They lose back/forward history.
- **Timers and reminders**: "set a timer for 5 minutes", "remind me in 10 minutes to call mum". These are in memory, so they don't survive a restart.

## Calibrated hearing (Novella only)
- **What:** with a calibration saved and `hearing` = `on`, `hearing.js` replaces the loudness detector and Voice ID. Silero finds speech; the voiceprint is checked again about every 0.3 s while someone talks, so only the user's stretches go on. The name gate and Scribe are unchanged and come after it.
- **How frames get there:** the shell sends every mic frame as `frame`, as well as `pcm` / `utterance-end` from its own detector. Main uses one or the other: `vid.live.on` decides, per frame. Off, not calibrated, invalid, missing models or any error: the old path, at once.
- **Calibrating:** `nova://calibrate` runs a session in `voicecal.js` (recordings from the shell's mic, in memory only, nothing sent). `calibrate.js` works out the settings in a utility process. A result that misses the user too often isn't switched on by itself.
- **Stored:** `voicePrintCal` (print and settings, never broadcast to pages) and `hearing`. "Listen to everyone" turns it off; "only listen to me" turns it on; "calibrate my voice" opens the page.
- **Tests:** `browser/hearing.test.mjs`, `voice-lab/lab.test.mjs`.

## Read aloud

`content.readable()` collects headings, paragraphs and list items in the main content from the current viewport down. The brain speaks them one at a time (waiting for each line to finish), sending `highlight` so a soft yellow wash follows along and scrolls into view. It pauses every 6 blocks ("say keep reading"). "Stop" cancels via a token, and "read it to me" after scrolling restarts from the new position.

## Numbers

Numbers are hidden by default; the agent works from the snapshot list without drawing them. "Show numbers" draws them (and the agent keeps them on during a task); the vision fallback draws them only for the instant it takes its screenshot.

## Safety

The policy, its four levels and the known limits: [SAFETY.md](SAFETY.md).

- **Gate in code** (`rules.js`): every step has a level (free, ask, always, never) from the element's name, the kind of step and the address. `risky: true` from the model can raise it, never lower it.
- **Secrets**: `content.isSecret` refuses typing into password / card / CVV / OTP fields, whatever the model asks.
- **Personal data** (`pii.js`): `decide()` masks the whole request with a per-task `vault()` kept on `history.pii` (memory only), then unmasks the parsed decision. The AI sees `<EMAIL_1>`; the page gets the real value. `redact()` (one-way) scrubs `debug.log` and `transcripts/*.txt` in main.js. See SAFETY "Personal data and the AI service".
- **Stop**: saying "stop" (also "ruko", "bas"), Esc, or the Stop button aborts the loop and cuts the voice.
- **Echo guard** (`isEcho`): the mic hears AccessNull's own voice. While a confirmation is waiting, anything heard during or within 1.2 s after its speech is discarded, so an echoed question can never count as "yes". Otherwise, phrases that mostly repeat its last line are dropped. "Stop" always gets through.
- **A "no" ends the task.** The agent never re-asks the same irreversible step in another form.
- **Secret handover happens before narration**: an attempt to type into a password/card/OTP input ends the task with "please type it yourself", so the agent never even says it's typing a password.
- **No surprise tabs**: links that would open a new tab open in the same tab.
- **Done must be proven**: the snapshot reports whether media is playing, and the prompt only allows "done" when the page shows the goal achieved.

## How elements are identified

1. **Instant path, no AI**: "click/press/open X" → `matchLabel`: canonical synonyms (log in = sign in, basket = cart…), word overlap, one typo allowed for words of 5+ letters. ≥60% match wins.
2. **Planner path**: anything else, or an instant command that didn't match → the LLM chooses an element number from the snapshot list, tolerating paraphrase and recognition errors.
3. **Vision path**: when labels are missing (icon-only buttons, canvas), `look` screenshots the tab with the numbers drawn on and a vision model says which number does what.

Labels come from, in order: aria-label, aria-labelledby, `<label for>`, button value, placeholder, wrapping `<label>`, title, alt, child `<img alt>`, text, name.

## Typing on React/Vue sites

Frameworks track an input's value through the prototype setter, so `el.value = x` is silently ignored. `content.setValue` calls the native `HTMLInputElement.prototype` setter, then fires `input` and `change`. Covered by `test.html`.

## Nova on the page (`browser/guide.js`, Novella only)
When she shows something or works on a form, chibi Nova leaves the tab strip and goes onto the page herself.
- **The trip:** the page asks main to `guide` `enter`. Main tells the shell, and the strip rig (`chibi.js` mode `out`) crouches, springs up, flips forward and dives behind the toolbar (mode `away`). The shell reports the x where she went over. The page copy of her falls in from the top of the page at that x. When she is done (about 6 s with no voice state and no new spot), she jumps up off the page, the page sends `guide-left`, and the strip rig replays its climb-up intro. A tab switch, a new page or a closed tab sends her home at once.
- **The page copy:** `chibi.js` in mode `page`, inside a closed shadow root (`<nova-guide>`, fixed, `pointer-events: none`, max z-index), styled by a constructable stylesheet so a strict CSP can't block it. The SVG is built with DOMParser, so Trusted Types sites (YouTube, Google) don't throw. It is made the first time content.js sends her somewhere, and only with `avatar` on, in a visible tab (never in a background errand's hidden tab). It wears the user's `look` and follows changes live. Her voice states come from the shell's body classes (`chibi-state` → main → `guide` state).
- **Pinning:** each act pins one point of her (feet, a hand) to a live spot: the end of a Range, or the top of an element. Every frame the box is moved so that point lands on the spot, so she rides scrolling and layout changes. Moves between spots are arcs (crouch, jump, squash and stretch, dust on landing, stars on a grab). Falls are eased like gravity.
- **Acts** (poses are data in `POSES`):

  | Act | What she does |
  |---|---|
  | `hang` | Holds the end of the words by one hand, tipped under it and swinging, waving with the other. The words get a highlighter swipe. |
  | `perch` | Stands on a field near its right end (labels stay readable) and jabs a finger into it. Under `asking`: finger on cheek with a question mark. Under `listening`: hand to ear. |
  | `write` | A giant pencil in both hands, pecking. Its tip follows the text as it appears, and her tongue pokes out. |
  | `stomp` | Knee up, then a stamp on a checkbox or button. |
  | `cheer` | When a field is done. |

- **Brain side:** the planner action `point` (`text` = exact words, or `i`). content.js `findText` ignores spaces, line breaks and `sup.reference` citation marks, and prefers matches inside `main`/`article`; it falls back to the first words, then to the most telling word. `type`/`fill` animate through `guide.write` (at most about 1.5 s per field; secrets are refused before she moves). A checkbox in `fill` gets a stomp. `click` stomps only when she is already out (other tasks are not slowed down). Without the guide (the Chrome extension, or avatar off), `point` scrolls to the words and selects them.
- **Screenshots:** `captureVisibleTab` hides her for the vision model.
- **Only the tab in front** gets her (main sends `guide {front}` on tab switch and dom-ready; errand tabs report "visible" too). A guide that throws becomes a dead one and every action falls back. The SVG is built with createElementNS only (Trusted Types, YouTube).
- **Tests:** `video/tools/recorder/nova-onpage-test.cjs` (26 checks, plus `nova-onpage-real.cjs` on Wikipedia, YouTube and Google; including the real planner on "where does it say the founding year" and a field-by-field form). Tune poses without Electron in `docs/redesign/chibi/page-stage.html` (chibi-stage server). Capture frames with `nova-onpage-frames.cjs`, and a whole-window clip with `nova-onpage-clip.cjs`.

## Known limits

- iframes and shadow DOM aren't walked yet.
- Pages that block extensions (chrome://, the Web Store) can't be scripted; the agent jumps to duckduckgo.com.
- Speech recognition runs in the page, so the browser asks for the mic once per site. ElevenLabs Scribe in the offscreen document removes that (roadmap).
- Web Speech recognition sends audio to the browser vendor's cloud. Moving to ElevenLabs Scribe is on the roadmap.

## Browsing like a normal browser (1 Dec 2026)
- `browser/omnibox.js` decides address or search; the address bar never reaches Nova. Her typed requests come from her panel's box and the start page.
- `openWindow` in `main.js`: a person's new-window link is a tab; pop-ups adopt the engine's own page (`createWindow`) so `window.opener` works. Nova's clicks (`t.acted`) and errand tabs (`t.busy`) stay in their tab.
- `closeTab` is async: false means the user chose to stay. `askShell` queues the sheets (login, prompt, screen picker); their answers go only to whoever asked.
- `step` and `reload` skip error pages. `throttle` decides which hidden pages run at full speed.

## Accounts (`browser/account.js`, Novella only, 2 Dec 2026)
The same Supabase account as the product site (`product-page/backend`), signed in inside Novella. Optional: signed out, nothing changes.
- **Sign in** on `nova://account` (sealed: the AI never sees it), the optional "Account" step of the walkthrough, or "Nova, open my account" / "sign in to Novella" (`isNovellaAccount`, a quick command). Email and password go to Supabase directly. Google opens the computer's own browser (Google turns away embedded ones) and returns to a one-off server on `http://127.0.0.1:<port>/callback` (PKCE); that address must be in the Supabase dashboard's redirect URLs as `http://127.0.0.1:*/**`.
- **Where things live:** the session is in `account.bin`, sealed with safeStorage, never in the settings store (websites can read that). The status (email, name, plan) goes only to the shell (toolbar button `#acct`) and Novella's own pages, as `storage-changed` in area `account`; ops come through `internal` op `account`, allowed from `nova://account`, `settings` and `welcome` only. Project address and publishable key: `browser/account.config.json` (public by design), overridden by `keys.local.json` `supabaseUrl`/`supabaseKey` or `NOVELLA_SUPABASE_URL`/`KEY`.
- **What syncs:** the `SYNCED` allow-list of Nova and look settings, as one blob in `user_settings`; `userName` and `lang` in `profiles` (the site edits them too); bookmarks in `bookmarks`, with `deleted_at` tombstones so a delete reaches other computers. Each can be turned off (`syncSettings`, `syncBookmarks`).
- **Never synced:** voice print, saved logins, `me.bin`, history, transcript, phone, guardian, wallpaper image.
- **Conflicts:** no clocks are compared. A change made here since the last push marks it dirty and goes up (the latest sync wins); otherwise a cloud row whose `updated_at` moved comes down. First sign-in on a computer: the account's values win, its empty fields are filled from this computer, and an empty cloud gets this computer's settings. Bookmarks: `reconcile()` merges by URL against the last agreed snapshot.
- **Accessibility needs** (`profiles.accessibility`): only pick defaults on a fresh computer (`needsDefaults`), never sent to the AI.
- Sync runs on sign-in, at start-up, 2 s after a synced change, and every 10 minutes. Tests: `browser/account.test.mjs` (fake Supabase), and live against a local stack (see `docs/praneet/praneet.md`).

## Marketplace skills
| Piece | File |
|---|---|
| Skills: folders with a `SKILL.md`, shelves, taken-away list | `browser/skills.js`, `browser/skills/`, `nova://skills` |
| Writing a skill by hand (sealed; saves through `skillOp` in `main.js`) | `nova://skill` |
| The user's spending, health, cards; insights | `browser/book.js` (`me.bin`), `nova://me`, `nova://learn` |
| Plain phrases without the AI | `extension/mine.js` (called first in `heard`) |
| Files picked by the user | `browser/imports.js` |
| Tours and quizzes | `extension/lessons.js` |
| The demo of Novella (a script, no AI) | `extension/showcase.js`, `nova://demo` |
| MCP client and its shelf | `browser/mcp.js`, `browser/apps.json` (`apps.bin`), `nova://apps` |
| Chips on the tab strip | `#mine` in `shell.html`, `fitMine` in `shell.js`. Values come from `book.chips()` over the `strip` channel |

**The user's own skills** are in `<profile>/skills`. By voice: `SKILL_SAID` in `agent.js` spots "learn how to…", "make a skill…", "forget the coffee skill", and the task starts with `make-a-skill` (and the skill named) already loaded and a line saying to write it down. Left to choose, Haiku carried the steps out instead. `aboutSkill` in `background.js` keeps the memory commands off those phrases. Deleting a skill deletes its automations (`usesSkill`). Automations can run on `weekdays 09:00` and `weekends 10:00` (`nextAt`).

The planner's actions are `tour`, `quiz`, `demo`, `book` and `app`. What `book` answers is spoken by the code (`io.own`) and never goes back to the planner, except `summary` and `passport` after a yes.
