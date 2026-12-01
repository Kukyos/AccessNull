export type SystemId = 'windows' | 'macos' | 'linux';
export const systemNames: Record<SystemId, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

/** Runs in the page only. Phones and tablets are null: Novella doesn't run on them. (iPads call themselves Macs.) */
export function detectSystem(nav: { userAgent: string; maxTouchPoints?: number }): SystemId | null {
  const ua = nav.userAgent;
  if (/Android|iPhone|iPad|Mobile|CrOS/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1)) return null;
  if (/Windows NT/.test(ua)) return 'windows';
  if (/Macintosh/.test(ua)) return 'macos';
  return /Linux|X11/.test(ua) ? 'linux' : null;
}
