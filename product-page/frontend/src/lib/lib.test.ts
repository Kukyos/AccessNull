import { describe, expect, it } from 'vitest';
import { rivals, rows } from '../data/comparison';
import { detectBrowser, orderBrowsers } from './detectBrowser';
import { detectSystem } from './detectSystem';
import { safeNext } from './safeNext';

const W = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';
const ios = (t: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${t} Mobile/15E148 Safari/604.1`;

describe('detectBrowser', () => {
  it.each([
    ['chrome', W], ['edge', `${W} Edg/150.0`], ['opera', `${W} OPR/130.0`],
    ['firefox', 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0'],
    ['safari', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'],
    ['safari', ios('Version/27.0')], ['chrome', ios('CriOS/150.0')], ['firefox', ios('FxiOS/150.0')], ['edge', ios('Version/27.0 EdgiOS/150.0')],
    [null, `${W} Vivaldi/7.0`], [null, 'curl/8'], [null, ''],
  ])('%s', (want, userAgent) => expect(detectBrowser({ userAgent })).toBe(want));
  const brands = (...b: string[]) => ({ brands: b.map(brand => ({ brand })) });
  it('Brave, though its UA is Chrome', () => expect(detectBrowser({ userAgent: W, brave: {} })).toBe('brave'));
  it('brands win over the UA', () => expect(detectBrowser({ userAgent: W, userAgentData: brands('Chromium', 'Microsoft Edge') })).toBe('edge'));
  it('plain Chromium is not called Chrome', () => expect(detectBrowser({ userAgent: W, userAgentData: brands('Chromium', 'Not A') })).toBeNull());
});

describe('comparison', () => {
  it('puts your browser first and keeps the rest', () => {
    const o = orderBrowsers(rivals, 'firefox');
    expect(o[0].id).toBe('firefox');
    expect(new Set(o).size).toBe(rivals.length);
  });
  it('keeps the default order when unknown', () => expect(orderBrowsers(rivals, null)[0].id).toBe('chrome'));
  it('every rival cell is a real row with an https source', () => {
    const ids = rows.map(r => r.id as string);
    for (const r of rivals) for (const [k, c] of Object.entries(r.cells)) {
      expect(ids).toContain(k);
      expect(c.source).toMatch(/^https:\/\//);
    }
  });
});

describe('safeNext', () => {
  it.each(['/download', '/account?a=1#b'])('keeps %s', p => expect(safeNext(p)).toBe(p));
  it.each([null, '', 'https://evil.test', '//evil.test', '/\\evil.test', '/\t/evil.test', '/.//evil.test', 'javascript:alert(1)'])('rejects %j', p => expect(safeNext(p)).toBe('/account'));
});

describe('detectSystem', () => {
  it.each([
    ['windows', W, 0], ['linux', 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', 0],
    ['macos', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 0], [null, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5],
    [null, ios('Version/27.0'), 5], [null, 'Mozilla/5.0 (Linux; Android 16) Mobile', 5], [null, 'Mozilla/5.0 (X11; CrOS x86_64 16000.0.0)', 0], [null, '', 0],
  ])('%s from %s', (want, userAgent, maxTouchPoints) => expect(detectSystem({ userAgent, maxTouchPoints })).toBe(want));
});
