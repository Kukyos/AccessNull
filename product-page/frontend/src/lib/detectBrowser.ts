export type BrowserId = 'chrome' | 'edge' | 'safari' | 'firefox' | 'brave' | 'opera';

export interface NavigatorLike {
  userAgent: string;
  brave?: unknown;
  userAgentData?: { brands?: { brand: string }[] };
}

/** Runs in the page only; nothing is sent anywhere. Returns null rather than guess. */
export function detectBrowser(nav: NavigatorLike): BrowserId | null {
  if (nav.brave) return 'brave';

  const ua = nav.userAgent;
  // Chromium browsers we don't compare: they must not be called Chrome.
  if (/Vivaldi|SamsungBrowser|YaBrowser|DuckDuckGo|Electron|; wv\)/i.test(ua)) return null;

  const brands = nav.userAgentData?.brands?.map(b => b.brand) ?? [];
  if (brands.length) {
    if (brands.includes('Microsoft Edge')) return 'edge';
    if (brands.some(b => b.startsWith('Opera'))) return 'opera';
    if (brands.includes('Google Chrome')) return 'chrome';
    return null; // plain Chromium, which includes Novella itself
  }

  if (/Edg(e|A|iOS)?\//.test(ua)) return 'edge';
  if (/OPR\/|OPiOS\/|OPT\//.test(ua)) return 'opera';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS\//.test(ua)) return 'chrome';
  if (/Version\/[\d.]+.*Safari\//.test(ua)) return 'safari';
  return null;
}

export function orderBrowsers<T extends { id: BrowserId }>(all: T[], first: BrowserId | null): T[] {
  const mine = all.find(b => b.id === first);
  return mine ? [mine, ...all.filter(b => b !== mine)] : all;
}
