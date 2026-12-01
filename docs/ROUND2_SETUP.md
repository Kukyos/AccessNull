# Round 2: getting set up

AccessNull is a browser built around Nova, a voice assistant. Round 2 work is on the **`round2`** branch.
- `browser/` is the Electron browser.
- `extension/` is the brain (`background.js`, `agent.js`, `content.js`), shared with the Chrome extension.

## Just try it (Windows)
1. Download `AccessNull-win-x64.zip` from the latest pre-release on GitHub and unzip it anywhere.
2. Put the keys file Armaan sends you at `resources\app\extension\keys.local.json`. Without it she can't hear, think or speak.
3. Run `AccessNull.exe`. Press **Alt+Shift+A** to turn the mic on, then say "Nova, …".

Windows SmartScreen may warn that the publisher is unknown (the build isn't signed yet): click "More info", then "Run anyway".

## Build from source
```
git clone https://github.com/Kukyos/AccessNULL
cd AccessNULL
git checkout round2
git checkout -b <your-branch>
cd browser
npm install
npm run fetch-model
npm start
```
- `npm run fetch-model` downloads the on-device wake-word model (17 MB) into `browser/models/`, which git ignores.
- Put Armaan's keys file at `extension/keys.local.json`. `extension/keys.example.json` lists the fields.
- **Never commit `keys.local.json`.** It's git-ignored; keep it that way. The keys spend Armaan's credit.
- Settings, history and logins live in `%APPDATA%\AccessNull` (Windows), `~/.config/AccessNull` (Linux) or `~/Library/Application Support/AccessNull` (macOS).
- **Linux:** needs a running keyring (GNOME Keyring or KWallet) to save settings and logins.
- **macOS:** allow the microphone when asked. Shortcuts use Cmd instead of Ctrl. Written for macOS but not yet run on one.

## Where things are
| Area | Files |
|---|---|
| Window, tabs, layout, ears (Speko), voice (ElevenLabs), wake-word gate | `browser/main.js`, `browser/wake.js` |
| Tabs, toolbar, style sheet | `browser/shell.html/.css/.js` |
| Transcript ticker over the page | `browser/ticker.html/.css/.js` |
| Task pills on the right edge | `browser/tasks.html/.css/.js` |
| Voice commands, tasks, settings | `extension/background.js` |
| The planner (what Nova does on a page) | `extension/agent.js` |
| Reading and acting on pages | `extension/content.js` |
| Website (access-null.vercel.app) | `product-page/frontend/` |

## Working in parallel
- Work on your own branch from `round2`, and open a pull request into `round2`.
- Say which area you're taking, so two people don't rewrite the same file at once. `main.js` and `background.js` are the hot spots.
- Open threads: the in-page guide (Nova pointing at things), Chrome Web Store extensions, the chibi in Rive, and the parked problems in the workspace's `docs/redesign/PROBLEMS.md` (ask Armaan).

## Making a build for others
In `browser/`, run `npm run pack`. It writes `dist/Novella/`: Electron plus only the app files, never `keys.local.json`. It also checks that no secret key value ended up inside. Its leak check also flags model names and the API base URL; those aren't secrets. Zip that folder and attach it to a GitHub pre-release.
