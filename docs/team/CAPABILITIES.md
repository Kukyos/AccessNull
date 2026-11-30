# Capability dictionary: what Nova has done, perfectly

This is a record of what is really possible. An entry goes in only when the task worked end to end with no help: either **Armaan saw it work** (✅ Armaan), or **an automated run of the real browser passed** (🧪 test, with the test name). No "it should work".

When something breaks later, move it down to **Regressed**. Don't delete it.

## Seen working by Armaan
| # | Said to Nova | What she did | Proof |
|---|---|---|---|
| 1 | "Open Wikipedia for Chennai" | Opened the Chennai article on Wikipedia | ✅ Armaan |
| 2 | "Open YouTube and play me a Hindi song" | Opened YouTube, picked a Hindi song and played it | ✅ Armaan |

## Passed in automated runs of the real browser (29 Nov 2026)
Tests live in `video/tools/recorder/`. They run the real AccessNull with real sites and the real planner.

| Said to Nova | Proof |
|---|---|
| "Find Marina Beach on this page": reads the sentence it is in | 🧪 `nova-features-test` |
| "Open a new tab" / "close this tab" | 🧪 `nova-features-test` |
| "Reopen the tab I closed" | 🧪 `nova-features-test` |
| "Open a private tab" | 🧪 `nova-features-test` |
| "Mute the other tabs" / "unmute all tabs" | 🧪 `nova-features-test` |
| "Set a timer for 5 seconds": speaks when it ends | 🧪 `nova-features-test` |
| A site asks for notifications: Nova asks the user; "yes" allows it; later notifications are read out | 🧪 `nova-features-test` |
| "What was the Wikipedia page I visited about Chennai? Search my history" | 🧪 `nova-features-test` |
| A background errand and a foreground task at the same time; both answer | 🧪 `nova-features-test`, `nova-race-test` |
| While a video plays: a background errand; the video keeps playing and ducks under her voice; "switch to it" / "switch back" | 🧪 `nova-bg-test` |
| "Stop the video" pauses it | 🧪 `nova-bg-test` |
| A background errand reaching "Place your order" stops and asks, naming its task; "no" orders nothing | 🧪 `nova-gate-test` |
| Talk without her name is ignored and not written down; "Nova, …" acts; "stop" works without her name | 🧪 `nova-wake-test` |

## Passed in automated runs of the real browser (30 Nov 2026)
| Said to Nova | Proof |
|---|---|
| "Install uBlock Origin": finds that the Store no longer offers it, gets the developer's GitHub release, asks once, installs it; it is still on after a restart | 🧪 `nova-extension-test` |
| "Remove uBlock Origin": asks, removes it | 🧪 `nova-extension-test` |
| After the user signs in themselves: "Should I save your login for this site?"; "yes" saves it (encrypted) | 🧪 `nova-vault-test` |
| "Sign me in": asks, fills the saved login, signs in; "no" fills nothing; another origin gets nothing; the username and password never reach the transcript, storage or logs | 🧪 `nova-vault-test` |
| While reading another tab: "pause / play the video in the other tab", "skip ahead 30 seconds on YouTube", "go back 10 seconds", "mute YouTube", "unmute the YouTube tab", "what's playing", a bare "pause" | 🧪 `nova-media-test` |
| "Zoom in", "zoom to 150 percent" (kept per site), "reset zoom" | 🧪 `nova-browser-test` |
| "Bookmark this", "open my bookmark for Bengaluru", "what are my bookmarks", "remove this from my bookmarks" | 🧪 `nova-browser-test` |
| "Save my downloads to the desktop"; "save this page as a PDF" | 🧪 `nova-browser-test` |
| "Clear the cookies for this site" and "clear my history from today": ask, then clear | 🧪 `nova-browser-test` |
| "Print this": asks first (or says there is no printer) | 🧪 `nova-browser-test` |
| "Pop out the video" (picture-in-picture), "close picture in picture" | 🧪 `nova-browser-test` |
| "Stack my tabs" (a group per site), "pin this tab", "put this tab in a group called research", "collapse / expand the research group", "what groups do I have", "close the youtube group", "ungroup all" | 🧪 `nova-groups-test` |
| "Download the latest 7-Zip from its SourceForge page": through the countdown page to the official file, says so only when it finished | 🧪 `nova-try` (real site, 30 Nov) |

## Next targets (not yet capabilities)
- **"Install uBlock Origin for me"**: installed and on (see above; real uBlock Origin, not Lite), but YouTube ad blocking is intermittent (see Regressed). Original note: She has to work out the steps herself: find it, see that it's a browser extension, get it, install it and turn it on. She asks consent only for the risky part (installing software). Today this is **not possible**, because the browser has no way to install extensions. This needs Chrome Web Store installs (Phase 3 extensions) plus a planner action for it.
  - **Catch:** uBlock Origin is a Manifest V2 extension. Chrome itself dropped those, and Electron's support for the blocking APIs it needs is partial. The honest outcome may be that she installs **uBlock Origin Lite** (MV3) and says why.

## Regressed
- **YouTube plays with no ads once uBlock Origin is installed** (30 Nov): clean in 2 of the last 4 restarted runs, ads in the other 2. Likely uBlock's in-page scripts land too late in Electron on some loads. Nova's "always skip ads" preference still works.
