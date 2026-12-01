# Claude's working notes (Round 2): read after HANDOFF.md when the chat was cleared

## Where things are
- **Code:** `C:\Users\Cleo\Desktop\SHITIBUILT\Accessnullfr\AccessNULL`. Work is on branch **`round2`**.
  - `main` was fast-forwarded locally to `background-tasks` on 29 Nov. **Not pushed**; pushing is Armaan's call.
- **The browser** is `browser/` (Electron 45.4.1). The brain is in `extension/`: `background.js`, `agent.js` and `content.js`, shared with the extension.
- **Tests:** `video/tools/recorder/nova-*-test.cjs`, run with `node <file>` from that folder. They use the `AccessNull-test` profile, which persists between runs, so reset anything a test depends on (for example `sitePerms`).
- **Plan:** `C:\Users\Cleo\.claude\plans\round-1-was-a-cozy-koala.md`, approved 29 Nov. Phases:
  - 1: privacy holes
  - 2: on-device wake word, push-to-talk and the ledger
  - 3: browser basics
  - 4: payments (checkout, wallet, Pro)
  - 5: demo
  - 6: the public `AccessNull-core` repo
- **Armaan's list:** `docs/TODO_ARMAAN.md`. Never tick its boxes; only he does.
- **Capability dictionary:** `docs/CAPABILITIES.md`. Add a task only when Armaan saw it work or a real-browser test passed.

## Why Round 2 looks like this
- **Judges' questions:**
  - "Is memory or user data sent to a third party?"
  - "How can a user know the always-on mic has no backdoor?"
- **Armaan's answers:**
  - An on-device wake word (the main fix)
  - Push-to-talk as a mode
  - A public offline MVP repo showing the data handling
- **Rule for that repo:** the browser must import the same privacy-core files, or the repo proves nothing.
- **Payments:** all three (Nova on any checkout, her own wallet, a Pro subscription), in test mode.

## Done
- **29 Nov, Phase 1** (commit `450dc19` on `round2`):
  - Secret fields are redacted at snapshot time (`content.js` `describe`/`isSecret`).
  - The planner can't set `confirm` (`agent.js`, set action).
  - Ignored speech is never traced with text; "heard" is traced only when addressed (`background.js` `heard`).
  - Private tabs and `keepDays=0` write no lasting transcript (`globalThis.__novaNoLog` from main).
  - Site permissions go through `askUser` (exported from `background.js`), saved in `sitePerms`, shown in the dashboard.
  - The lock icon is red and open on http.
  - `nova-storage.bin` is encrypted with safeStorage and migrated from the old json.
  - Plain-text transcripts only with `debugLogs=on` or in test runs.
  - Dashboard Privacy section (keep days, debug logs, Forget everything).
  - Tests: features 12/12, bg 11/11, wake 3/3.
- **29 Nov, later:**
  - `ef3f578`: the storage move never drops settings.
  - `834cdc4`: Nova's own pages (`file://`) always get the mic. The permission prompt had silently cut her off.
  - New test: `nova-mic-test.cjs <wav>` (make a wav with ffmpeg sine) checks that audio reaches main.
  - Armaan's app was restarted and working after that. Rename her with "Nova, call yourself X".
- **29 Nov, `bfe4d68`:**
  - Website `product-page/frontend/` (static) is live on https://access-null.vercel.app, deployed through the Vercel connector (CLI not signed in). Vercel project `access-null` is still git-linked to `main` at the repo root (the old Vite app), so a push to main would redeploy the old app: set the project Root Directory to `product-page/frontend` (moved from `site/` on 1 Dec) when it reaches main.
  - **Since 1 Dec 2026:** that project is deleted. The site is the Vercel project `novella`, https://novella-red.vercel.app, deployed from `main`.
  - Contact page still needs a support email and postal address before Razorpay live review.
  - Razorpay + Stripe **test** keys copied from `SHITIBUILT/SubManagementSystem/.env.local` into `extension/keys.local.json` (`razorpayKeyId`, `razorpayKeySecret`, `stripePublishableKey`, `stripeSecretKey`).
  - Placeholder chibi Nova (original SVG) in the voice line; body classes `listening`/`working`/`speaking`/`asking`; colours `--hair`/`--eyes`/`--outfit`. Shots: `video/tools/recorder/nova-chibi-shot.cjs`.
  - Only A M Armaan is credited anywhere.
- **29 Nov, `3a6abde`, spikes 1 (wake word) and 4 (Google sign-in):**
  - **Wake word:** `browser/wake.js`, sherpa-onnx-node 2.0.3 running in main on the 16 kHz PCM frames. The model is `browser/models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01` (git-ignored; `npm run fetch-model`). The `-mobile` export crashes onnxruntime (Reshape), so we use the regular one.
  - Her name is encoded by our own unigram Viterbi over `bpe.model` (the package can't encode it without a bpe.vocab), so renames work.
  - **Mic gate** (`gateOpen()` in main): with `wake=on`, the Speko socket is closed until a local hit, which sends a 2 s pre-roll so the brain hears "Nova, …". The gate stays open while `busy()`, running or pending, and 10 s after, which is the brain's follow-up window. If the model fails to load, it streams as before (logged).
  - **Google:** `accounts.google.com` and `accounts.youtube.com` get Electron's stock UA (header + navigator); all other sites get the plain Chrome UA. A real sign-in by Armaan is still the proof.
  - **Tests:** `nova-wake-test.cjs` (13/13, plain node, encoder + wavs), `nova-wake-gate-test.cjs` (6/6, real browser, fake mic from `wake-wavs/`), `nova-google-ua-test.cjs` (2/2), `nova-name-test.cjs` (3/3; the old name-gate test, restored after being overwritten), bg 11/11, mic pass.
  - **Failure from before today's work:** features 11/12, "site notification read out". It fails the same way at 834cdc4 (checked in a worktree). Phase 1 notes said 12/12 at 450dc19, so it broke in ef3f578..834cdc4, or the test profile holds stale `sitePerms`. After "yes" the notification is never read.
  - Site privacy page says the on-device wake word is "in progress". Update it once this ships to main, and say it honestly: after she speaks, she listens 10 s for a reply without her name. That includes greetings, timers and read-out notifications.
  - Missing model: the voice line says so (`nova-wake-missing-test.cjs`), and she falls back to streaming. Decode costs 1.9 ms on average (p95 7 ms) per 100 ms of audio on main.
  - A name with no Latin letters falls back to the keyword NOVA without saying so.
  - **Phase 2:** Electron allows one `onBeforeSendHeaders` listener per session. The `net.js` ledger must merge in the Google UA override, or it silently drops it.
  - **Next likely Google failure:** "Continue with Google" popups on other sites. `setWindowOpenHandler` loads popups in the same tab, so the opener is gone and the OAuth postMessage never arrives.
- **29 Nov, `32b1261`, redesign round 1** (research: `docs/redesign/RESEARCH.md`; Armaan chose Rive for the final chibi art and redesign-first):
  - Themes are `body[data-theme]` street/day/classic, with tokens in `shell.css`. The accent is `--accent` from local `accent`; text on it (`--on-accent`) is computed for contrast. Tabs are `body[data-tabs]` top/side.
  - With side tabs, main puts the shell full-window *under* the page view (`shellSide` from the shell's `height` message).
  - The chibi is `#chibi` (SVG rig) at `--cb-x` past the "+" button. It moves into the voice line when the strip is full.
  - Voice: SETTING_CMDS (`tabs`, `theme`, `avatar`) plus `ACCENT` regex in `background.js`; planner `set` keys too. "Dark mode" alone stays the page restyle.
  - Test: `nova-style-test.cjs` 13/13; screenshots in `video/footage/style/`.
  - **Not themed yet:** dashboard, tasks pane and start page.
  - **Next:** the in-page guide (page-preload closed-shadow layer, pointer-events none), then the extensions spike. The Google UA override must leave `webRequest` first.
- **29 Nov, layout v2** (Armaan approved the mockup; problems parked in `docs/redesign/PROBLEMS.md`):
  - The shell is tabs + toolbar (94 px). The mic button (`#orb`) is in the toolbar. The old caption row is a hidden live region for screen readers only.
  - **`ticker.html/js`:**
    - A WebContentsView over the top of the page, shown only while anyone talks; it hides 5 s after.
    - `caption()` in main feeds your words. `speak()` uses ElevenLabs `/with-timestamps`; `wordTimes()` gives per-word times, scaled by speech rate. The shell sends `voice-start` when audio starts.
    - "confirm" shows the question and Yes/No in the ticker, and main focuses it. Hover pauses the scroll.
  - **`tasks.js/css` pills:** docked on the right edge. A new task peeks 3.5 s. A running task's pill opens when its tab is in front (foreground tasks now carry `tab`); × folds it. Finished pills stay 12 s.
  - **Tests:** `nova-layout-test.cjs` 10/10, `nova-tasks-test.cjs` 4/4 (Nova sees, cancels and clears tasks, with 15-minute memory).
- **29 Nov, shared with teammate praneettigga** (Armaan's call):
  - `round2` is **pushed** to the public repo. It was renamed to `Kukyos/AccessNull`, and the remote is updated.
  - Pre-release `v0.2.0-round2` has `AccessNull-win-x64.zip` (176 MB, no keys; smoke test `video/tools/recorder/nova-build-smoke.cjs` 4/4).
  - Armaan DMs `keys.local.json` himself.
  - The setup guide is `docs/ROUND2_SETUP.md`. `npm run pack` makes the build. `extension/keys.example.json` has the field names only.
  - `main` (local, 13 commits ahead) is still **not** pushed.
- **Note:** a "yes" said while Nova is still talking counts as echo, by design. Tests must wait on `__accessnull.busy()`.

- **30 Nov, capability day** (all on `round2`, local commits, nothing pushed):
  - `8d0ff57` **Chibi Nova:** `browser/chibi.js` + `chibi.css` (one rig, also used by `docs/redesign/chibi/builder.html`, which holds a copy). Layered SVG: 4 hair, 3 outfits, 4 accessories, halo, 6 colours, 4 presets; stored as local `look`, edited in the style sheet ("Nova's look", live preview). Head and eyes follow the cursor, rigged like Live2D Angle X (all head parts share the head transform; features shift more; back hair counter-shifts; near eye narrows); glances around after 2.5 s idle. Main sends the cursor at 20 Hz while focused (`cursor` channel). Concept art from Gemini: `docs/redesign/chibi/nova-concept-v1.png`. Shots: `nova-chibi-shot.cjs` → `video/footage/chibi/`.
  - `fd4457d` **Extensions** (`browser/extensions.js`): install from a Chrome Web Store URL/id or a developer's GitHub release (.zip/.crx; CRX header stripped, unzipped with Windows `tar.exe`) into `<userData>/extensions/`, loaded every start into `persist:nova` (not private tabs). Only Store or github.com sources; `check()` runs before the consent question. The Store no longer serves classic uBlock Origin (HTTP 204); uBO Lite needs `declarativeNetRequest`, which Electron lacks, so she gets real uBO 1.77.4 from GitHub. Electron 45 runs it (MV2, `chrome.webRequest` blocking). YouTube without uBO: ads, then frozen at 0:00 (Armaan's "stuck"); with it: clean playback only some of the time (see `27c5389` below).
  - **Saved logins** (`browser/vault.js`): offered after the user submits a login they typed (`page-preload.cjs` sends `login-seen` on trusted submit/Enter/click, straight to main), saved only on "yes", encrypted with safeStorage in `vault.bin`, filled only into the exact origin after a spoken yes (`login` planner action, always confirmed), in an isolated world. Filled boxes get `data-nova-secret`, so the snapshot shows "(filled, hidden)" for the username too. The planner gets `page.saved_login: true`, never values. "Yes" is consent, not identity (voice ID is a later milestone).
  - **Media in any tab** (`background.js` `parseMedia`/`mediaTarget`/`mediaCommand`): pause/play/mute/unmute/volume/seek/restart/fullscreen in this tab, "the other tab", a named site or tab N; else whatever is playing; "what's playing". A player counts only if it is real playback (playing, played, or > 30 s): Wikipedia's pronunciation clips are not "media".
  - **Browser features** (`browser/features.js`, `chrome.nova.browser`, planner `browser` action): download folder (Downloads/Desktop/… or a path; `downloadDir` in local), zoom per site (Chrome's steps, Ctrl +/−/0), print (asks; this PC has no printer), save as PDF, picture-in-picture, bookmarks (add/list/open/remove), clear site cookies and data (asks), clear history (asks).
  - **Page reading** (`content.js` `pageText`): an open dialog first; a `<main>`/`<article>` under 30 % of the body text is ignored (redBus's seat view had a promo-only `<article>`); long pages start near the viewport. Link `href` kept to 500 chars (the planner never sees it; installs need the whole address).
  - `9957603` **Pinned tabs and tab groups:** groups live in main (`groups` Map, `arrange()`, `groupOp()`); chips in the strip collapse on click. Voice: stack my tabs, pin/unpin, put this tab in a group called X, collapse/expand/close/ungroup the X group, ungroup all, what groups do I have. Groups and pins are not saved across restarts.
  - **Echo:** a command that starts with her name is never treated as her own echo; a pending yes/no keeps the strict check.
  - **Planner rules added:** extensions (Store, else the developer's GitHub release; never click a download link of an extension), download portals (fake buttons, wrappers), say "downloaded" only when completed, saved logins.
  - **Tests (new):** `nova-extension-test` 7/7, `nova-vault-test` 7/7, `nova-media-test` 10/10, `nova-browser-test` 17/17, `nova-groups-test` 10/10. Real-site tries with `nova-try.cjs "goal" [url] [--yes]` (downloads to a temp folder): SourceForge 7-Zip ✓ (13 s, official file); Softonic 7-Zip ✓ but she did not flag Softonic's installer wrapper.
  - **`nova-run.cjs` was overwritten by mistake** and rebuilt from its first 30 lines (a past read) plus HANDOFF's description; the new goal runner is `nova-try.cjs`.
  - **Armaan's running AccessNull** was started 29 Nov 15:30: none of today's work is in it until he restarts. uBO exists only in the test profile.
  - `27c5389` **uBlock and YouTube, the honest state:** the Google UA hack's session `webRequest` listener shadowed extensions' webRequest (Electron gives its own handlers precedence); it is now a will-navigate/will-redirect/start restart with the stock UA (`nova-google-ua-test` 2/2). Startup pages wait 5 s when extensions are installed (`extensions.ready`). Even so, YouTube ad blocking after a restart is **intermittent** (2 of the last 4 restarted runs clean). Likely uBO's scriptlet injection lands too late in Electron on some loads. Next idea: inject uBO's YouTube scriptlets ourselves at document start from `page-preload.cjs`. Nova's own "skip ads" preference still works as a fallback.
  - **redBus, real runs:** run 1 stuck on autocomplete, then crashed (JSON cut off at 400 tokens); run 3 finished in 79 s, looked up RIT's address (Mathikere) and stopped before booking, but answered **Peenya** (5 km) instead of **Yeshwanthpur** (2 km, also listed). Gap: she can't compare distances between stops.
  - **Not done:** multiple windows with one Nova (plan: a worktree branch; flat global `tabs` with `t.w`; per-window record for win/shell/side/ticker/activeId; only one shell streams pcm; "listen in this window"). Voice ID. A settings list for saved logins.

- **30 Nov, chibi v2: full-body puppet that lives behind the tab strip** (uncommitted in AccessNULL/nova):
  - `chibi.js` is now a bone rig: torso, head, upper arm, forearm, thigh and shin are separate groups. Forward kinematics runs each frame via DOMMatrix, arms use two-bone IK to hand targets, and every channel follows its target on a damped spring. Poses are data (`POSES`).
  - Rive was dropped: a .riv file needs an artist working in the editor.
  - The strip's bottom edge is her tabletop. A clipPath hides her below it, and her forearms sit in a slightly lower clip so they rest on the edge.
  - `--tab-h` went from 44 to 52 px (titleBarOverlay too) so the mouth reads.
  - The `.cb-slot` spacer after "+" makes the tabs give her room, and it widens while she sleeps. The old `.in-line` fallback is gone: it put her in the hidden `#line`.
  - Modes: intro (peek, look around, slap hands on the edge, pull up, wave), idle (table / cheeks / sitUp, sway, tilt, finger drum), the voice states, yawn → sleep along the bar after 90 s without cursor/keys → wake (rub eye, stretch). Her slot moving makes her lean and hop.
  - Lip sync: main sends ElevenLabs `alignment` with `play`. The mouth picks a viseme per character on `audio.currentTime` (13 shapes, one parametric path, plus teeth and tongue). The system voice has no timings, so she babbles.
  - Style-sheet preview is the full-body standing figure (`mode: 'preview'`).
  - Iterate without Electron: `docs/redesign/chibi/stage.html?z=3&sleep=6000` (`.claude/launch.json` "chibi-stage", port 8791; copy chibi.js/css there first).
  - Strip overflowing (~17 tabs): she is clamped to the strip end, sitting over the last tabs. Speaking beats working (the shell keeps `working` on mid-task).
  - Lip-sync test: `nova-lipsync-test.cjs` 2/2 (real reply: 67 chars of timings, 80 mouth shapes). Layout shots: `nova-chibi-layouts.cjs`.
  - Clip: `video/tools/recorder/nova-chibi-clip.cjs` → `video/footage/chibi/nova-motion.mp4`. Tests: style 13/13, layout 10/10 (page now starts at y=102), chibi-shot clean.

- **30 Nov, AccessNull → Novella, and a real browser frame** (commit `d10139e`, pushed to origin **main** and round2 as a fast-forward at Armaan's request, for the teammates; the plan and gap list are in `docs/redesign/BROWSER_PLAN.md`):
  - **Rename:** window, app name, shortcut (`install-shortcut.ps1` now makes `Novella.lnk`), pack (`dist/Novella`). The profile stays in `%APPDATA%/AccessNull`, pinned with `app.setPath` before `setName`, so logins, uBO and settings survive. Internal names are untouched: `__accessnull`, `nova-browser`, `persist:nova`, folders. The planner prompt says Novella.
  - **Icon:** `icon.png`/`icon.ico` are the winking chibi, rendered from the rig (`face: 'wink'` option, `cb-wink` class).
  - **Themes:** `theme.css` is shared by the shell and the pages.
    - `mono` (black and white, flat) is the default when nothing is stored.
    - `street` is shown as **Neon**. Neon is the "customised user" example, not the default.
    - Day and Classic are unchanged.
    - Shape knobs: `--skew`, `--pop`, `--display`.
  - **Frame:**
    - The shell now fills the window as a CSS grid: tabs, bar, bookmarks bar, sidebar rail and panel, find bar, `#hole`. It reports `hole` {page, app} rects, and `layout()` puts the page there.
    - Z-order: shell, page, sidebar web app view, task pills, ticker. Shell goes on top while `sheetOpen` (sheets and the splash).
  - **New settings keys:**

    | Key | Values |
    |---|---|
    | `sidebar` | left / right / off |
    | `bmbar` | on / newtab / off (default newtab) |
    | `vibe` | loud / calm |
    | `wallpaper` | plain / glow / burst / dots / dusk / sea / grid / paper / custom, plus `wallImage` |
    | `webApps` | sidebar apps (default WhatsApp, YouTube Music) |
    | `startup` | start / restore / site, plus `startupUrl` |
    | `search` | search engine |
    | `userName` | |
    | `dial` | start-page tiles |
    | `notes` | |
    | `downloadList` | last 50, with file path |
    | `setupDone` | |

  - **Voice:** `sidebar`, `bmbar`, `vibe`, `wallpaper` and theme `mono`/neon are in `SETTING_CMDS` and the planner `set` keys. "Hide the tasks" now only means the task pills (`panel`).
  - **Own pages:** `browser/pages/*.html`, addressed as `nova://name` through `resolve()` in main: start, settings (the dashboard is folded in at `#nova`, `#plan`, …), history, downloads, bookmarks, welcome (first run, skippable), error.
    - One preload for every tab. `page-preload.cjs` exposes `window.novella` only under `pages/`, and main re-checks the sender (`isOurs`) on `internal` and `dash`.
    - `dashboard.*`, `dash-preload.cjs` and the root `start.html` are deleted.
  - **Browser basics:**
    - Native right-click menus for page, link, image, selection and tab.
    - Ctrl+F find bar.
    - Star / Ctrl+D bookmarks and the bookmarks bar.
    - Ctrl+H, Ctrl+J, Ctrl+Tab, Ctrl+1–9, Ctrl+Shift+B.
    - Error page from `did-fail-load`, deferred a tick (an immediate load broke `capturePage`).
    - Chrome/Edge bookmark import (bookmarks only; passwords are app-bound).
    - Splash on start: loud vibe only, not under `NOVA_QUIET`.
    - First run opens nova://welcome (not under `NOVA_QUIET`).
  - **Shots:** `novella-shots.cjs` → `video/footage/novella/`. **Tests:** `novella-test.cjs` (new). The style and dash tests were updated for the sidebar rail and the Settings page.

- **30 Nov, voice ID (she only hears Armaan):**
  - Code is `browser/voiceid.js` plus main's `pcm` path: `hear()`, `judge()`, `enrolTake()`.
  - **Model:** sherpa-onnx CAM++ English (`models/speaker/campplus_en.onnx`, 29 MB, fetched by `npm run fetch-model`). It was picked over WeSpeaker ResNet34 and ERes2Net on the test voices.
  - **How it judges:**
    - Each utterance is held until 1.5 s of it (or all of it, if shorter) is compared with the voiceprint.
    - Thresholds: relaxed 0.55, normal 0.65, strict 0.75. Utterances under 1.5 s get 0.15 off.
    - A pass flushes the held frames into the old path (name gate, then Speko); a fail drops the rest of the utterance.
    - A confident pass (+0.12 over the threshold) nudges the voiceprint 10 %.
  - **Enrolment:** Settings → Nova → Voice ID, or the walkthrough step "Your voice". Three takes of at least 1.8 s each; the mic runs without the ears, so nothing is sent while enrolling.
  - **Storage:** `voicePrint` (512 floats; never broadcast to pages) and `voiceIdOn`, `voiceIdStrict`.
  - **Voice:** "only listen to me", "turn off voice ID" (key `voiceid`).
  - **Tests:**
    - `voiceid-test.mjs` 9/9: no Electron, test voices in `voice-wavs/` (ElevenLabs plus Windows SAPI).
    - `nova-voiceid-test.cjs` 7/7: real browser with a fake mic, including enrolment by microphone.
  - **Results:** Armaan's stand-in scores 0.68–0.88. Others score −0.09 to 0.62; the closest stranger, Arnold, is 0.62.
  - **Limits:**
    - ElevenLabs Antoni is a near-twin of Adam on every model, so it is reported as INFO, not scored.
    - Someone else can no longer say "stop".
    - A recording of Armaan would pass, so it is not a password.
  - **ElevenLabs credit ran out on 30 Nov** (32,741 of 32,744 characters). Nova's voice falls back to the system voice until it is topped up.

## Next, in order
1. **Spikes:**
   - sherpa-onnx keyword spotting for "Nova", in the shell renderer (WASM)
   - Razorpay test checkout iframe reachable by `content.js` (subframes)
   - castLabs Electron with Widevine (throwaway branch)
   - Google sign-in in Electron
2. **Phase 2:** the mic gate (Speko socket opens only after the local wake word), push-to-talk, `net.js` ledger + `nova://ledger` + a grep test, bundled fonts.
3. **Phase 3:**
   - Extensions: Chrome Web Store install, with uBlock Origin as the capability target. Consider `electron-chrome-extensions` / `electron-chrome-web-store`.
   - Zoom, print, PDF, bookmarks, history, downloads, pop-ups, password vault, ad blocking, NSIS installer.
4. **Phase 4 payments; Phase 6 core repo.**
5. **Design session with Armaan:** prepare 3 style directions (site, app chrome, chibi Nova) as an artifact. Chibi options:
   - Live2D (Cubism; free under a revenue cap)
   - VRM via three-vrm (models made in VRoid Studio; outfit and hair parts swappable)
   - Rive state machine (2D, light; parts swappable)

## Armaan's preferences (also in memory)
- He tests by launching the desktop "AccessNull" shortcut, so changes must work from there. Restart it after changes.
- Don't run throwaway Electron scripts on his desktop: a crash shows an error dialog on his screen. Use the test harness (`NOVA_QUIET`) or read files instead.
- Ask before outward actions: pushing, creating public repos, uploads.
- No AI trailers in commits.
- He wants Nova to work things out herself: no hand-holding, no "I'll do the prerequisite for you" from Claude in the test. She asks consent only for risky steps.
