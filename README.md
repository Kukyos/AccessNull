# AccessNull

**A browser built around Nova, a voice assistant for people who can't see the screen or use a mouse.**

Say what you want done: *"find me a steel water bottle under 300 rupees and check out"*, *"keep only the products and hide anything sponsored"*, *"what's on the screen?"*. Nova does it on the real website, tells you what's happening in a natural voice, and asks you out loud before anything that can't be undone (paying, ordering, sending, deleting). She can also **reshape any website** for the person using it: keep only what they need, bigger text, high contrast, and she remembers it per site.

Built for **wHACKiest 2026 · Track 2: Beyond the Browser** by Team null (A M Armaan, Karunya University).

## What Nova does

| | |
|---|---|
| **Goal mode** | One sentence becomes a multi-step task on the live site, with narration as she goes. Corrections ("actually, under 200") steer a running task; new requests queue up. |
| **Background errands** | While you watch or listen to something, a new request runs in its own hidden tab: your video keeps playing (it ducks while she talks) and you hear only the answer. Say "in the background" to ask for it anywhere, "switch to it" to look, "switch back" to return, "what are you doing" for progress. Two at once; questions from the background wait for a quiet moment and name their task. "Every 15 minutes, check my mail for job replies" repeats and speaks only when something changed. Joined by "while", one sentence can start both: "open YouTube in another tab while opening Wikipedia here". |
| **A real browser, by voice** | Find on the page ("find refund on this page" reads the sentence), reopen a closed tab, private tabs, which tab is playing and "mute the other tabs", timers and reminders, site notifications read out ("WhatsApp: new message from Ravi"), history search ("the recipe I read yesterday"), tabs restored on restart, sleeping tabs after 30 idle minutes. |
| **Safety in code** | Pay / order / send / submit / delete need a spoken "yes"; a "no" ends the task. Running code, remembering things and some settings always ask, even with "just do what I say". She never types passwords, card numbers or one-time codes, and reads a private tab only after you say yes. |
| **Reshapes the web** | "Keep only the search box and the products, hide anything sponsored", "bigger text", "dark mode", "easier to read"; "always show Amazon like this" is remembered per site. |
| **Does what a person can** | Tabs, real key presses and site shortcuts, video controls (volume, full screen, skip ads), downloads straight to Downloads, reading aloud. |
| **Listens properly** | Speko streaming speech-to-text (words arrive ~0.3 s after you stop). Spell hard words ("K U K Y O S", "K for kite"). Works with or without her name ("stay on"). |
| **Yours** | Rename her ("call yourself Aria"), change her personality, language (English, Hindi, Tamil, Kannada, Telugu), speed and how much she talks, by voice or on her dashboard. She remembers your preferences. |
| **You can see what she's doing** | Live captions of what she heard and said, and floating task pills for everything you asked. |
| **Transparent** | A dashboard shows your live Speko balance, model use, memory, saved looks and sign-ins; a transcript of everything is kept on your computer. |


hi 
## Run the browser

```bash
cd browser
npm install
npm start          # npm run demo = clean demo settings, waits for "Nova, …"
```
Keys live in `extension/keys.local.json` (git-ignored): `apiBase`/`apiKey`/`model` (any OpenAI-compatible router; we use Speko → Claude Haiku 5.5, `smartModel` Claude Sonnet 5), `spekoKey` (speech-to-text), `visionBase`/`visionKey`/`visionModel`, `elevenKey` (voice). `powershell -File browser/install-shortcut.ps1` adds a desktop shortcut.

Other scripts in `browser/package.json`: `npm run fetch-model` downloads the on-device wake-word and speaker models; `npm run pack` writes a portable build to `dist/Novella/`.

**Also as an extension:** the same brain runs as a Chrome/Edge extension. `chrome://extensions` → Developer mode → Load unpacked → `extension/`, then Alt+Shift+A.

Self-checks: `cd extension && node test.mjs` (and the other `*.test.mjs` files there). Browser tests: `cd browser && node browsing.test.mjs` (and the other `*.test.mjs` files there). Voice lab: `cd voice-lab && node lab.test.mjs`.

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

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Safety: [docs/SAFETY.md](docs/SAFETY.md) · Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md)

## Repo layout

```
browser/      Novella: the Electron browser built around Nova
product-page/ product website: frontend/ (Vite + React site), backend/ (Supabase migrations)
extension/    Nova's brain (also runs as a Chrome/Edge MV3 extension)
nova/         on-device wake-word and speaker models
voice-lab/    measures and tunes Nova's hearing from recordings
docs/         architecture, safety policy, roadmap, team notes, bug log
build.cmd     builds dist\Novella\Novella.exe
readme.sh     updates this README from recent commits, with your Claude login
```

Stable test builds are on [Releases](https://github.com/Kukyos/AccessNull/releases).

## Team null

A M Armaan

MIT licensed, see [LICENSE](LICENSE).
