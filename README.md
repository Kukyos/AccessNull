# AccessNull

**A browser built around Nova, a voice assistant for people who can't see the screen or use a mouse.**

Say what you want done: *"find me a steel water bottle under 300 rupees and check out"*, *"keep only the products and hide anything sponsored"*, *"what's on the screen?"*. Nova does it on the real website, tells you what's happening in a natural voice, and asks you out loud before anything that can't be undone (paying, ordering, sending, deleting). She can also **reshape any website** for the person using it: keep only what they need, bigger text, high contrast, and she remembers it per site.

Built for **wHACKiest 2026 · Track 2: Beyond the Browser** by Team null (A M Armaan, Karunya University).

The browser is called Novella. This repository and the Chrome/Edge extension are still named AccessNull.

**Site:** [novella-red.vercel.app](https://novella-red.vercel.app) · **Download for Windows:** [Releases](https://github.com/Kukyos/AccessNull/releases)

## What Nova does

| | |
|---|---|
| **Goal mode** | One sentence becomes a multi-step task on the live site, with narration as she goes. Corrections ("actually, under 200") steer a running task; new requests queue up. |
| **Background errands** | While you watch or listen to something, a new request runs in its own hidden tab: your video keeps playing (it ducks while she talks) and you hear only the answer. Say "in the background" to ask for it anywhere, "switch to it" to look, "switch back" to return, "what are you doing" for progress. Two at once; questions from the background wait for a quiet moment and name their task. "Every 15 minutes, check my mail for job replies" repeats and speaks only when something changed. Joined by "while", one sentence can start both: "open YouTube in another tab while opening Wikipedia here". |
| **A real browser, by voice** | Find on the page ("find refund on this page" reads the sentence), reopen a closed tab, private tabs, which tab is playing and "mute the other tabs", timers and reminders, site notifications read out ("WhatsApp: new message from Ravi"), history search ("the recipe I read yesterday"), tabs restored on restart, sleeping tabs after 30 idle minutes. |
| **Safety in code** | Pay / order / send / submit / delete need a spoken "yes"; a "no" ends the task. Running code, remembering things and some settings always ask, even with "just do what I say". She never types passwords, card numbers or one-time codes, and reads a private tab only after you say yes. |
| **Reshapes the web** | "Keep only the search box and the products, hide anything sponsored", "bigger text", "dark mode", "easier to read"; "always show Amazon like this" is remembered per site. |
| **Does what a person can** | Tabs, real key presses and site shortcuts, video controls (volume, full screen, skip ads), downloads straight to Downloads, reading aloud. |
| **Listens properly** | ElevenLabs Scribe streaming speech-to-text. An on-device wake word (sherpa-onnx) opens the stream when it hears her name, so speech isn't sent before she is called. Spell hard words ("K U K Y O S", "K for kite"). Works with or without her name ("stay on"). |
| **Only your voice** | Voice ID (on this computer, `browser/voiceid.js`) only acts on the voice you enrolled. The voiceprint is a set of numbers, not a recording, and it is not proof of identity. |
| **Yours** | Rename her ("call yourself Aria"), change her personality, language (English, Hindi, Tamil, Kannada, Telugu), speed and how much she talks, by voice or on her dashboard. She remembers your preferences. |
| **You can see what she's doing** | Live captions of what she heard and said, and floating task pills for everything you asked. |
| **Transparent** | A dashboard shows your live Speko balance, model use, memory, saved looks and sign-ins; a transcript of everything is kept on your computer. |
| **Messages and calls** | Nova can send you WhatsApp messages (you link your account by scanning a QR code from your phone) and phone a number to say one thing and hear a yes or no, placed through Speko. |
| **Your own numbers** | Spending, water, steps, sleep, mood, weight, workouts and study time, said or typed to Nova, or imported from a file you pick (a bank statement, a health export). Kept in an encrypted file on this computer. Totals go to the AI only after you say yes. |
| **Moves in from other browsers** | Bookmarks from Chrome and Edge. On Windows, sign-ins from Vivaldi, Brave and Opera (cookies and saved passwords). |

## Skills

Nova ships with built-in skills in `browser/skills/`, each a `SKILL.md` file she reads when a request needs it:

- **Browser:** `novella-demo` (a live tour of Novella), `restyle-browser` (designs a new look for the browser itself), `chibi-animate` (moves her character), `make-a-skill` (learns a routine from you and saves it), `monitor-changes` (watches one page on a schedule and acts the moment something changes, e.g. tickets opening).
- **Learning:** `teacher` (teaches from the page on screen, then quizzes you), `job-ready` (compares a job posting with your proven skills, finds jobs, practises interviews).
- **Self:** `know-yourself` (trends from your own data), `my-spending` (writes down spending and habits), `morning-briefing` (your morning in one minute; can run daily at 08:00 and on startup, once you switch those on).
- **Apps:** `connected-apps` (works inside apps you connect, such as Notion or Todoist, over MCP).

Skills you teach her are saved on your computer and can be read, changed or deleted on `nova://skills`.

## Run the browser

```bash
cd browser
npm install
npm start          # npm run demo = clean demo settings, waits for "Nova, …"
```
Keys live in `extension/keys.local.json` (git-ignored): `apiBase`/`apiKey`/`model` (any OpenAI-compatible router; we use Speko → Claude Haiku 5.5, `smartModel` Claude Sonnet 5), `spekoKey`, `visionBase`/`visionKey`/`visionModel`, `elevenKey` (voice and speech-to-text). `extension/keys.example.json` lists the fields. `powershell -File browser/install-shortcut.ps1` adds a desktop shortcut.

Other scripts in `browser/package.json`: `npm run fetch-model` downloads the on-device wake-word, speaker and speech-detector models. Without the wake-word model, all speech is sent to ElevenLabs, and she says so. `npm run pack` writes a portable build to `dist/Novella/`. `npm install` also runs `scripts/fuses.cjs`, which turns on Electron's cookie encryption.

**Also as an extension:** the same brain runs as a Chrome/Edge extension. `chrome://extensions` → Developer mode → Load unpacked → `extension/`, then Alt+Shift+A.

Self-checks: `cd extension && node test.mjs` (and the other `*.test.mjs` files there). Browser tests: `cd browser && node browsing.test.mjs` (and the other `*.test.mjs` files there). Voice lab: `cd voice-lab && node lab.test.mjs`. To record and tune Nova's hearing: `cd voice-lab && node server.mjs`, then open `http://localhost:8799`.

## Product website

```bash
cd product-page/frontend
npm install
npm run dev
```

The dev server opens on `http://localhost:5173`. `npm run build` type-checks and builds, `npm run preview` serves the build on port 4173, and `npm test` runs the Vitest tests.

Accounts use Supabase. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Without them the site still runs, and the account pages say accounts aren't available. The database migrations are in `product-page/backend/supabase/migrations/`.

## How it works

```
 you speak ─► glass pill on the page (content.js: mic, pill UI, page snapshot + actions)
                 │ heard text ▲ ui state         ▲ numbered elements, page text
                 ▼            │                  │
            service worker: the agent loop (background.js + agent.js) ──► planner + vision model (any OpenAI-compatible API)
                 │
                 ▼
            offscreen document: voice out (ElevenLabs, browser voice fallback)
```

The diagram shows the extension. In the browser, the same brain runs in Electron's main process (`browser/main.js`), each page gets `extension/content.js` through `browser/page-preload.cjs`, and the voice line is `browser/shell.js`.

### How Nova sees the page

Nova reads a page in two ways, text and pixels, and uses pixels when the text isn't enough.

1. **Structured snapshot.** `content.js` collects the page's URL, title, scroll position and about 3.5k characters of text. It also lists every interactive element under a number. `agent.js` compacts that list before the planner sees it.
2. **Set-of-marks screenshot.** For icon-only buttons, canvases, seat maps, or a pop-up the text missed, `content.js` draws a yellow number tag on each clickable element. The tab is then captured with `captureVisibleTab` (JPEG) and sent to a vision-language model with the snapshot. The model answers with a number, so what it sees in the picture maps straight back to an element Nova can click. The tags are drawn only for the moment of the screenshot, unless the user asks to see them.
3. **Fallbacks.** If the vision call fails, that step goes text-only and the reason is logged. The vision provider is separate from the planner's, because the planner's router is text-only.

Sound uses on-device models through `sherpa-onnx`: a wake word, Silero voice-activity detection, and CAM++ speaker embeddings for Voice ID. Nothing is streamed before Nova hears her name.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Safety: [docs/SAFETY.md](docs/SAFETY.md) · Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md)

## Stack

- **Browser:** Electron 45 with ES modules and the `ws` package. Speech models run through `sherpa-onnx-node`: a keyword-spotting wake word, Silero voice-activity detection, and CAM++ speaker embeddings for Voice ID. WhatsApp runs through `@whiskeysockets/baileys` (an unofficial client, linked by QR code via `qrcode`) in its own process. Connected apps speak MCP (Streamable HTTP).
- **Voice:** ElevenLabs for speech-to-text (Scribe) and voice output, with the browser's own voice as fallback.
- **Brain:** plain JavaScript in `extension/`, shared by the browser and the Chrome/Edge MV3 extension. Planner and vision calls go to any OpenAI-compatible API.
- **Website:** React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router, GSAP and Lenis for motion, the Atkinson Hyperlegible font, and Supabase (auth and Postgres migrations).
- **Tests:** plain Node scripts (`*.test.mjs`) and Vitest for the website.

## Repo layout

```
browser/      Novella: the Electron browser built around Nova
product-page/ product website: frontend/ (Vite + React site), backend/ (Supabase migrations)
extension/    Nova's brain (also runs as a Chrome/Edge MV3 extension)
nova/         on-device wake-word and speaker models in the repository; the app loads them from browser/models/, which `npm run fetch-model` fills
voice-lab/    measures and tunes Nova's hearing from recordings
docs/         architecture, safety policy, roadmap, team notes, bug log. Also notes from AccessPoint, an earlier project whose code isn't in this repo
.githooks/    optional git hook that suggests a commit message from the staged changes with Claude Code (`git config core.hooksPath .githooks` turns it on)
.github/      GitHub Actions workflow that updates this README on pushes to the default branch
build.cmd     builds dist\Novella\Novella.exe
readme.sh     updates this README from recent commits, with your Claude login
```

Stable test builds are on [Releases](https://github.com/Kukyos/AccessNull/releases).

## Team null

A M Armaan

MIT licensed, see [LICENSE](LICENSE).
