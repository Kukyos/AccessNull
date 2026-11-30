# Praneet's change log

Work on branch `bug-hunt`, started 30 Nov 2026 from `38619c4`. Newest status first; update this file with every item.

**Goal:** make Novella run properly on Linux and macOS, then find and fix bugs one at a time without breaking Windows.
**Not in scope:** packaging or a compiled build. It still runs from source with `npm start`; `scripts/pack.cjs` is untouched.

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
| Next | Number 12 in "Found, not fixed yet" | To do |

Nothing has been run on **Windows or macOS** yet. Please check 1.1 to 1.4, 1.12, 1.13 and the safety fixes on Windows, because they change shared code. Committed on `bug-hunt` after each big milestone; not pushed.

## What changed

### 1.1 Settings never saved on some Linux desktops
- **Problem:** Electron chooses a keyring by desktop name. On Hyprland it chose none, so encryption was unavailable and every save threw an uncaught error.
- **Change:** `nova/platform.js` picks `gnome-libsecret` on Linux desktops Electron doesn't know. GNOME, KDE, XFCE and others, Windows and macOS keep Electron's own choice. A `--password-store` given by the user wins.
- With no keyring: no crash, nothing is stored in plaintext, and the user is told (`saveStore` in `nova/main.js`).
- **Checked:** saves encrypted, kept after a restart, no-keyring case.

### 1.2 Never overwrite what couldn't be read
- **Problem:** if decryption failed, settings (`main.js`) and saved logins (`vault.js`) loaded as empty, and the next save replaced the real file.
- **Change:** `nova/safefile.js`. An unreadable file is copied to `<name>.unreadable-<time>` before anything new is written, and writes go to a temporary file and are then renamed. A change made just before quitting is saved. The old plaintext settings file is deleted only after its contents are saved.
- **Checked:** unreadable file kept, existing file unchanged without a keyring, save on quit, plaintext move. `vault.js` uses the same helper but wasn't exercised with a real login.

### 1.10 Home page
- **Problem:** in short windows the tiles shrank to 12 px and the side column to 0 with no scrolling. "Change wallpaper" floated over the search box, suggestions and cards. A half-screen tile showed this too.
- **Change:** CSS only, in `nova/pages/start.html`. Short or narrow windows scroll, and the button has its own band at the bottom.
- **Checked:** 9 window sizes, side tabs, open panel and all four themes. 1440x900 looks the same as before. For `welcome.html` see 1.13. The page view always matched its slot, so `layout()` wasn't changed.

### 1.3 Installing extensions
- **Problem:** `extensions.js` ran Windows' `tar.exe`. Linux's `tar` can't read zips.
- **Change:** `nova/unzip.js` reads zips in-process on every system, with no new dependency. It refuses paths outside the folder, damaged files and oversized contents, and writes nothing if any entry is bad.
- **Checked:** real `.zip` and `.crx` packages installed, listed and one removed, with the download stubbed. Not tried with a real store download.
- **Note for Windows:** this replaces `tar.exe` there too.

### 1.12 Startup hang
- **Problem:** `main.js` waited for `shell.html` to finish loading, including Google Fonts. With the font servers unreachable the browser never opened a tab. The original code also hung at random: 2 of 10 launches.
- **Change:** fonts load without blocking in the 10 HTML files, and `main.js` continues at `dom-ready`.
- **Checked:** with fonts unreachable the app starts (the original doesn't). 20 of 20 normal launches start, fonts still apply, and home and welcome pages are unchanged. The random hang wasn't caught in the act, so fonts are its likely cause, not a proven one.
- **Remember:** Electron's `executeJavaScript` waits for loading to finish, so a page stuck loading still delays anything that uses it.

### 1.4 Importing bookmarks
- **Problem:** only `%LOCALAPPDATA%` was searched.
- **Change:** `bookmarkFiles` in `nova/platform.js` knows the Linux, macOS and Windows folders. On Linux and macOS, "Chrome" falls back to Chromium. Only the `Default` profile is read, as before.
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
- **Checked:** shortcuts gave the same results as the original on Linux; the user agent was the only difference. One run of the check stopped halfway for an unknown reason and didn't recur in 6 more.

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

### Local only (not in git)
- `extension/keys.local.json`: `smartModel` set to Haiku 5.5. Sonnet was used by Careful mode and by page cleanup. The backup and vision models are still GPT-4.1 mini.
- The Voice ID model was downloaded into `nova/models/speaker/`.

## Found, not fixed yet
Found by reading the code; each gets reproduced before it's fixed. Worst first.

12. "shipping" contains "pin", so shipping address boxes are refused as secrets. **`pincode` is refused too: decision needed.**
13. `window.open('about:blank')` replaces the user's page.
14. "Open downloads" ignores a custom folder.
15. Timers don't accept "three"; long speech is cut at 60 s.
16. Careful mode has a hardcoded Sonnet fallback (`background.js`).

Numbers follow the plan; 1 to 11 are done.

## How to check
- `cd nova && node platform.test.mjs`: keyring choice, safe files, unzip and bookmark paths, page scripts, keys (new; works on any system)
- `cd extension && node tasks.test.mjs`: tasks, queues, stop and timers (new)
- `cd extension && node test.mjs`, and `test.html` must say `ALL PASS`: both pass after the safety fixes
- The app was driven in throwaway profiles, never the real one
