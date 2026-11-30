# A real browser: what we're missing, the first-run walkthrough, and the neon default (30 Nov 2026)

Armaan's direction (update 30 Nov: renamed **Novella**; the default is plain black and white, Neon is the "customised user" example; icon = winking chibi):
- Highly customisable; every pane is the user's choice.
- A walkthrough at first start, skippable, which leaves a good default.
- Loud by default, with a quiet option for whoever wants it.
- The default theme is built around neon green.

## 1. What real browsers have that we don't

Compared with Vivaldi, Opera GX and Chrome. ✅ = have, ◐ = by voice only or partial, ✗ = missing.

| Area | Vivaldi / Opera GX / Chrome | AccessNull now |
|---|---|---|
| Tabs top / side | Vivaldi: top, bottom, left, right; Opera: top; Zen/Arc: side | ✅ top / side |
| Tab groups, pins | all | ✅ (lost on restart) |
| **Sidebar** (separate from tabs) | Opera GX: messengers, music, GX Corner, mods; Vivaldi: web panels, notes, downloads, history, bookmarks | ✗ |
| **Bookmarks bar + manager** | all | ◐ voice only (`features.js`); no bar, no manager |
| **History page** | all | ✗ (main keeps history; no page) |
| **Downloads** list / shelf | all | ◐ downloads work; no list UI |
| **Settings page** (full, searchable) | all; Vivaldi's is huge | ◐ 3 small sheets (look, style, assistant) |
| **Right-click menus** (page, link, image, tab) | all | ✗ |
| Find in page | all | ◐ voice "find"; no Ctrl+F bar |
| Reopen closed tab, tab search | all | ◐ |
| Split view / tab tiling | Vivaldi, Edge, Arc | ✗ |
| Command bar (Quick Commands, F2) | Vivaldi | ◐ the address bar asks Nova |
| **Start page**: speed dial, wallpaper, widgets | all; Opera GX live wallpapers | ✗ (one static page) |
| **Wallpapers** (incl. animated) | Opera GX, Vivaldi | ✗ |
| **Browser sounds**, background music | Opera GX mods | ✗ |
| **Startup animation / splash** | Opera GX (as a mod) | ✗ (Nova's climb-up is a start) |
| Themes + accent | all | ✅ 3 themes + accent |
| Custom keyboard shortcuts | Vivaldi, Opera | ✗ (fixed keys) |
| Import from Chrome / Edge | all | ✗ |
| Default search engine choice | all | ✗ |
| Site permissions page, per-site settings | all | ◐ prompts only |
| Profiles / sync | all | ✗ (out of scope for now) |
| Extensions | all | ✅ (Store + GitHub) |
| Password manager | all | ✅ vault, by voice; no list UI |
| Reader mode | all | ✅ "keep only the article" |

The big gaps visible on screen are the sidebar, bookmarks bar, a real settings page, the start page with wallpaper, right-click menus, history and downloads pages, and the first-run walkthrough.

## 2. First-run walkthrough

What the others do:
- **Vivaldi** asks theme, then layout preset, then tab position, then start-page background. All of it can be changed later, and the tour can be replayed from Help.
- **Arc** has a loud, animated onboarding that reviewers love, but its sign-in gate is the most hated part.
- **Zen, Firefox, Brave:** import, theme, search engine. Brave is praised for big, simple choices.
- **Opera** has no wizard. It uses an "Easy Setup" panel instead, and import is easy to miss there.
- Edge is criticised for importing Chrome data without asking.

Rules we take from that:
- No account and no sign-in.
- Every screen shows a live preview of the actual browser changing behind it.
- There is always a default already selected and a Skip on every screen.
- It can be replayed ("Nova, set me up again").
- Import only on a yes.

Proposed steps (Nova hosts it, by voice or click; about 60–90 s if you answer everything):
1. **Hello.** Nova climbs up and waves; then name and language. "Skip setup, give me the default" sits on this screen.
2. **Import** from Chrome / Edge: bookmarks, passwords and history, each its own tick. The default is nothing.
3. **Look:** theme (Neon default / Day / Classic / more later) and accent. The whole browser behind the card repaints live.
4. **Layout:** tabs on top or side; sidebar on or off and which side; bookmarks bar always / only on new tab / never.
5. **Start page:** Nova's page (speed dial + wallpaper) / blank / a website. Pick a wallpaper (static or animated).
6. **Sidebar apps:** pick from WhatsApp, Spotify, YouTube Music, Discord, notes, downloads, history and bookmarks.
7. **Sound and motion:** browser sounds on or off; personality Loud (default) / Calm; reduced motion.
8. **Nova:** her look (presets) and how to wake her (name / button / always).
9. **Done.** A short "try saying…" card and her first line.

Every choice is a stored setting that the settings page and Nova's voice commands also change (todo item 6).

## 3. The default theme: "Neon"

The current Street theme already has the bones of it: near-black, one loud lime accent, outlined slanted stickers. Neon makes that the house style and turns it up.
- **Colour:** ink-black chrome (#0B0B0D / #141418), signature neon green #D4FF2A as the only loud colour, a hot pink (#FF3B6B) for alerts only, and a cyan focus ring.
- **Shape language:** slanted sticker tabs with a hard offset shadow (already ours), chunky 2 px outlines, and halftone-dot texture on the strip. That is how it becomes recognisable at a glance, as the brief asks.
- **Type:** Anton (condensed) for the wordmark and section headings only; Atkinson Hyperlegible for everything people read. This keeps PROBLEMS.md #3 satisfied.
- **Motion and sound:** a snappy overshoot on pops and sheets, Nova's moments, short UI sounds (tab open, task done) and an optional ambient bed. All of it goes quiet under Calm and reduced motion.
- **Moments:** startup splash (logo glitch-in, then Nova climbs up), the start page with speed dial and wallpaper, error and offline pages with Nova reacting, and a task-done burst.

## 4. Build order (proposed)

1. **Neon theme, everywhere:** shell, start page, dashboard, tasks pane, sheets. Plus the startup splash.
2. **The panes:** sidebar (web panels + built-ins), bookmarks bar, history, downloads, full settings page. Plus right-click menus and the Ctrl+F find bar.
3. **First-run walkthrough** over those settings (it needs them to exist).
4. **Customisation depth:** wallpapers (image / animated), sounds, keyboard shortcuts, more themes. Each one also by voice.
5. **Then the todo item 3 audit:** every feature by voice, click and keyboard.

Sources:
- [Vivaldi: new default layouts](https://vivaldi.com/blog/desktop/new-default-layouts-vivaldi-browser-snapshot-4028-3/)
- [Vivaldi: onboarding tweaks](https://vivaldi.com/blog/desktop/more-onboarding-tweaks-and-tab-position-fixes-vivaldi-browser-snapshot-4029-3/)
- [How to switch to Vivaldi](https://vivaldi.com/blog/how-to-switch-to-vivaldi/)
- [Opera GX features](https://www.opera.com/nb/gx/features)
- [GX Mods](https://www.opera.com/gx/features/mods)
- [GX live wallpapers](https://www.opera.com/gx/features/live-wallpapers)
- [Opera Easy Setup](https://www.ghacks.net/2017/09/05/opera-49-comes-with-easy-setup-mode/)
- [Firefox onboarding docs](https://firefox-source-docs.mozilla.org/browser/components/asrouter/docs/first-run.html)
- [Brave onboarding audit](https://yukaichou.com/gamification-study/brave-browser-onboarding-ux-audit-gamification/)
- [Arc onboarding (progressive disclosure)](https://onboardme.substack.com/p/how-arc-browser-introduces-ai-max-feature)
- [Edge importing without asking](https://techcommunity.microsoft.com/t5/discussions/did-not-expect-to-see-my-chrome-bookmarks-on-install/td-p/408651/page/2)
- [Vivaldi features](https://vivaldi.com/?p=17236)
