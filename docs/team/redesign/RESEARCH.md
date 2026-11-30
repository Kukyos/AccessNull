# Redesign research (29 Nov 2026)

Armaan's brief:
- A browser that looks like Zenless Zone Zero (ZZZ) in spirit, customisable like Opera GX, with tabs on top or on the side like Zen.
- Chibi Nova is part of the interface: she perches on the tab strip, and in the page she points at what she reads or clicks, with a pose per action.
- Milestones: install extensions, and change theme and behaviour at will (by voice).

## 1. What makes ZZZ's look (style to borrow, not assets to copy)
- **Urban graphic design is the foundation:** signage, ads and brand graphics carry the mood, not landscapes. The developers say this outright ([HoYoverse dev notes](https://zenless.hoyoverse.com/en-us/news/123577)).
- **The UI is the brightest, most saturated thing on screen**, and the rest is muted ([analysis](https://note.com/p_genshin/n/n304631000ad8?hl=en)). For us: a dark, quiet chrome with one loud accent. That also suits low vision, since a high-contrast accent on near-black is easy to see.
- **Flat, with 3D only on what must stand out** ([same analysis](https://note.com/p_genshin/n/n304631000ad8?hl=en)). For us: flat tabs and bars. The active tab, the Yes button and Nova get a "sticker" offset shadow.
- **Dense information on one side, a relaxed character on the other** ([dev notes](https://zenless.hoyoverse.com/en-us/news/123577)). For us: the tabs and address bar are busy, and Nova gets breathing room.
- **Bold lines and neon, high-contrast icons** ([icon guide](https://kibana.briz.ua/blog/zenless-zone-zero-icons-a-comprehensive-guide-1764821353)). **Retro-analog:** CRT and VHS textures in a futuristic city ([Wikipedia](https://en.wikipedia.org/wiki/Zenless_Zone_Zero)). For us: thick outlines, a faint halftone or scanline texture on the chrome only (never on text), and a caution-tape stripe while Nova works.
- **Rule:** no ZZZ logos, characters, fonts or screenshots. We borrow the principles, not their assets.

## 2. Opera GX customisation (the bar to match)
- GX Mods change wallpapers, UI colours, browser and keyboard sounds, background music, shaders, fonts, sidebar design, speed dial, splash screens and cursors, and can be saved as presets ([GX Mods](https://www.opera.com/gx/features/mods)).
- Also live wallpapers, and a sidebar with built-in apps ([Opera blog](https://blogs.opera.com/news/?p=4409), [Notebookcheck](https://www.notebookcheck.net/Opera-GX-gets-major-facelift-and-performance-improvements.921902.0.html)).
- **Our version, in order:**
  1. Theme + accent colour + tab layout (this round).
  2. Wallpaper for the start page, and interface sounds.
  3. Presets ("save this look as Night Mode").
  4. Custom CSS mods.
- Every item must be reachable by voice (todo item 6).

## 3. Zen's tab layout
- Vertical tabs in a left (or right) sidebar ([Wikipedia](https://en.wikipedia.org/wiki/Zen_Browser)).
- **Compact mode** hides the sidebar until hover ([MakeTechEasier](https://maketecheasier.com/replacing-firefox-with-zen-browser/)).
- Workspaces group tabs, and split view tiles up to 4 tabs.
- **For us:** top or side now. Compact mode next (and voice-friendly: "hide the tabs"). Workspaces and split view later.

## 4. Chibi: how to animate her
- **Rive:** a state machine with tiny web runtimes. It's the usual pick for a product mascot that reacts to app state ([Rive vs Spine](https://rive.app/rive-vs-spine), [DEV comparison](https://dev.to/shinoj_cm_6b559b3ab51bf47/i-built-the-same-interactive-checkout-in-figma-rive-lottie-gsap-and-spine-heres-what-each-tool-1k7g)). Our states (idle, listening, thinking, speaking, asking, pointing) map onto it directly, and outfit and colour swaps become inputs.
- **Live2D:** the best for expressive faces and lip sync (the VTuber standard), but heavier and with licensing to check ([DEV companion avatar](https://dev.to/xadenai/giving-an-ai-a-body-building-a-desktop-companion-avatar-for-macos-5el9)).
- **Sprite sheets:** the fastest, and AI images can make them. But the resolution is fixed, transitions jump, and they're hard to recolour (same source).
- **Recommendation:**
  - Keep the code-drawn SVG rig as the working placeholder, driven by the same state names.
  - Your designer (or an artist) makes the final Nova in Rive, using those state names as its inputs. We then swap the renderer without touching the logic.

## 5. The in-page guide (Nova pointing at things)
- Electron can't reliably make a see-through, click-through layer above a web page. Transparent areas swallow clicks, and the workarounds break between versions and platforms ([Electron docs](https://electronjs.org/docs/latest/tutorial/custom-window-interactions), [#1335](https://www.github.com/electron/electron/issues/1335), [Peek notes](https://tangled.org/burrito.space/peek/blob/main/notes/click-through-research.md)).
- **So the guide lives inside the page:** `page-preload.cjs` adds a closed shadow-root layer with `pointer-events: none`. The page stays fully clickable, and sites can't restyle or read the layer.
- `content.js` already knows the element it reads, clicks or types into, so it can tell the layer where to fly.
- The guide is for sighted helpers and low-vision users. It stays `aria-hidden`, because screen-reader users get the same thing from her voice.

## 6. Extensions (milestone)
- Use `electron-chrome-web-store` (installs and auto-updates from the store) with `electron-chrome-extensions` (the chrome.* APIs: popups, browser actions). Electron merged service-worker preloads for MV3 support (electron#44411, merged Jan 2025). The package README itself installs uBlock Origin Lite ([README](https://github.com/samuelmaddock/electron-browser-shell/blob/master/packages/electron-chrome-web-store/README.md)).
- **Risks:**
  - Electron officially doesn't aim for full Chrome extension parity ([Electron docs](https://www.electronjs.org/docs/latest/api/extensions)).
  - One project found that uBO Lite's declarativeNetRequest blocking didn't work in Electron ([Zenith PR](https://github.com/Rycrem/Zenith-browser/pull/10)).
  - **Our own conflict:** if we use Electron's `webRequest` (we do, for the Google sign-in user agent, and the planned ledger), extensions' `chrome.webRequest` listeners stop firing. The Google user-agent override must move out of `webRequest` before extensions go in.
- **Plan:** a spike with Dark Reader (simple) and uBO Lite (the hard case). Install by voice ("Nova, install Dark Reader"), with her confirming first, since it's a download.

## Build order (proposed)
1. **Shell redesign:**
   - Street (dark, default), Day and Classic themes; any accent colour; tabs on top or on the side; Nova perched on the tab strip; a style sheet.
   - All of it by voice: "make the browser purple", "tabs on the side", "light theme", "hide your avatar".
   - A tab-strip "dark mode" phrase stays for the *page* restyle; the browser uses "dark/light theme".
2. **In-page guide:** the page-preload layer, where she flies to the element she's reading, clicking or typing into, with a pose per action.
3. **Extensions spike:** Dark Reader first, then uBO Lite; install, list and remove by voice.
4. **GX extras:** start-page wallpaper, interface sounds, saved looks, compact sidebar.
