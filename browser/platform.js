// What differs between Windows, Linux and macOS. Pure functions that take the platform, so one computer can test all three.

// Electron picks the Linux keyring by desktop name. On one it doesn't know (Hyprland, Sway, i3…) it picks none, and nothing
// can be encrypted or saved. libsecret is the keyring those desktops use. null = leave Electron's own choice alone.
const KNOWN = /^(gnome.*|unity.*|kde|xfce|x-cinnamon|cinnamon|pantheon|deepin|dde|ukui|cosmic)$/i;
export function linuxPasswordStore(platform, env, already) {
  if (platform !== 'linux' || already) return null;
  const desktops = `${env.XDG_CURRENT_DESKTOP || ''}:${env.DESKTOP_SESSION || ''}`.split(':').map(d => d.split('/').pop()).filter(Boolean);
  if (env.KDE_FULL_SESSION || env.GNOME_DESKTOP_SESSION_ID || desktops.some(d => KNOWN.test(d) || /plasma/i.test(d))) return null;
  return 'gnome-libsecret';
}

// where Chrome and Edge keep their bookmarks, likeliest first (Chromium is what most Linux systems ship instead of Chrome)
export function bookmarkFiles(platform, env, home, from, join) {
  const names = { win32: { chrome: ['Google/Chrome/User Data'], edge: ['Microsoft/Edge/User Data'], vivaldi: ['Vivaldi/User Data'] },
    darwin: { chrome: ['Google/Chrome', 'Chromium'], edge: ['Microsoft Edge'], vivaldi: ['Vivaldi'] },
    linux: { chrome: ['google-chrome', 'chromium'], edge: ['microsoft-edge'], vivaldi: ['vivaldi'] } }[platform === 'win32' || platform === 'darwin' ? platform : 'linux'];
  const base = platform === 'win32' ? env.LOCALAPPDATA || '' : platform === 'darwin' ? join(home, 'Library', 'Application Support') : env.XDG_CONFIG_HOME || join(home, '.config');
  return names[names[from] ? from : 'chrome'].map(n => join(base, n, 'Default', 'Bookmarks'));
}

// sites are told the system this really is, so download pages offer the right file
export const uaSystem = platform => platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : 'X11; Linux x86_64';

// A Mac key press as the same shortcut on a PC keyboard, so keys() in main.js has one list. Windows and Linux: the press unchanged.
// Cmd is Ctrl. Option+Shift+A types "Å", so the talk key goes by its place. Cmd+H hides an app on a Mac: History is Cmd+Y there.
// Ctrl+letter and Option+arrow move the text cursor on a Mac and are left alone; back is Cmd+[.
export function asPcKey(platform, input) {
  if (platform !== 'darwin') return input;
  const k = String(input.key).toLowerCase(), cmd = !!input.meta, tab = k === 'tab' && input.control;
  if (input.alt && input.shift && input.code === 'KeyA') return { ...input, key: 'a' };
  if (cmd && k === '[') return { ...input, key: 'ArrowLeft', alt: true, control: false };
  return { ...input, key: cmd && k === 'y' ? 'h' : cmd && k === 'h' ? '' : input.key, control: cmd || tab, alt: input.alt && k !== 'arrowleft' };
}

export { siteOf } from '../extension/rules.js'; // the site a cookie belongs to
