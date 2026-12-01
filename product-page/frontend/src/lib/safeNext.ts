/** Only same-site paths may be followed after sign-in. */
export function safeNext(next: string | null, fallback = '/account'): string {
  if (!next || !next.startsWith('/')) return fallback;
  try {
    const url = new URL(next, 'https://site.invalid');
    if (url.origin !== 'https://site.invalid' || url.pathname.startsWith('//')) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
