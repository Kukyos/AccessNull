# Praneet's change log

Work on branch `bug-hunt`, started 30 Nov 2026 from `38619c4`. Newest status first; update this file with every item.

**Goal:** make Novella run properly on Linux and macOS, then find and fix bugs one at a time without breaking Windows.
**Not in scope:** packaging or a compiled build. It still runs from source with `npm start`; `scripts/pack.cjs` is untouched.

## Brownie 3: live status page (main, 2 Dec 2026) — live

`/status` on the site shows requests per minute, failed requests and error rate, average and P95 response time, and active devices, live, from real events the site (`src/lib/telemetry.ts`) and Novella (`browser/usage.js`) send. The maths is in `src/lib/metrics.ts` (tested). Until the table exists the page stays empty and event sends fail quietly.

**Pushed 2 Dec 2026:** `20261202120000_events.sql` applied to the live project with `supabase db push` (that was the only pending migration; `migration list` now matches local). A read with the public key returns 200 and the first real event was already there. Not yet checked by eye: `/status` updating live as you click around the site.

- No addresses, nothing typed, no account id: a random device id, an action name, a route or host, ok/status/ms. Novella skips private tabs and has Settings, Privacy, "Send usage counts". Privacy page updated.
- Anonymous insert is open (public key), so junk rows are possible; there's no retention yet.

## Product page (branch `product-page`, 2 Dec 2026)

Finished the site's UI: home rebuilt as a scroll story, every other page restyled. **Armaan: `browser/` and `extension/` are untouched; the site has a copy of `chibi.js` and `chibi.css` in `frontend/src/nova/` (changes listed at its top). Change her art in `browser/`, then copy again.**

- **Second pass, same day: colours, type and transitions** (reference: hipuku.dev; no text, art, font or logo taken, and the hex values are our own). Near-black with a fine grid, like the browser's Mono theme, and six flat colours, each with a deep ink of its own hue for text on it (`index.css`). Headlines start as a liquid sound wave and become words (`Goo.tsx`). Three sheets of the next page's colour are the page transition, replacing the ring. "What to ask" is tilted cards dealt onto the page. Nova gets a thin light edge, because her hair is dark. The notes below about the ring between pages and the light theme are history.
- **Phones (branch `mobile`):** pinned scenes no longer switch on or off when the address bar hides (only a new width rebuilds them); pinned colour fills the screen behind it. Steps and the side-by-side table have phone layouts, so a tap changes something you can see. Touch devices skip the liquid filter and Nova's glow (Safari skips the filter too), and hover effects need a mouse. On a phone the download page offers to send the link to a computer. Checked in Chromium emulation only: 5 phone sizes and a tablet, 7 pages each, touch swipes with the CPU slowed 4x. Not on a real phone, and not in Safari.
- **Linux and macOS downloads (branch `downloads`):** the download page has Windows, Linux and macOS tabs (your system first, linkable as `/download#linux`). No packaged build exists for the last two, so they get commands (archive or Git) and source links (`src/data/source.ts`). It now says every download, Windows included, needs the user's own keys file; the comparison says so too. **Armaan: `browser/scripts/fuses.cjs` looks for `electron.exe`, so cookie encryption isn't turned on when installing on Linux or macOS. Not fixed here: the page's Linux commands run it with the right path (works), and it warns Mac users.** Install, models, Electron and 4 test files were checked in a fresh copy on Arch, without opening the window. macOS and distributions other than Arch weren't tried.
- **WhatsApp section (branch `bookmyshow`):** "On WhatsApp" on the home page, between What to ask and Pricing (`Phone.tsx`, `public/whatsapp-nova.webp`). It shows a real chat, with the GitHub profile's contact details blurred in the file and a transcript for screen readers. It says the feature isn't in the release yet, the computer must be on, and the client is unofficial (the number may be banned); remove the release line when a build with it ships. Checked: 36 unit tests, build, headless Chromium at 1440, 1024, 390 and 320 px, motion on and off (320 px off only). Not checked: a real phone, a screen reader, the WhatsApp feature itself (claims come from the code and `SAFETY.md`). **Open:** the privacy page doesn't list WhatsApp (Meta) yet.
- **Motion** (GSAP and Lenis, new dependencies; influenced by opportunity.waltonfamilyfoundation.org, no assets or text taken): words lift out of masks, pieces of the browser drift at different depths, a window opens to fill the screen, figures draw as you scroll, tiles gather into the ring, the ring wipes between pages. Nova leans on the headline, acts out a request, and covers her eyes for passwords on the sign-in pages.
- **Accessibility:** an Animations switch (footer and menu) that follows the system's reduced-motion setting and is remembered. Off, every scene is a plain finished page. Pinned scenes also drop out in small or zoomed windows. Split text has a single plain string for screen readers. Wheel smoothing is mouse only.
- **Comparison:** four measured figures (price, download size, systems, share) and the side-by-side table. Every rival figure links to its source; three of the four figures don't favour us. Out-of-date claims corrected: Edge's Copilot Actions became Browse with Copilot (paid, US only), Opera's agent is now Opera Neon ($19.90), Chrome's auto browse covers the US and India, Smart Window is in France too.
- **Figures about the web:** WebAIM Million 2026 (95.9%, 56.1) and WHO (1 in 6).
- **Download page:** now v0.4.0-alpha, with the size and SHA-256 from the GitHub release.
- **Privacy page corrected** against `docs/SAFETY.md`: speech goes to ElevenLabs, not Speko; tab titles, notes and memories are sent with a request.
- **Checked** (again after the second pass) on the production build in headless Chromium: 28 unit tests; links, back and forward, interrupted navigation, sections, all comparison buttons, the switch, the menu, keyboard; axe with motion off on 10 pages (no violations); reflow at 320 px on 4 pages; Firefox and Edge recognised (by user agent).
- **Not checked:** real Firefox, Safari or phones, a screen reader, signing in for real (nothing in `lib/auth` or Supabase changed), Vercel.
- **Limits:** prices are in the currency the maker's page showed (Google's page gives rupees here). Microsoft's page also says agentic browsing is moving into Copilot Cowork. Download sizes are of packages compressed differently. Main script 221 KB gzipped.
- **For Armaan to decide:** Terms, Privacy and Refunds describe a paid Pro plan through Razorpay, while the home page says paid plans aren't decided. Contact says Team null is A M Armaan only.

## Everyday browsing (branch `speech-calibration`, 1 Dec 2026)

Five things Praneet reported. **Armaan: this touches `main.js`, `shell.js`, `shell.css`, both preloads, and the history, bookmarks and settings pages. New files: `keys.js`, `menus.js`, `loading.html/.css/.js`, `browsing.test.mjs`.**

- **Ctrl+click opened in the same tab.** The window-open handler ignored what kind of open it was. Ctrl+click and middle click now open a tab behind, beside the current one and in its group; with Shift, in front. Plain target=_blank links and popups still stay in the tab ("one journey, one tab"). Also on bookmarks, history and sidebar rows (middle click there used to open in front). Links out of a private tab stay private (the right-click "Open link in new tab" used to leak them into a normal tab), and a site can't open files or Novella's pages this way.
- **Right-click menu.** Links, pictures, video and audio, text boxes (with spelling), selections, pages and frames, tabs, bookmarks and the address box. "Save as…" asks where. No Nova, search or copy on password text; nothing is sent to Nova from a private tab. "Close other tabs" now keeps pinned tabs.
- **Loading indicators.** A ring in the tab, a bar under the toolbar (also while Nova thinks about a request), Reload becomes Stop, Esc stops.
- **Loading screen.** `loading.html` covers a tab with no web page yet, until the page's first paint. Between two web pages the old one stays up, as before. The startup splash is sent as soon as the frame is up, instead of after the first tab.
- **Shortcuts.** Most existed but died: closing or switching a tab left the keyboard on a view that was gone or hidden. The page in front now takes it, except when the toolbar, tab strip or a question has it on purpose. New ones are in Settings, Keyboard. Ctrl+S, P, U, G and F3 go to the page first. Ctrl+Alt (AltGr) no longer triggers shortcuts; non-Latin keyboards work by key place.
- **Checked:** `browsing.test.mjs` (new); the real app in a hidden window with a throwaway profile (loading, stopping, failed pages, links, private links, shortcuts, focus, menus, Save as…, bookmarks); older suites pass except `platform.test.mjs` (the `agent.js` characters, see below).
- **Not checked:** real mouse and keyboard (a hidden window gets no page input: clicks were scripted, focus calls were watched, the Ctrl+S/P/U/G handler was called directly; "the page keeps Ctrl+U" passed whenever the press reached the page, about half the runs), how the menus look on screen, the loading screen against real sites, Windows, macOS.
- **Limits:** Ctrl+S, P, U, G do nothing while the keyboard is inside an iframe. Ctrl+N opens a tab: Novella has one window.

## Voice Lab (branch `speech-calibration`, started 1 Dec 2026)

`voice-lab/` measures and tunes Nova's hearing without opening Novella: record people once, replay the recordings through the pipeline, score it. Nova's code is unchanged.

- **Built (milestone 1):** recorder page, consent and deletion, today's pipeline as the baseline (the detector, wake gate and Voice ID are cut out of `shell.js` and `main.js`, not retyped, so moving that code breaks the lab on purpose), scorer, mixer, Scribe client with a cache, baseline report.
- **Confirmed on synthetic sound (tones, stand-in for Voice ID):** if the user speaks first, a bystander who follows gets through; if a bystander speaks first, the user is dropped; a 0.7 s pause splits a sentence. How often this happens with real people isn't known yet.
- **Checked:** `node lab.test.mjs` (84 checks, includes the real speech models); 12 deliberate breaks, all caught after one missing test was added; the page in headless Chromium with a fake microphone; one Scribe call with a bundled sample wav (6.6 s).
- **Not checked:** a real microphone or real people. The baseline leaves out Nova's own voice playing, barge-in, and confirmations; it assumes the brain works 3 s per command and the socket opens in 0.4 s.
- **Recordings** are in `voice-lab/data`, git-ignored. Everyone audible must have agreed, including to ElevenLabs.
- **Use:** `cd voice-lab && node server.mjs`, then http://localhost:8799: the two-minute calibration. The first time on a new computer, `bash fetch.sh`. The many-speaker recorder is at `/many`, with `node report.mjs` for its scores.
- **Simple calibration (milestone 2):** one person, 16 short steps: a quiet room, 14 lines, and 20 s of a video on a phone as background. It makes a voiceprint, measures loudness, noise and pauses, then tries settings for a new pipeline (`pipeline.mjs`: Silero VAD, Voice ID repeated while someone talks). The result is tested on lines and background the tuning didn't use, beside Nova today. A live page shows what it accepts. The result stays in `voice-lab/data/calibration`.
- **First real run (Praneet) failed: 15 of 16 lines missed.** Each take began with about 0.6 s of microphone switch-on noise, which the lab labelled as speech; that spoiled the voiceprint, the noise level and the score. A hard 8% leak limit then pushed the threshold to 0.75. Fixed: the recorder waits for the microphone, old takes are trimmed, speech is found by Silero, the hard limit is gone, the threshold starts above the background's score and is capped by the user's own, short words get an allowance, the pause follows the pipeline's detector.
- **Same recordings after the fixes:** missed 0 of 16 (Nova + Voice ID: 11), split 0, other voices let in 9.8 of 33.4 s (Nova with Voice ID off: 24.6; on: 0.3). **These test lines were looked at while fixing, so they no longer count as unseen: a fresh recording is the real test.** Scenes are mixed, speech is labelled by the same detector the new pipeline uses (which favours it), and 17.6 s of sound nobody's voice was labelled in was sent too (pauses before the sentence ends).
- **Sample voices:** missed 1 of 16 (Nova + Voice ID: 7), other voice let in 7.6 of 51.2 s (3.9).
- **Checked:** 117 checks in `lab.test.mjs`; the full page, live view and deletion in headless Chromium with a fake microphone. **Not checked:** word accuracy of the new pipeline, the wake word inside it.
- **To look at in Nova (not changed):** the switch-on noise reaches Nova's microphone too, and enrolment may depend on the order of the takes: on sample audio, 3 of 6 orders failed.
- **Second real run (fresh recordings, no changes after seeing them):** missed 0 of 16 (Nova + Voice ID: 15), split 2 (Nova with Voice ID off: 4), other voices let in 4.3 of 37.5 s (off: 18.8; on: 1.4). Waits 0.9 s after the user stops (Nova: 0.6).
- **In Novella now (milestone 4, asked for by Praneet on 1 Dec):** Settings, Nova, Calibrated hearing, or `nova://calibrate`. Off until someone calibrates; see ARCHITECTURE "Calibrated hearing". The pipeline, tuner and scorer moved from `voice-lab/` to `browser/` and the lab imports them; on the real recordings every number is identical before and after the move. Running from source, the page can also use the lab's saved result. **Armaan: this touches `main.js`, `shell.js`, `shell-preload.cjs`, `pages/`, `pack.cjs`, `package.json` and `extension/background.js`. Run `npm run fetch-model` again for the new model (0.6 MB).** `pack.cjs` was edited to copy that model but no build was made.
- **Checked in the real app** (hidden window, throwaway profile, fake mic, stand-in for ElevenLabs): two voices taking turns, today sends both and calibrated sends only the user's; the wake word, then the user's sentence; the whole calibration page; a poor result isn't switched on; a broken one falls back; spoken commands; the Voice Lab button; normal quit and restart. `hearing.test.mjs` (68), `lab.test.mjs` (117), and the older suites pass, except `platform.test.mjs` (the `agent.js` characters below).
- **Not checked in the app:** a real microphone, barge-in and Nova's own voice, real Scribe, Windows, macOS.
- **Found, not fixed: a name of two words kills Novella.** "Call yourself Lovely Child" makes the wake word library end the process (the `@` label in `wake.js` can't hold a space). The name is saved, so it may do it again at every start.
- **Limits:** it fits one person, room and microphone, so it can't set defaults for every user. The enrolment is in the same sitting as the test, which flatters the numbers.
- **Next:** Praneet records afresh; check the numbers and the live page. Porting to Nova waits for approval, and Armaan is told first.
- **Found, not fixed:** `extension/agent.js:687` (from 4a6d422) has two literal backspace characters where `\b` was meant, so "about to give up" never matches and that path to the careful model doesn't run. `browser/platform.test.mjs` fails because of it.

## Status

| Item | What | State |
|---|---|---|
| 1.1 | Settings never saved on Hyprland and similar desktops | Done on Linux |
| 1.2 | Unreadable settings or logins were overwritten | Done on Linux |
| 1.10 | Home page sized wrongly | Done on Linux |
| 1.3 | Extensions couldn't be installed on Linux | Done on Linux |
| 1.12 | Startup hung when Google Fonts was slow or unreachable (found on the way) | Done on Linux |
| 1.4 | Bookmark import only looked in Windows folders | Done on Linux |
| 1.13 | Welcome page blank, too wide, and it cancelled voice enrolment | Done on Linux |
| 1.5 | Window icon; macOS button space | Linux: buttons confirmed by Praneet. **Needs a Mac check** |
| 1.6, 1.7, 1.8 | macOS shortcuts, microphone permission, menu | Written. **Needs a Mac check** |
| 1.9, 1.11 | User agent per system; wording and setup doc | Done on Linux |
| Safety 1 to 4 | See "Safety fixes" | Done on Linux |
| Safety gaps, 5, 6, 7 | See "Data and privacy" | Done on Linux |
| 8 to 11 | See "Tasks" | Done (brain code, same on every system) |
| 12 to 16 | See "Everyday use". **12 was a wrong finding that hid a safety hole** | Done on Linux |
| Phase 3, area 1 | Tabs, groups, sidebar, find bar, themes: 11 bugs | Done on Linux |
| Next | Phase 3, area 2: Novella's own pages | To do |

Nothing has been run on **Windows or macOS** yet. Please check 1.1 to 1.4, 1.12, 1.13 and the safety fixes on Windows, because they change shared code. Committed on `bug-hunt` after each big milestone; not pushed.

## What changed

### 1.1 Settings never saved on some Linux desktops
- **Problem:** Electron chooses a keyring by desktop name. On Hyprland it chose none, so encryption was unavailable and every save threw an uncaught error.
- **Change:** `browser/platform.js` picks `gnome-libsecret` on Linux desktops Electron doesn't know. GNOME, KDE, XFCE and others, Windows and macOS keep Electron's own choice. A `--password-store` given by the user wins.
- With no keyring: no crash, nothing is stored in plaintext, and the user is told (`saveStore` in `browser/main.js`).
- **Checked:** saves encrypted, kept after a restart, no-keyring case.

### 1.2 Never overwrite what couldn't be read
- **Problem:** if decryption failed, settings (`main.js`) and saved logins (`vault.js`) loaded as empty, and the next save replaced the real file.
- **Change:** `browser/safefile.js`. An unreadable file is copied to `<name>.unreadable-<time>` before anything new is written, and writes go to a temporary file and are then renamed. A change made just before quitting is saved. The old plaintext settings file is deleted only after its contents are saved.
- **Checked:** unreadable file kept, existing file unchanged without a keyring, save on quit, plaintext move. `vault.js` uses the same helper but wasn't exercised with a real login.

### 1.10 Home page
- **Problem:** in short windows the tiles shrank to 12 px and the side column to 0 with no scrolling. "Change wallpaper" floated over the search box, suggestions and cards. A half-screen tile showed this too.
- **Change:** CSS only, in `browser/pages/start.html`. Short or narrow windows scroll, and the button has its own band at the bottom.
- **Checked:** 9 window sizes, side tabs, open panel and all four themes. 1440x900 looks the same as before. For `welcome.html` see 1.13. The page view always matched its slot, so `layout()` wasn't changed.

### 1.3 Installing extensions
- **Problem:** `extensions.js` ran Windows' `tar.exe`. Linux's `tar` can't read zips.
- **Change:** `browser/unzip.js` reads zips in-process on every system, with no new dependency. It refuses paths outside the folder, damaged files and oversized contents, and writes nothing if any entry is bad.
- **Checked:** real `.zip` and `.crx` packages installed, listed and one removed, with the download stubbed. Not tried with a real store download.
- **Note for Windows:** this replaces `tar.exe` there too.

### 1.12 Startup hang
- **Problem:** `main.js` waited for `shell.html` to finish loading, including Google Fonts. With the font servers unreachable the browser never opened a tab. The original code also hung at random: 2 of 10 launches.
- **Change:** fonts load without blocking in the 10 HTML files, and `main.js` continues at `dom-ready`.
- **Checked:** with fonts unreachable the app starts (the original doesn't). 20 of 20 normal launches start, fonts still apply, and home and welcome pages are unchanged. The random hang wasn't caught in the act, so fonts are its likely cause, not a proven one.
- **Remember:** Electron's `executeJavaScript` waits for loading to finish, so a page stuck loading still delays anything that uses it.

### 1.4 Importing bookmarks
- **Problem:** only `%LOCALAPPDATA%` was searched.
- **Change:** `bookmarkFiles` in `browser/platform.js` knows the Linux, macOS and Windows folders. On Linux and macOS, "Chrome" falls back to Chromium. Only the `Default` profile is read, as before.
- **Checked:** paths for all three systems by test; import in the app with a made-up Chromium profile.

### 1.13 Welcome page (reported by Praneet)
- **Blank page:** an unescaped apostrophe in `I'll` was a syntax error, so none of the page's script ran. Also in the original.
- **Too wide:** once it ran, every step after the first pushed "Next" off screen, at all sizes tested. CSS grid columns and rows can now shrink.
- **Voice enrolment:** the page redrew on every setting change, which reset enrolment to "Not set up". It now redraws only for choices it shows.
- **Checked:** 13 steps at 7 sizes, enrolment start, theme choice, finish. Real voice takes weren't recorded.
- `platform.test.mjs` now checks that every page's script parses.
- **Correction:** the earlier "welcome.html measured fine" was wrong. That check looped over zero steps on the blank page.

### 1.5 to 1.9 and 1.11
- `asPcKey` in `platform.js` turns Mac presses into the PC ones; on Windows and Linux it returns the press unchanged. Cmd is Ctrl, History is Cmd+Y, back is Cmd+[. Labels follow.
- macOS: microphone request with a message if refused, a small app menu, space for the window buttons on the left.
- Sites now get the real system in the user agent (Windows unchanged).
- **Checked:** shortcuts gave the same results as the original on Linux; the user agent was the only difference. Some check runs stopped halfway. Later explained: a web resource sometimes leaves the shell "loading", and the test's `executeJavaScript` waits for that. It happens on old and new code alike. With outside sites blocked, runs complete.

### Safety fixes (all reproduced on the original first)
1. **"Click number N"** placed an order without asking. It now uses `needsConfirm`: "no" does nothing, "yes" clicks.
2. **Key presses** typed into password and one-time-code boxes. `nova.keys` now checks the focused box before every character, and refuses if the page doesn't answer. Digits are refused inside frames (card forms), which also blocks digit shortcuts in embedded players. Number-pad names are covered.
3. **Enter and Space on a focused button** like "Place your order", and Enter or Space after Tab in one go, now ask. Unit-tested (`keyNeedsConfirm`), not run with the live planner.
4. **Removing an extension** called `.` or `../x` deleted folders outside. Only a folder directly inside the extensions folder can be deleted now.

Two gaps found while doing this, both reproduced first, now closed:
- **Letters in frames:** nothing is typed into an input box inside a frame (`frameTakesKeys`). Players' shortcuts and rich text editors in same-site frames still work. **Cross-site frames refuse every typing key**: test key presses never reached one, so that case is guarded but unproven.
- **`type` with `submit`** on a checkout or payment page asks first (`submitNeedsConfirm`). Search boxes don't. Run through the real `run()` loop with a stubbed planner.

### Data and privacy (5, 6, 7, all reproduced first)
- **5. Extensions folder:** test runs (`NOVA_QUIET` or `NOVA_DEBUG`) use `AccessNull-test/extensions`. Real installs stay where they were, because moving them changes their ids and loses their data. Side effect: with `NOVA_DEBUG` your real extensions aren't loaded.
- **6. Sign out:** cookies were grouped as `co.in`, so signing out of one site cleared all of them, and `google.com` also cleared `notgoogle.com`. `siteOf` in `platform.js` fixes both. It's a short list of country endings, not the full public suffix list.
- **7. Permission requests** from sandboxed frames threw and were never answered. They're refused now.

### Tasks (8 to 11, all reproduced first in `background.js`)
- **8.** Cancelling one background errand lost the next queued one. The next now starts.
- **9.** A request made right after "stop" stayed queued forever. It now runs.
- **10.** After "stop everything", timers vanished from the list but still went off. They now stay listed, and "cancel the timer" works. They still go off unless cancelled. **Say if "stop everything" should cancel them too.**
- **11.** Two requests heard at once could both run in front; the second now waits or goes to the background. A "stop" while a task was starting was ignored. A missing API key left the task "working" forever; it now ends as an error.
- `extension/tasks.test.mjs` is new: the real brain with a stubbed browser and planner.

### Everyday use (12 to 16)
- **12 was wrong.** The claim was that shipping addresses and postal codes were refused. They weren't. The secret pattern's two `\b` had been saved as invisible backspace characters, so **PIN boxes were never treated as secret and Nova could type into them**. Fixed: PIN, mPIN, atmPin, atm_pin and "PIN code" are refused; shipping, pincode, opinion and `autocomplete=postal-code` are not. **A postal box labelled "PIN code" as two words is now refused, unless the site marks it `postal-code`: decision needed.**
- The same corruption in `background.js` made repeating checks treat any answer starting "nothing new…" as no news only if a backspace followed it. Fixed, and `platform.test.mjs` now rejects control characters in source files.
- **13.** A blank popup no longer wipes the page. Sites that open a blank window and fill it later still don't work: they get no window.
- **14.** "Open downloads" and Nova's messages use the chosen folder. Spoken folder paths match whatever their case, and one phrase that could never match now does.
- **15.** Timers and reminders accept three, four, six to nine, forty, fifty, sixty and ninety. Long speech isn't cut off at 60 s (by reading: not listened to).
- **16.** Careful mode falls back to the planner's model instead of Sonnet.
- One run printed GPU "SharedImage" errors. 6 more runs, old and new, printed none.

**Test warning:** run `test.html` from a fresh port or browser profile. Chromium caches `content.js` and can report `ALL PASS` for an old file; that happened here. The committed versions were rerun uncached and do pass.

### Phase 3, area 1: tabs, groups, sidebar, find bar, themes (reproduced first unless noted)
1. **"Stop reading notifications" erased the user's notes:** both used the storage key `notes`. Note text is now `noteText`, and old text moves over at start. Text that was already overwritten can't be recovered.
2. **With no API key** the settings page never opened and a cover stayed over the window: `openSheet('settings')` looked for a sheet that no longer exists.
3. "Add a site" on the start page did nothing, because Electron has no `prompt()`. Same call in "New folder" on the bookmarks page (fixed the same way, not run). Both use the new `askText` in `common.js`.
4. "Add to the sidebar" removed WhatsApp and YouTube Music, and added duplicates.
5. Keyboard focus was lost whenever the tab strip redrew.
6. Enter on a tab's close button also switched to that tab.
7. Space didn't select a tab.
8. The first Ctrl+Shift+B did nothing. The shell, settings and welcome pages disagreed on the default; it's "Always" everywhere now, as the shell already showed.
9. The find bar kept the old tab's count after switching. It now closes with its tab.
10. A note typed less than 0.4 s before closing the panel was lost.
11. The errands and downloads panels redrew under a keyboard user every few seconds (by reading, not tested).

Suspected but not reproduced: a quick panel switch showing the wrong panel. A small guard was added anyway.

### Second search, group A: safety (all 9 fixed)
- **A1.** Element numbers sent as text skipped the gate. `parseDecision` makes them numbers, and `run()` refuses elements that aren't in the list.
- **A2.** "I'm not sure" counted as yes. `yesNo` accepts only answers where every word belongs in a yes. Anything unclear is asked again; anything that refuses or hesitates is a no.
- **A3.** More English labels, joined words ("BuyNow"), and Hindi, Tamil, Kannada and Telugu word stems. The stems were chosen without a native speaker: **please check them.** "Reply", "Share", "Accept", "I agree", "Block", "Unfollow" and "Log out" are still not asked about.
- **A4.** A "Continue", "Next" or "Go" marked risky on a checkout page asks.
- **A5.** Enter in a message, comment, reply or post box asks. It goes by the box's label, so an unlabelled box isn't covered.
- **A6.** The planner can open only `http(s)` and `nova://` addresses.
- **A7.** Only files Novella ships get the microphone without asking.
- **A8.** A confirmed click carries its label, and the page refuses if the element has changed.
- **A9.** Site notifications are read out only for sites allowed to send them.
- **Checked:** `extension/gate.test.mjs` (new) runs the real loop. Each of its fixes was broken on purpose and the tests noticed. A7, A8, A9 and the shell's own microphone were checked in the app. Not tried with the live planner.

### Second search, groups B and C: lost data, privacy, voice (all fixed)
- **B1.** Forgetting `x.com` also deleted `netflix.com`. Only the exact site, one under it, or its name is matched.
- **B2.** "Forget that I like tea" deleted every memory with "like". Every word must match.
- **B3.** Removing a bookmark or extension that fits several now lists them and removes none. Reinstalling an extension replaces only its own folder.
- **B4 and D6.** Private tabs' downloads stay out of the list (Nova's task pill still names them). Two same-named downloads no longer share a file. Downloads cut off by a restart show as failed (by reading).
- **B5.** Turning the mic off while it was starting left it on; starting it twice opened two.
- **B6.** "Forget everything" also clears the name and downloads list, and says notes and bookmarks stay. Run in the app.
- **B7.** Deleting a history line works on the current list. Run in the app.
- **C1.** A language change or quick reopening no longer leaks speech connections.
- **C2.** In the standalone extension, "stop" drops waiting lines, and the system voice follows the speed setting.
- **C3.** 20 s of sound without a break ends the utterance and is taken as the room's noise. Someone talking 20 s without any pause is cut there too.
- **C4.** The transcript drawer closes after 20 s if words are never finished.
- **Checked:** `browser/parts.test.mjs` (new) with Electron, the network and the microphone stubbed. It failed 28 checks on the old code, and fixes were broken on purpose to prove it notices. After groups B to D the app was run once: same as the baseline on all 31 lines, and the mic turns on and off properly, with a fake microphone. No real microphone or speech service was used.

### Second search, group D: wrong behaviour (fixed)
- **D1.** "Cancel my Amazon order" and "quiet cafes near me" were taken as stop. "Stop", "shut up" and "ruko" still stop her whatever follows. After cancel, abort, quiet, bas, enough, silence or hush, every other word must belong to a stop. So "cancel my order" is now a request, while "cancel the order" still stops.
- **D2.** "The giant panda" restyled the page, and "show my account on Amazon" opened Nova's dashboard.
- **D3.** "Plan a for today" lost its ending, and "double a battery" became "a a battery". "X for word" counts as spelling only when the word starts with that letter.
- **D4.** "Click close" finds ×. "Buy" still matches "Purchase history" if nothing better is on the page; the gate asks first.
- **D5.** Settings shows Nova's avatar as off when it is off, and an empty start address isn't saved as `https://` (the avatar was run in the app, the address wasn't).
- **Checked:** `extension/test.mjs`; 25 checks failed before.

### Third search: page reading, accessibility, errands (reproduced on the old code unless marked)
**Privacy and safety**
1. **Card numbers, CVV, OTP and UPI PIN were sent to the AI** when a site named the box only in its visible label. `isSecret` now reads the label too, and treats codes split over 4 or more one-letter boxes as secret. "Pin code", "Full name" and "Gift card message" are still readable.
2. **A question took the keyboard with Yes focused**, so an Enter already being typed approved it. The question itself takes the focus now; Tab reaches Yes, then No, and Yes ignores the first 0.8 s. Afterwards the keyboard returns to the page. The extension's pill got the same (not run).
3. The question was cut off on one line, so an amount could be hidden. It wraps, and the drawer grows.
4. Typing with Enter submitted twice on pages that handle Enter themselves.

**Page reading**
5. Fixed-position dialogs weren't read; the page behind was.
6. Clicking a disabled button, or typing words in a date or number box, was reported as done.
7. "Tick this" unticked drawn checkboxes that were already ticked.
8. An action the page didn't answer crashed the task.

**Accessibility**
9. Screen readers were given the task list again every second, and (by reading) every partial word heard.
10. Enter on a pill's fold button or a history line's delete button did something else.
11. Mono showed Neon's drawer and pills. Classic's red text was too faint (3.5:1).
12. By reading: names for four settings controls, a focus ring on the start page's box, and focus returning after a style sheet closes.

**Errands and timers**
13. Two questions at the same moment lost one forever.
14. A reminder more than 24 days ahead went off at once.
15. Closing an errand's tab made Nova apologise aloud. It ends quietly.
16. By reading: after "stop", a question waiting its turn was still asked.

**Known limits, not fixed:** elements in shadow DOM and iframes aren't seen (shown by test). `look` sends a screenshot to the vision model, including anything visible in card or OTP boxes.
**Checked:** `extension/reading.test.html` (new; 11 of 15 fail on the old code), headless pages for the drawer, pills and history, stubs for errands, and one app run: same as the baseline, and the question drawer works by keyboard. No real screen reader was used.

### Product page (branch `product-page`, 1 Dec 2026)
- `site/` renamed to `product-page/`, page contents unchanged. References updated in `CLAUDE.md`, `README.md`, `docs/ROUND2_SETUP.md` and `docs/team/NOTES.md`.
- Stack: React + Tailwind, Supabase (backend and database), Vercel (hosting).
- **Not checked:** the Vercel project's Root Directory setting. If it is `site`, it must become `product-page/frontend` before this reaches `main`.
- Split into `frontend/` (the existing pages and `vercel.json`) and `backend/` (Supabase).
- Supabase initialised in `product-page/backend/supabase/` and linked to the project `NovellaUsers`. **Checked:** the CLI connects to the remote database; no migrations yet, and Postgres is 17 on both sides. The link is per machine: teammates must log in and run `supabase link` themselves.

- Built the site in `product-page/frontend/` (Vite, React, TypeScript, Tailwind v4, Classic theme): home (hero, comparison, features, pricing placeholder), download, accounts, and the four legal pages ported at the same URLs and renamed Novella. The old static files are removed.
- Comparison: the visitor's browser is detected in the page and shown first; scrolling goes through the others. Rival cells need an official source, else "Not compared". Small windows and reduced motion get a plain list. Novella sends a Chrome UA, so it isn't recognised by name.
- `backend/supabase/migrations/20261201070000_profiles.sql`: `profiles` with row level security and a sign-up trigger. Pushed to the live NovellaUsers project on 1 Dec 2026, at Praneet's request.
- **Checked:** 28 unit tests, type check and build; 13 routes in headless Chromium with no page errors or sideways scroll; scroll order and keyboard buttons; keys in `.env.local` reach the right project.
- **Checked on a local Supabase (18 checks, production build, default service versions):** sign-up with email confirmation, login, reset, sign-out, name editing, the sign-up trigger, safe redirects, and that one user can't read or change another's row. A linked folder can't start local Supabase yet (`postgrest v17.1` isn't in the registries): run it from an unlinked copy.
- Google sign-in works on the live project: one account was made with it.
- **Not checked:** email accounts on the live project; real email; Vercel; real Firefox, Safari or a screen reader.
- **Open:** Terms, Refunds and Privacy still mention Pro, pricing doesn't. Contact has no email. Mozilla's support page was read through search, not directly.

- `20261201082400_account_details.sql`: `profiles` gains email (a read-only copy), date of birth, country, language; `subscriptions` and `plans` (only Free alpha) hold the plan, which users can read but never change. Pushed to the live project on 1 Dec 2026 at Praneet's request, with the existing account filled in; the account page and privacy page match it. **Checked locally:** upgrading an existing account, 26 new checks, and the earlier 18 again.

- **Deployed 1 Dec 2026:** https://novella-red.vercel.app (new Vercel project `novella`; the old `access-null` one is deleted). **Checked live:** 13 routes at two widths in headless Chromium (no page errors, no sideways scroll), outside links, both Supabase settings in the bundle, no secret keys found in it, the Google button reaches Google.
- **Open, blocks sign-in:** Supabase's allowed addresses don't include the live site, so Google and email links go back to localhost. Set in the dashboard, Authentication, URL Configuration. **Not checked live:** a real sign-in, sign-up or email.
- **Open:** the download page offers v0.3.0-alpha; the current tester build is v0.4.0-alpha.
- `ws` in `browser/` went from 8.18.0 to ^8.23.1 (Praneet's `82e7f05`, merged). **Armaan: run `npm install` in `browser/`.** Checked: browser and extension suites, a local connection; not checked: live ElevenLabs.

### Behaving like a normal browser (branch `brownie-1`, 1 Dec 2026)
**Known before this work:** `platform.test.mjs` fails on two stray backspace characters in `agent.js` line 702; `tasks.test.mjs` fails its `plain` and `b9` cases. Neither was touched.

- **Address bar.** An address opens, anything else is searched with the engine in Settings (Google by default). Nothing typed there reaches Nova. Suggestions come from this computer's history and bookmarks only; a private tab shows no history. Esc restores the address, Alt+Enter opens a new tab, Ctrl+Enter adds .com, and unfinished text stays with its tab. New tabs put the cursor there.
- **Typing to Nova** moved to a box in her sidebar panel (her caption opens it). The start page's box is still hers.
- Loading a page no longer takes the keyboard (`focusOnNavigation: false`).
- **Checked:** `omnibox.test.mjs` (new), and see below.
- **Links and pop-ups.** `target=_blank` opens a tab in front and the old page stays. A pop-up is a tab that keeps `window.opener`, so sign-in can report back; it closes itself and returns there. Pop-ups nobody pressed for are kept back, with a button in the address box. Nova's own clicks on links, and errand tabs, stay in their tab as before. Electron's `window.close()` closed all of Novella; now it closes only the tab.
- **Unsaved work.** Closing a tab or the window, reloading and leaving ask first; by voice Nova asks. Closing during a download asks too.
- **Logins and prompt().** Basic and proxy logins get a sheet; nothing typed there reaches Nova, the store or the log. `prompt()` works.
- **Permissions.** Saved answers never matched (a trailing slash); fixed. Microphone and camera are remembered apart. Clipboard reading, pointer lock and links to other apps ask. Screen sharing has a picker (the system's on Wayland and macOS).
- **Errors.** A crashed page shows an error page with Reload; a hung one can be stopped. Back no longer loops into a failed page.
- **Keys and full screen.** Ctrl+K, Ctrl+E, Ctrl+O, Ctrl+Shift+Delete, the mouse's Back and Forward. A video's full screen no longer undoes F11 and ends when the tab changes.
- **Private tabs.** Closing the last one clears its cookies, storage, cache and logins; its zoom isn't saved.
- **Load.** Every tab is restored, asleep until looked at. Hidden pages are slowed unless Nova, sound or a call needs them. A sleeping tab keeps its Back history, and one with typed text stays awake.
- **DRM: not fixed.** Electron has no Widevine. The known film and music sites get a notice. castLabs' build would be needed (Praneet and Armaan to decide).
- `background.js` and `agent.js`: one line each, so "close this tab" says so when the user chose to keep it.
- **Checked in the real app** (throwaway profile, no AI): 23 + 36 + 29 checks, including a 1 GB download and 30 tabs. Unit suites as before this work. PDF and F12 already worked.
- **Not checked:** real Google sign-in, Meet, the screen picker, printing, YouTube, drag and drop, uploads, rich paste, PDF search and save, mouse side buttons, the DRM notice, the stop-the-page box, opening other apps, the voice question on closing, Hindi input, a screen reader, the one-hour run, Windows, macOS. Memory with 30 tabs: about 5.9 GB as Electron counts it (shared memory counted many times).
- **Known limits:** a refused screen share reaches the page as AbortError; tabs opened in the background and never looked at don't go to sleep; the engine can crash at a forced exit with a pop-up open.

### Safety and privacy policy (branch `safety`, 1 Dec 2026)
Praneet's decisions: `exec` stays but always asks; "just do what I say" quietens small things only; private tabs are off until asked. Policy, limits and the list for later: `docs/SAFETY.md`.
- **`extension/rules.js` (new):** the gate moved out of `agent.js`, with four levels. `agent.js` re-exports it; `siteOf` moved there too.
- **Found and fixed:** `exec` ran without asking, and its blocklist lets `child_process` through (run in Node, not in the app); `remember` and voice ID/wake/log settings could be changed by a steered model; private data could leave in an address or a form; "just do what I say" silenced payments, installs and logins; Reply, Share, Allow, Change password and others didn't ask; private tabs were read by the AI, by a saved look even on load, and their titles went out with any task.
- **Found while testing, fixed:** an address typed into a search box came back as "a link on the page" and was then free.
- **For Armaan:** restyling and chibi dances now ask each time, because they use `exec`. Reading a private tab uses the computer's voice until it is allowed.
- **Checked:** gate, tasks and parts tests extended; protections broken on purpose one at a time (51), in copies.
- **Already failing before this work:** `tasks.test.mjs` `plain` and `b9`, the same on every run. Not looked into; the output is unchanged.
- **Not checked:** live AI and voice, Windows, macOS, a screen reader, whether a Linux computer has a system voice, how often the new questions come up in real use.

### README by hand (branch `safety`, 1 Dec 2026)
- **`readme.sh` (new):** on main after pulling, `./readme.sh` gives Haiku the README and everything committed since it was last changed, and edits only `README.md`, for you to review. No secret: it uses your own Claude login. `./readme.sh <commit>` goes further back. It refuses made-up links and warns about removed headings, commands and links.
- The README action (`readme.yml`) now has its secret. Its first run with it failed, most likely a wrong token; the log hid the reason, so the step now prints Claude's error. Checked by running that step here with fake tokens, not yet on GitHub.
- `docs/PROBLEM_STATEMENT.md` (new): the track's problem statement, as Praneet gave it. The action reads it; there was none before.
- **Checked** in throwaway clones: a real update after merging `safety` into main, a trivial fix (no change), nothing new, uncommitted README, bad commit, Claude failing or answering rubbish, a dropped section, key masking, running from a subfolder.
- **Not checked:** Windows (Git Bash), macOS. Its wording isn't fact-checked: one large run dropped `spekoKey`, which the code still uses.

### Marketplace skills (branch `skills`, 2 Dec 2026)
Tracks 1, 3 and 4 as features of Novella. Built and committed one step at a time.

**Step 0, the marketplace.** `nova://skills` has shelves, a search box, what each skill can see, and Add / Take away. A taken-away skill is out of Nova's prompt and can't be loaded, and its automations stop. `SKILL.md` headers gained `category:`, `sees:` and `needs:`.
- **Found and fixed:** `pack.cjs` didn't copy `browser/skills`, so a packaged build has no built-in skills. Not checked: no build was made.

**Steps 1 to 7, seven skills.** Four new fixed actions (`tour`, `quiz`, `book`, `app`), so none of them needs `exec`.
- **My spending, Know yourself (T-3):** `browser/book.js` keeps entries in `me.bin` (encrypted, never in the settings). Plain phrases are understood by `extension/mine.js` with no AI. The total shows on the tab strip. `nova://me` has charts, trends, CSV and Apple Health import, export, erase, and a list of what the AI was given. The AI gets totals only, after a yes.
- **Website demo (replaced, see below), Teacher (T-4):** `extension/lessons.js`. Nova walks from word to word. Quiz questions need a sentence that is really on the page, and code does the marking. Wrong answers come back as cards. `nova://learn` has the skill passport.
- **Connected apps (T-1):** `browser/mcp.js`, an MCP client with sign-in (OAuth, PKCE). Only names that plainly look something up run without a yes (`appLevel` in `rules.js`). `nova://apps`.
- **Job ready (T-4), Morning briefing:** instructions on top of the same actions.
- **Found while testing, fixed:** the app crashed at startup (`move` used before it was defined; unit tests can't see that, so start the app after touching `main.js`); a quick "no" to the totals question was taken for her own echo, because the question had "no" in it; `exec` on a private page asked before being refused; "how much have I spent on food" opened Nova's own costs.
- **Checked:** new suites `mine`, `private`, `lessons` (extension) and `book`, `imports`, `mcp` (browser); every older suite as before (`tasks` `plain` and `b9` already failed). `private.test.mjs` looks for the user's values in every AI request, page message, stored value, task list and cloud-voice line. `node mcp.test.mjs live` connected to Kiwi, Jobicy, Hugging Face and DeepWiki. In the real app on Linux, throwaway profile: with no chip, tabs, "+" and chibi are exactly where they were; chips with 1, 8 and 40 tabs, four themes, side tabs; every new page; a live demo and quiz with Haiku.
- **Not checked:** signing in to Notion, Todoist, Swiggy, Zomato and the rest; a real bank statement or Apple Health export; job-ready, know-yourself and morning-briefing with live AI; speech; a screen reader; Windows, macOS. Protections were not broken on purpose this time.
- **Left out for time:** spoken nudges, Fitbit/Google and Samsung formats.
- **Known limits:** a Linux computer with no system voice (this one) shows the numbers but can't say them, unless "Nova's" is chosen on `nova://me`, which sends them to ElevenLabs. Spoken amounts reach the speech service; typed ones don't. Teacher can't read PDFs or videos. With 40 tabs the "+" is off the strip, as before. Swiggy and Zomato may refuse apps they haven't approved.

**Website demo replaced by a demo of Novella** (Praneet's decision). "Show me a demo of Novella", "a quick demo", or one part ("show off your themes"). `extension/showcase.js` is a script, with no AI and no network, that really uses the browser: themes, wallpapers, a designed look, side tabs, outfits, dance, voices, groups, private tabs, pointing, reading aloud, page looks, forms, errands, the question before paying, spending chips, a quiz, skills, apps, and a wall of the rest. About 4 and a half minutes.
- It opens only `nova://demo`, the start page, skills and an empty private tab, and uses sample numbers, so nothing of the user's is on screen. (The start page does show their sites and recent pages: check it before showing it to people.)
- Settings are written down first (`demoRestore`) and put back at the end, after a stop, or at the next start after a crash. What the user changes meanwhile stays.
- **Checked:** `showcase.test.mjs` (stopped at every line, parts that fail, crash, yes to Pay presses nothing). In the real app on Linux: the whole demo, the answer to the quiz, stop, and one part through live Haiku. Theme, colour and tabs were the same before and after.
- **Not checked:** with her real voice, a screen reader, Windows, macOS.

**The user's own skills** (asked for by Praneet). Skills can be taught by voice, or written, changed and deleted by hand: Create, Edit and Delete on `nova://skills`, and the form on `nova://skill`.
- **Found and fixed:** "learn how to do X: open…, tell me…" made Nova do X and save nothing (seen with live Haiku), so teaching now loads `make-a-skill` from code. "Remember how to…" and "forget the coffee skill" went to her memories. After a change she still had the old version in front of her and saved it over and over. The question before saving left out the instructions. Deleting a skill left its automations running. "Every weekday" was promised but didn't exist. Skills she made didn't say what they can see.
- **Safety:** see `docs/SAFETY.md`. The form is on a sealed page because the AI can click on `nova://skills`, so a Save button there would have been a way round the spoken yes. Errands can't change skills.
- **Checked:** new cases in `gate`, `tasks` (`skills`), `private` (`sealedskill`) and `parts`; every older suite as before (`tasks` `plain` and `b9` already failed). 21 protections and fixes broken on purpose, all noticed. Both pages in headless Chromium (36 checks). 10 spoken phrases through live Haiku. In the real app on Linux, throwaway profile: create, edit, delete, `exec` refused, taught by voice, forgotten by voice.
- **Not checked:** real speech in and out, languages other than English (`SKILL_SAID` is English only; others depend on the AI choosing the skill), a screen reader, leaving the form with unsaved changes by closing the tab, Windows, macOS.
- **Known limits:** single named days ("every Monday") aren't possible. A skill's name can't be changed after it is made, and needs English letters or numbers.

### Merging `skills` into main (2 Dec 2026)
Into main at `abd3668` (Armaan's Vivaldi import, hold Space to talk, Careful by default). One conflict in the text: `shell-preload.cjs`, both channels kept. Everything else merged by itself, but these clashed once running, and are fixed:
- **A question couldn't be answered by voice.** Her yes/no question puts the keyboard in the ticker, which had no hold-Space. Space on its Yes also pressed it. Now Space talks there too, and only Enter presses. **For Armaan:** this was in main as well.
- **Task pills froze** once the demo or "review my cards" had run: their task held a function, which can't be sent to the window that draws them. From `skills`.
- **Hold Space or hands-free** (`talk`) could be changed by the AI without asking. It is guarded now, like the name gate. Saying it yourself is still free.
- **The demo** told people to just speak. It says to hold the space bar when that is on, and its practice form gives the keyboard back, since Space in a text box types.
- **The prompt** told her to answer "quizzes"; it now says the site's own, not her `quiz` action.
- `SAFETY.md` now has the 30-minute unlock of saved logins, and that held-Space speech skips voice ID.
- **Checked:** every suite, plus `test.html` and `reading.test.html`; `tasks` `plain` and `b9` fail exactly as on main and on `skills` before. Each code fix in the extension and preload was broken on purpose and a test failed. Linux, real app, throwaway profile, no keys: every page, chips, Space in a page, the shell, a text box and the ticker, hands-free and back, the vault (locked, no, yes, lock), and the quick demo to the end with both answers.
- **Not checked:** live AI and voice, the Vivaldi import and Windows Hello (Windows only), a packaged build, macOS, a screen reader.
- **Already so, left alone:** with no `extension/keys.local.json` at all she hears nothing and says nothing about it (an empty `{}` is enough). `fuses.cjs` only knows `electron.exe`, so on Linux and macOS the cookie encryption switch isn't turned on (npm prints a warning).

**Second merge, the same night:** the user's own skills into main at `95873ea`. Three conflicts (`agent.js` prompt lines, this file, `SAFETY.md`), both sides kept. No new clash found. **Checked:** every suite, and in the real app on Linux with a scripted AI: the form, the shelf, a built-in can't be overwritten, another page can't save, and by voice: asked, no, yes, Space at the question. **Not checked:** a yes said during the read-out (no voice on this computer; from the code, it saves nothing).

### Local only (not in git)
- `extension/keys.local.json`: `smartModel` set to Haiku 5.5. Sonnet was used by Careful mode and by page cleanup. The backup and vision models are still GPT-4.1 mini.
- The Voice ID model was downloaded into `browser/models/speaker/`.

### Settings header (branch `main`, 2 Dec 2026)
- The sticky header (search and section chips) was see-through, so cards showed behind it on scroll. It used `--bg`, which the page themes don't define; it now uses `--bar`, the page colour, in every theme. Checked by reading the tokens for all four themes; not looked at in the running app.

### Skills button (branch `main`, 2 Dec 2026)
- The sidebar has a lightning-bolt button above Settings that opens `nova://skills`. In a short window the rail now scrolls, so its bottom buttons can be reached. Files: `browser/shell.html`, `shell.js`, `shell.css`. Checked in the real app on Linux, throwaway profile: the button shows, and a click opens the page.

### Accounts in Novella (branch `users`, 2 Dec 2026)
- **What:** the account made on the product site now signs in inside Novella, by email and password or Google (the computer's own browser plus a `127.0.0.1` return). Signed in, Nova and look settings, bookmarks and the profile follow the account to any computer. Optional; signed out, nothing changes. Details in ARCHITECTURE "Accounts".
- **Schema** (`product-page/backend/supabase/migrations/20261202090000_browser_sync.sql`): `profiles.accessibility` (optional, checked list), `user_settings` (one JSON blob per user, max 32 KB), `bookmarks` (tombstones for deletes), RLS on everything, `handle_new_user` also makes the settings row. `config.toml`: `http://127.0.0.1:*/**` added for the local stack only.
- **Browser:** new `browser/account.js` (+ `account.config.json`, public project address and publishable key), `pages/account.html` (sealed), a toolbar button, an Account section first in Settings, an optional Account step in the walkthrough, "Nova, open my account" (`isNovellaAccount`), `@supabase/supabase-js` added and included in `npm run pack`.
- **Product site:** "What helps you" checkboxes on `/account`, Download and Privacy text updated (privacy changelog 2 Dec).
- **Checked:** RLS and checks as two users in SQL on a local stack; `browser/account.test.mjs` (new, fake Supabase); a live run of `account.js` with real supabase-js against the local stack (two computers, merge, deletes, profile, another user sees nothing, restart, sign-out); one Electron run on a throwaway profile (voice opens the page, wrong and right password, toolbar button, Settings card, nothing in the settings file); `extension/private.test.mjs` with a new `sealedaccount` case; all browser and extension tests; product site `npm test` and `npm run build`.
- **Pushed 2 Dec 2026:** the migration is live on `NovellaUsers` (dry run first showed only this file; `migration list` matches; anonymous requests to the new tables are refused).
- **Not checked:** Google sign-in (needs the dashboard redirect URL); a sign-in against the hosted project; Windows, macOS, a packaged build, a screen reader.
- **To do by hand:** add `http://127.0.0.1:*/**` under Auth → URL configuration in the Supabase dashboard.
- **Local note:** the hosted project pins PostgREST v17.1, which no registry has; for the local stack, move `supabase/.temp/rest-version` aside while running `supabase start`, then put it back.

### Guardian asked on WhatsApp, not called (branch `main`, 2 Dec 2026)
- **What:** the guardian's second yes (pay, send, delete, book), the scam warning, and the yes to change or remove the guardian now go to the guardian's WhatsApp instead of a Speko phone call. They reply yes or no; `yesNo` decides. An unclear reply is asked once more; a no, no reply in 10 minutes, or Stop is a no. Only one guardian question is open at a time. The user's own phone calls (background questions, `call`) are unchanged.
- **Files:** `browser/whatsapp-worker.js` (sends to the guardian on `to: 'guardian'`; `fromNumber` passes on only the guardian's own one-to-one replies, as `guardian` messages, never to the brain), `browser/main.js` (`waAskGuardian`, `chrome.nova.phone` routes guardian there, `setGuardian` needs WhatsApp linked and says hello to a new guardian, `guardian-test`), `extension/agent.js` (wording, Stop ends the wait), `pages/settings.html` (text, "Test message"), `docs/SAFETY.md`.
- **Checked:** `whatsapp.test.mjs` (new `fromNumber` cases), a node run of `waAskGuardian` against a fake WhatsApp (yes, no, unclear then yes, unclear twice, timeout, Stop, two at once, unlinked), all browser and extension tests.
- **Not checked:** a real WhatsApp round trip with a guardian; the app itself (no Electron run).
- **Changed behaviour:** a guardian can only be set, changed or removed with WhatsApp linked. A guardian saved before this, with WhatsApp unlinked, can't be removed until WhatsApp is linked. Linked to the user's own WhatsApp, the guardian sees the messages come from the user's number.

### Personal data hidden from the AI (branch `security`, 2 Dec 2026)
- **What:** before a planner request leaves the computer, emails, phone numbers, UPI ids, PAN, card numbers (Luhn-checked) and Aadhaar numbers (Verhoeff-checked) become tokens like `<EMAIL_1>`. Tokens in the reply become real values again before Nova acts, so she still types and says the real thing. The plaintext `debug.log` and `transcripts/*.txt` are redacted one-way. Details in SAFETY "Personal data and the AI service".
- **Files:** new `extension/pii.js`; `extension/agent.js` (`decide`, `SYSTEM` line, remodel call); `browser/main.js` (log writers).
- **Checked:** `extension/test.mjs` ("pii ok", new), `extension/private.test.mjs` (new `pii` case, all others still pass), `node --check` on every extension file and `browser/main.js`.
- **Not checked:** a live Electron run with a real model (does it keep tokens intact when typing?); `test.html` (content.js unchanged).

## Open
- **Decisions:** two-word "PIN code" boxes; whether "stop everything" cancels timers; whether GPT-4.1 mini stays as backup and for screenshots.
- **Not tested:** Windows, macOS, live voice and AI, a real saved login, a real store install.
- **Next:** reading iframes and shadow DOM; a real screen reader; live voice and AI.

## How to check
- `cd browser && node platform.test.mjs`: keyring choice, safe files, unzip and bookmark paths, page scripts, keys, cookie sites, control characters (new; works on any system)
- `cd browser && node omnibox.test.mjs`: the address bar (new)
- `cd browser && node browsing.test.mjs`: shortcuts and right-click menus (new)
- `cd browser && node parts.test.mjs`: logins, memories, bookmarks, downloads, microphone, voice (new)
- `extension/reading.test.html` in a fresh browser profile must say `ALL PASS` (new)
- `cd extension && node gate.test.mjs`: the safety gate (new)
- `cd extension && node tasks.test.mjs`: tasks, queues, stop and timers (new)
- `cd extension && node test.mjs`, and `test.html` must say `ALL PASS`: all pass after 16
- The app was driven in throwaway profiles, never the real one
