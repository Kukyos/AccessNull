# CLAUDE.md

Repo layout (since 1 Dec 2026), one folder per job:
- `browser/` Novella (Electron). Owner: Armaan.
- `product-page/` product website. Owner: Praneet. `frontend/` is the site (Vite, React, TypeScript, Tailwind v4; `npm run dev`, `npm test`, `npm run build`), hosted on Vercel; `backend/` is Supabase (accounts and `profiles`). Rival claims in `src/data/comparison.ts` need an official source. Never run `supabase config push`.
- `extension/` Nova's brain, shared by the browser and the Chrome extension.
- `docs/` every doc. Keep them all; `docs/team/BUGS.md` is the bug log for the alpha build.
- `dist/` (git-ignored) packaged build. Double-click `build.cmd` at the root to make **`dist\Novella\Novella.exe`**. Day-to-day, Armaan tests through the NovellaBuilding launcher (below), not this.

## Two launchers on Armaan's desktop (since 1 Dec 2026)
Both are shortcuts with the winking chibi icon (`browser/icon.ico`), on the Desktop and in the Start menu.
- **Novella** = the stable build, the one to show a judge who turns up unannounced. Minimal errors. Runs `%LOCALAPPDATA%\Programs\Novella\Novella.exe`, profile `%APPDATA%\AccessNull`. Only changes when Armaan says the dev build is good enough.
- **NovellaBuilding** = the live dev source, for testing fixes and iterating. Runs `browser\node_modules\electron\dist\electron.exe "<repo>\browser" --building`, so every saved edit shows on its next launch. `--building` gives it its own profile, `%APPDATA%\AccessNull-building`, so testing never touches the stable profile. Delete that folder to see the first-run walkthrough again.
- **Testing without spending Armaan's credits:** run test instances with `NOVA_DEBUG=1` (or `NOVA_QUIET=1`). Nova then speaks with the free system voice, never ElevenLabs. `NOVA_PROFILE=<folder>` gives a throwaway profile, e.g. for a true first run. Never test on his open NovellaBuilding window or its profile.
- **Promote** (only when Armaan approves the dev build as stable): close Novella, run `build.cmd`, then `robocopy dist\Novella "%LOCALAPPDATA%\Programs\Novella" /MIR`. The shortcut takes its icon from inside the build, so it survives the copy.

Releases: cut a GitHub release **only from a build Armaan has approved in chat**. Tag `vX.Y.Z-alpha` or `-beta` as a pre-release and attach the zipped `dist/Novella`. Day-to-day testing uses the dev build, never a release. Current tester build: `v0.4.0-alpha`.

- `extension/`: **AccessNull**, the browser agent. wHACKiest 2026 Track 2 entry (Team null: A M Armaan). Chrome/Edge MV3, plain JS ES modules, **no build step, no dependencies**. Load unpacked.
- `browser/`: **Novella** (the browser, renamed from AccessNull on 30 Nov 2026; Nova is its assistant), Electron 45 shell built around Nova. `main.js` gives the extension's `background.js`/`agent.js` a `chrome` shim (tabs, storage, messaging, capture), Speko streaming speech-to-text (ears) and ElevenLabs (voice). `page-preload.cjs` loads `content.js` into every page, and gives Novella's own pages (`browser/pages/`, addressed `nova://settings|history|downloads|bookmarks|welcome|start`) their `window.novella` door. `shell.*` = the whole frame: tabs, toolbar, bookmarks bar, sidebar (rail + panels + web apps), find bar, splash, sheets; it reports `#hole` and main puts the page view there. `theme.css` = the themes (Mono default, Neon = `street`, Day, Classic), shared by the shell and the pages. `chibi.*` = Nova's full-body rig. `guide.js` = Nova on the page: she leaves the strip, hangs off the words she shows you, and stands on and writes into form fields (docs/ARCHITECTURE "Nova on the page"). Run `npm start` in `browser/`.
  - Internal names stay `AccessNull`/`__accessnull`/`persist:nova`, and the profile folder stays `%APPDATA%/AccessNull` (pinned in main.js), so existing profiles keep their data.
  - Voice ID (`browser/voiceid.js` + the `pcm` path in main.js): each utterance is held until 1.5 s of it is compared with the enrolled voiceprint (sherpa-onnx CAM++); others' speech is dropped before the wake word and Speko. The model lives in `browser/models/speaker/` (git-ignored): `npm run fetch-model` gets it with the wake-word model.
  - Tests are the Electron harness scripts in the wHACKiest workspace (`video/tools/recorder/novella-test.cjs`, `nova-*-test.cjs`).
- AccessPoint, the old head-pointer React app, was removed on 1 Dec 2026 (it's still in git history before that date). Its docs stay in `docs/ACCESSPOINT.md` and `docs/ACCESSPOINT_SETUP.md`.

## Map
- `browser/account.js`: Novella accounts (the product site's Supabase account): sign-in, session sealed in `account.bin`, settings/bookmarks/profile sync. Page `browser/pages/account.html`; schema `product-page/backend/supabase/migrations/20261202090000_browser_sync.sql`. See ARCHITECTURE "Accounts"
- `extension/agent.js`: loop, planner + vision calls (Groq), safety gate (`IRREVERSIBLE`, `needsConfirm`), offline matcher (`matchLabel`), snapshot compaction, tab plumbing
- `extension/rules.js`: the safety policy in code (levels, labels, data between sites, private tabs). Words: `docs/SAFETY.md`; keep both in step
- `extension/background.js`: the brain in the service worker: routing what was heard, quick commands, confirm/ask, pill state, `trace` in storage.session. `self.__accessnull` exposes hooks for DevTools / the demo recorder.
- `extension/content.js`: glass pill (shadow DOM), speech recognition, snapshot, marks, actions (incl. batch `fill`), React-safe `setValue`, `isSecret`. Must stay stateless (asks the brain with `hello` on load).
- `extension/offscreen.js` + `voice.js`: voice out (ElevenLabs â†’ browser fallback)
- `extension/options.*`: settings page. `extension/keys.local.json` (git-ignored) holds default keys.
- `docs/ARCHITECTURE.md`: how it works. Update it when behaviour changes.
- `docs/ROADMAP.md`: done / hack day / later. Tick items as they land.

## Checks (run before committing)
- `cd extension && node test.mjs`: matcher, gate, parser, compact format
- `cd extension && python -m http.server 8765` â†’ open `http://localhost:8765/test.html`, title must be `ALL PASS`
- `node --check extension/*.js`
- Loading the real extension headed: playwright-core + Edge with `--load-extension` (Chrome stable no longer honours that flag)

## Rules
- Safety gate and secret refusal are enforced in code. Never move them into the prompt only.
- Keys live in `chrome.storage.local`, never in files. Groq keys start `gsk_`. Grep before every push. An old Groq key is in this repo's git history (pre-Nov 2026); it must be revoked, not "removed".
- The agent loop lives in the service worker (kept alive with a 20 s ping during a task) because the content script dies on navigation. No side panel: users only ever see the glass pill.
- Keep the prompt compact (Groq free-tier tokens-per-minute limits).
- Commits: no AI attribution trailers.

## Status (update as you go)
- 26 Nov 2026 late: branch `background-tasks`. Background errands in hidden tabs (routing in `agent.wantsBackground`, runner `background.startBackground`). Browser features by voice: find on page, reopen tab, private tab, mute, timers and reminders, repeating checks, spoken site notifications, history search, session restore, sleeping tabs. See ARCHITECTURE "Background tasks". Live tests: `video/tools/recorder/nova-bg-test.cjs`, `nova-features-test.cjs`, `nova-gate-test.cjs` (needs `python -m http.server 8765 --directory testshop`), `nova-restore-test.cjs`, `nova-race-test.cjs` (same server), `nova-repeat-test.cjs`, all in the wHACKiest workspace.
- 26 Nov 2026: AccessNull browser (`browser/`) built around the assistant Nova. Planner via Speko (Claude Haiku 5.5, Sonnet 5 on request), page remodel with per-site memory, settings by voice, tab actions, transcripts on disk. Live-tested via Playwright `_electron` (harness in the wHACKiest workspace, `video/tools/recorder/nova-run.cjs`).
- 24 Nov 2026 night: read aloud with highlight, numbers only on demand, safe-list for add-to-cart/continue, snapshot retries, typing into div textboxes fixed. The demo film and deck are built outside this repo: see `C:/Users/Cleo/Desktop/hackathons/wHACKiest/HANDOFF.md`. Known site limits: Spotify playback fails in automated Edge (DRM); Swiggy's location modal loops the agent.
- 24 Nov 2026 afternoon: v2.1, side panel replaced by the glass pill + service-worker brain. Tested live on Wikipedia, YouTube, Amazon.in (gate at checkout), Netflix (password handover). Provider is any OpenAI-compatible API (airouter.in gpt-4.1-mini during the ideathon).
- 24 Nov 2026: v2 agent extension built and checked (unit + page self-check + loaded in Edge, snapshot on live Wikipedia). Not yet tested end to end with real Groq/ElevenLabs keys.
- Ideathon deliverables (PPT `TeamNull_Track2`, video, Devnovate) are tracked in `C:\Users\Cleo\Desktop\hackathons\wHACKiest\PLAN.md`.
