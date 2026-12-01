# Every Novella feature, mapped to Nova

Swept on 1 Dec 2026 (branch `feature/voices`): every Settings card, toolbar button, sidebar panel, right-click menu and keyboard shortcut, checked against what Nova can do.

**How Nova reaches a feature**
- **Instant**: a fixed phrase in `extension/background.js`. No AI call, so it's free and immediate.
- **Planner**: the AI picks an action (`set`, `browser`, `tab`…) from `extension/agent.js`. Any wording works, but each call costs money.
- **exec only**: no named action exists. Nova can only get there with her free hand (JavaScript). This counts as a gap.
- **Not by voice**: left out on purpose; the reason is given.

✅ = tested on a NOVA_DEBUG instance (throwaway profile) by typing the phrase and checking the saved setting or Nova's reply. ★ = new in this sweep.

## Look
| Feature | Say (instant) | Planner | |
|---|---|---|---|
| Theme | "use the neon theme", "make the browser light" | `set theme` | ✅ |
| Accent colour | "make the browser pink" (also #rrggbb) | `set accent` | ✅ |
| Wallpaper (built in) | "change my wallpaper" | `set wallpaper` | |
| Wallpaper (your own picture) | Not by voice: it needs a file picker | | |
| Vibe loud/calm | "tone it down", "go loud" | `set vibe` | |
| Nova on the tab strip | "hide your avatar", "show yourself" | `set avatar` | |
| ★ Nova's voice (8 voices) | "use a softer voice", "talk like George", "use Lily's voice", "change your voice" (next one) | `set voice` | ✅ |
| ★ Nova's look: preset | "change your look to glitch", "change your look" (next one) | `set look` | ✅ |
| ★ Nova's look: hair / outfit / accessory / halo | "give yourself a ponytail", "wear a hoodie", "put on your visor" (not "put on X": that stays music), "take off your halo", "remove your headphones" | `set look` | ✅ |
| ★ Nova's look: colours | "make your hair pink", "make your eyes green" (hair, streak, eyes, jacket) | `set look` | ✅ |
| Nova's skin and top colour | Not by voice: they rarely change, and the Look card has pickers | | |

## Layout
| Feature | Say | Planner | |
|---|---|---|---|
| Tabs on top / down the side | "put the tabs on the side" | `set tabs` | |
| Sidebar left / right / off | "hide the sidebar", "sidebar on the right" | `set sidebar` | |
| Bookmarks bar | "show the bookmarks bar" | `set bmbar` | |
| Task pills | "hide the tasks" | `set panel` | |
| ★ Open a sidebar panel | "open my notes", "open bookmarks in the sidebar" (tasks, bookmarks, history, downloads, notes) | `browser panel` | ✅ |
| ★ Open a sidebar web app | "open WhatsApp in the sidebar" | `browser panel` | ✅ |
| ★ Add this site to the sidebar | "add this site to the sidebar" | `browser add_app` | ✅ (refuses Nova's own pages) |
| ★ Remove a sidebar app | "remove WhatsApp from the sidebar" | `browser remove_app` | ✅ |
| ★ Notes: add a line / read them | "note buy milk", "add call mom to my notes", "read my notes" | `browser note` | ✅ |

## Start and search
| Feature | Say | Planner | |
|---|---|---|---|
| ★ When Novella starts | "open youtube.com when Novella starts" | `set startup` (restore / start / a site) | ✅ (the next launch opened YouTube) |
| ★ Search engine | "search with DuckDuckGo" | `set search` | ✅ |
| ★ Your name | "call me Armaan", "my name is Armaan" | `set username` | ✅ |
| Start page tiles | Planner (navigate to nova://start and click) | | |

## Nova
| Feature | Say | Planner | |
|---|---|---|---|
| Her name | "call yourself Aria" | `set name` | |
| Language | "speak Tamil" | `set lang` | |
| Name gate (wake) | "only listen when I say your name" | `set wake` | |
| Voice ID on/off | "only listen to me", "listen to everyone" | `set voiceid` | |
| Voice ID enrolment | "learn my voice" opens the page. Reading the sentences is the user's job | | |
| ★ Voice ID strictness | Planner only | `set voiceidstrict` | |
| Ask before risky steps | "just do what I say" | Refused for the planner on purpose: only the user can turn it off. Quietens small things only: see `docs/SAFETY.md` | |
| Narrate | "work quietly", "keep me posted" | `set narrate` | |
| Read site notifications | "read out notifications" | `set notes` | |
| Quick / Careful model | "use a smarter model" | `set model` | |
| Speed | "speak faster" / "slower" | `set rate` | |
| Personality | "be more cheerful" | `set personality` | ✅ |
| What she remembers | "remember that…", "forget that…" | `remember` | |

## Privacy and data
| Feature | Say | Planner | |
|---|---|---|---|
| ★ How long the conversation log is kept | "keep our conversation for a week" | `set keeplog` | ✅ (through the planner) |
| Debug log files | exec only (a developer switch, not for users) | | |
| Site permissions reset | exec only | | gap |
| Sign out of a site | "clear the cookies for this site" (asks first) | `browser clear_site` | |
| Saved page looks | Planner only | `view original` | |
| Clear history | "clear my history from today" (asks first) | `browser clear_history` | |
| Forget everything Nova keeps | Not by voice: too destructive for a misheard sentence. Use the button | | |
| Saved logins | "log me in", "which sites have saved logins", "forget my login for X" | `login` | |

## Downloads, extensions, import, about
| Feature | Say | Planner | |
|---|---|---|---|
| Download folder | "save downloads to my Desktop" | `browser download_folder` | |
| Open downloads (folder / page) | "open my downloads folder" | `browser open_downloads_folder` | |
| Extensions | "install uBlock Origin", "remove…", "what extensions do I have" | `extension` | |
| ★ Import bookmarks | "import my bookmarks from Chrome / Edge" | `browser import` | ✅ (Edge: ran, 0 new; Chrome: "no bookmarks on this computer") |
| Spending | Ask about the dashboard's costs or balance | | |
| ★ Run the setup again | "run the setup again" | `browser setup` | ✅ |

## Tabs, pages, toolbar, menus
| Feature | Say | Planner | |
|---|---|---|---|
| New / close / close others / close all | "new tab", "close this tab"… | `tab` | |
| Next / previous / tab N / by name | "next tab", "go to tab 3", "go to the YouTube tab" | `tab switch` | |
| Reopen closed tab | "reopen the closed tab" | | |
| Private tab | "open a private tab" | | |
| Pin, group, stack, collapse | "pin this tab", "group my tabs"… | `tab` | |
| Mute tabs | "mute the other tabs" | | |
| ★ Duplicate tab | "duplicate this tab" | `browser duplicate` | ✅ |
| Back | "go back" | `back` | |
| ★ Forward | "go forward" (only when there is a page to go forward to; otherwise it skips the video) | `browser forward` | ✅ (falls to the planner) |
| ★ Reload | "reload the page", "refresh" | `browser reload` | instant phrase matched; not yet watched on a website tab |
| Zoom | "zoom in", "zoom to 150" | `browser zoom` | |
| Find on page | "find X on this page" | | |
| Bookmark / unbookmark / open / list | "bookmark this", "open my bookmark for X" | `browser bookmark…` | |
| Print / PDF / picture-in-picture | "print this", "save as PDF", "pop out the video" | `browser` | |
| Page look (bigger, contrast, dyslexia…) | "make this bigger", "dark mode" | `view` | |
| Read aloud | "read it to me" | `readaloud` | |
| Right-click: ask about a selection or image, read the selection aloud | Nova does these anyway ("what's this image", "read it") | | |
| Right-click: copy link, save or copy image | Planner, by clicking or with exec; no named action | | gap, rarely asked |
| Right-click: Inspect | Not by voice: developer tool | | |
| Address box (Ctrl+L) | Not needed: just say the site | `navigate` | |

## What still needs proof
The ✅ rows were tested with typed text on a throwaway profile using the free system voice. Still to check with the real microphone and ElevenLabs:
- the eight voices
- whether the speech recogniser spells "DuckDuckGo", "Lily" and "ponytail" so that the phrases match
