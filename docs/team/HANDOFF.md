# wHACKiest 2026: handoff (read this first)

**Team null** (A M Armaan URK24CS1021) · Karunya University · **Track 2: Beyond the Browser (T-2)** · Team ID: none yet.
**Project: AccessNull**, a voice web agent for blind and motor-impaired users. Say what you want done; it does it on the real site, narrates, and asks before anything irreversible.

Deadline: ideathon submission **24 Nov 2026, 11:59 PM IST** on Devnovate (PPT Drive link + GitHub repo + YouTube link, track `T-2`). Online pitch 26–27 Nov (5 min + 3 min Q&A).

## 26 Nov (pitch eve): AccessNull is now a browser built around **Nova**
**Pitch:** 27 Nov, 5 min + 3 min Q&A, Armaan solo, live demo. Read `pitch/PITCH.md`, `pitch/QA.md` and `pitch/DEMO_RUNBOOK.md`. Present `ppt/TeamNull_Track2_pitch.pptx`, a copy built by `python ppt/build_ppt3.py`. The submitted v2 deck is untouched.

**The browser:** repo `browser/`, Electron 45.4.1. Start it from the desktop shortcut "AccessNull", or with `npm start` in `browser/`.
- The brain is the extension's own `background.js` + `agent.js`, unchanged, running in Electron main through a small `chrome` shim.
- The page preload loads `content.js`.
- **Ears:** Speko streaming speech-to-text. A voice detector in the shell commits after 0.6 s of silence; the final transcript arrives about 0.2–0.4 s later.
- **Voice:** ElevenLabs Sarah, played in the shell so echo cancelling hears it.
- **UI:** tab strip, toolbar with an address bar ("Ask Nova, or type an address"), Nova's caption line with Yes/No, an `Aa` sheet (page looks) and a settings sheet. Font is Atkinson Hyperlegible.
- **Transcripts:** `%APPDATA%\AccessNull	ranscripts\<date>.txt`. Settings are in `%APPDATA%\AccessNull
ova-storage.json`.

**New in the brain (works in both the browser and the extension):**
- Planner via Speko: `anthropic/claude-haiku-5-5` by default, Sonnet 5 on "use a smarter model", airouter as fallback. Vision stays on airouter.
- Task notes, a loop guard, no repeated lines, and narration only on steps that make progress.
- Mid-task "what's on the screen" and steering.
- Settings by voice: language, guardrails, narration, model, speed.
- Hindi, Tamil, Kannada and Telugu yes/no/stop, and Hinglish → Hindi replies.
- Tab actions.
- **Page remodel:** style presets (zoom, contrast, dark, dyslexia, calm), keep-only (page blocks + Sonnet, with code rules for named fields and sponsored items), and per-site memory of the request.

**Test harness:** `video/tools/recorder/nova-run.cjs <name> '<steps>'` drives the real browser. Steps can be `say`, `url`, `listen`, `lang` or `shot`, and `MIC=<wav>` fakes the microphone. Output goes to `video/footage/<name>/transcript.txt` plus screenshots. (Rebuilt 30 Nov after an accidental overwrite; see CLAUDE_NOTES.) To try one goal on real sites and watch her steps: `nova-try.cjs "goal" [url] [--yes]`.

**Known limits:**
- Spotify won't play in Electron (no Widevine). Use the extension in Chrome.
- Streaming Hindi speech recognition is unverified; test it with a real voice.
- Google sign-in may block embedded browsers.
- Pushed to GitHub (Kukyos/AccessNULL main, bf5ba90) on 26 Nov.

## 26 Nov night: background tasks + browser features (branch `background-tasks`, NOT merged)
The new work is in AccessNULL repo branch `background-tasks`. `main` is still the pitch build. Merge after the pitch, or before it if the user says so.
- **Background errands.** A request runs in its own hidden tab when:
  - the user is watching or listening to something,
  - the user says "in the background", or
  - another task is already running.
  
  The video keeps playing (it ducks under Nova's voice) and only the answer is spoken ("From the background: …"). Say "switch to it", "switch back" or "what are you doing". Two errands run at once.
- **Background questions.** An errand's question waits its turn and names the task. The gate is the same code, and it was tested live with a "Place your order" page.
- **Other voice commands:**
  - "every 15 minutes, check my mail for job replies": a repeating errand that speaks only on change
  - "set a timer for 5 minutes", "remind me in 10 minutes to …"
  - "find X on this page"
  - "reopen the tab I closed" (Ctrl+Shift+T)
  - "open a private tab" (Ctrl+Shift+N)
  - "which tab is playing", "mute the other tabs"
  - "stop reading notifications"
- **Automatic:**
  - Site notifications are read out.
  - History is searchable by the planner ("the recipe I read yesterday").
  - Tabs are restored on start.
  - Tabs not used for 30 minutes go to sleep.
- **Tests:** in `video/tools/recorder/`, `nova-bg-test.cjs` (11/11 pass), `nova-features-test.cjs` (11/11), `nova-gate-test.cjs` (2/2, after `python -m http.server 8765 --directory testshop`) and `nova-restore-test.cjs` (pass), `nova-race-test.cjs` (3/3: a foreground and a background task hit the order gate together) and `nova-repeat-test.cjs` (4/4). `extension/test.mjs` and `test.html` both pass. `nova-run.cjs` now waits for background tasks too.
- **Not yet done:** a real Gmail run. The test profile isn't signed in. Armaan needs to sign in to Gmail (or Outlook, if Google refuses the embedded browser) inside AccessNull. Then try: watch a YouTube video and say "Nova, open my Gmail and check for replies to my job applications".

## Status (24 Nov, ~21:10 IST)

| Deliverable | State | File |
|---|---|---|
| Extension | Done, pushed | repo `Kukyos/AccessNULL` → `C:\Users\Cleo\Desktop\SHITIBUILT\Accessnullfr\AccessNULL\extension` (its own `CLAUDE.md`) |
| Video final | Armaan's own voice in all 11 user lines (book/instagram cuts start earlier so the longer takes fit), 3:08 | `video/AccessNull_final.mp4` |
| User voice | Done (`video/my_voice/`, renamed to the names in `RECORD_THESE.md`) | |
| PPT | Redesigned v2 (template look + subtle rainbow + real screenshots) | `ppt/TeamNull_Track2_v2.pptx` (submit under the name `TeamNull_Track2`) |
| Uploads | **Not done**: user does YouTube (unlisted OK), Drive (anyone with link), Devnovate form | |

## What's left, in order
1. ~~Record lines~~ / ~~use_my_voice.py + render~~ done 24 Nov. (Re-run: `cd video && python tools/use_my_voice.py`, then `cd video/film && npx hyperframes render -o ../AccessNull_final.mp4`.)
2. Submission package ready: `submission/` (video, PPT, `SUBMISSION.md` with YouTube title/description/timestamps and Devnovate fields).
3. Watch it with sound. Upload to YouTube; upload the PPT to Drive; submit on Devnovate.
4. Hack day: AWS Bedrock + Lambda backend, ElevenLabs Scribe for listening, head-pointer control, Indian languages, macros (see repo `docs/ROADMAP.md`).

## The video pipeline (`video/`)
```
tools/recorder/rec3.cjs   record a scripted demo on a live site (Edge + Playwright, extension loaded, CDP screencast 1920x1080)
                          node rec3.cjs <name> <url> temp|rec '<steps json>' ['<replies json>']   (examples: tools/recorder/batch-free.sh)
                          'rec' = the logged-in profile video/rec-profile (Armaan signed in to Spotify/Swiggy there)
tools/frames2mp4.py       footage/<name>/frames → footage/<name>/clip.mp4 + timeline.json (real timing)
tools/edl.py              cut a demo: real speed while anyone speaks, fast elsewhere; --skip a:b, --hold s, --drop text, --user file=substring
                          → film/assets/demos/<name>.mp4/.json; regenerates AccessNull's lines in Sarah's voice (cached in film/assets/agent/)
tools/recut.sh            all the edl cuts + build2 + mixmusic in one go (the source of truth for cut points)
tools/build2.py           generates film/index.html + compositions/*.html (HyperFrames). Scene cuts snap to the BGM beat grid (120 BPM, first beat 0.185 s)
tools/mixmusic.py         film/assets/bgm_section.mp3 (BGM 2:00–5:05) ducked ~10 dB under every voice clip → film/assets/music_ducked.mp3
tools/use_my_voice.py     my_voice/* → ElevenLabs Voice Isolator (cached my_voice_isolated/) → de-rasp EQ + linear loudnorm → film/assets/user2/*.mp3, then recut.sh
                          (the source takes are band-limited to ~9 kHz, i.e. recorded through a phone/BT codec)
edl.py --interrupt Stop   the user's "Stop." cuts AccessNull off mid-word; --filler "<text>" keeps her reading into it when the cut left a gap
tools/userlines.py <id>   regenerate all user lines with an ElevenLabs voice id (placeholder voice)
```
- Film structure (~3:04): cold open (Amazon, “show numbers”) → “Now close your eyes” on the 10.2 s music kick → problem (screen-reader focus ring on Amazon) → “built for eyes. And hands.” → pill reveal → title → YouTube → book read-aloud (Standard Ebooks) → “Not just reading. Doing.” → Amazon (cart, asks before checkout, “Hold on, not yet”) → Instagram (password handover) → numbers on demand → how it works beside live footage → end card (names only here).
- Layout: footage window right (scale 0.64), the user's words + one claim left; pushes to full frame on action, punches into the pill when AccessNull speaks. Only 3 single-line cards (drama only).
- Voices: **AccessNull = ElevenLabs “Sarah”** (`EXAVITQu4vr4xnSDxMaL`, user loves it). **User = Armaan's own recordings** (placeholder: Cole `XvO8k0uxhQjn0xM6SCKl`). No narrator.
- BGM: “Derailed Order – Day” (Zenless Zone Zero OST), section 2:00–5:05. ⚠️ Game OST: YouTube Content ID may claim it. Fallback bed: `video/film/assets/music.mp3` (ElevenLabs Music, ours).
- ElevenLabs is on the paid Starter plan (library voices work via API). Keys: `elevenlabskey.txt`, `airouter.txt` in this folder; the extension reads them from its git-ignored `keys.local.json`.

## The PPT pipeline (`ppt/`)
- `python ppt/build_ppt2.py` fills the official template `wHACKiest26_ppt.pptx` (8 slides, none added) → `ppt/TeamNull_Track2_v2.pptx`.
- Screenshots in `ppt/shots/` are frames from the demo footage (`ffmpeg -ss <t> -i video/footage/<demo>/clip.mp4`).
- Look: the template's cream/orange/blue, Arial Black titles, Calibri body; the rainbow (orb colours FFD60A → FF9F0A → FF375F → BF5AF2 → 0A84FF) only as one hairline above each title and small dots. Preview (PowerShell): `$pp = New-Object -ComObject PowerPoint.Application; $p = $pp.Presentations.Open("<pptx>", $true, $false, $false); $p.Export("<dir>", "PNG", 1600, 900); $p.Close()`. If the pptx is open in PowerPoint the save fails: write to a new name.
- Facts used (sources): WHO 2.2 billion vision impairment (fact sheet, Aug 2023); WebAIM Million 2025: 94.8% of home pages fail, 51 errors/page, 55.5% images lack alt, 79.1% low contrast; Census 2011: 2.68 crore with disability (~50 lakh seeing, ~54 lakh movement; **double-check these two sub-figures**); “81 clickable things” = counted by AccessNull on Amazon.in's first screen.

## Decisions and preferences (keep)
- No visible panels: the only UI is the frosted glass pill. Numbers hidden unless the user says “show numbers”.
- Video is a showcase ad, Apple style, mostly real screen footage on **popular** sites; no hack-day content in the video; Armaan's name only on the end card; easy words (no “ISRO”).
- PPT must not look AI-generated or basic: substance (real data, real run transcript, screenshots), subtle rainbow only.
- Ask Armaan to do logins / CAPTCHAs; never work around them. Spotify (DRM in automation) and Swiggy (location modal loop) were tried and dropped.
- Commits: no AI attribution trailers.
