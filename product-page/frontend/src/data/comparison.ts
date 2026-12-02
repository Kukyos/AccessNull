import type { BrowserId } from '../lib/detectBrowser';
import { release, REPO } from './release';

/** Rival cells need an official source. No source, no cell: the page then says "Not compared". */
export interface Cell { text: string; source: string }
export type RowId = 'acts' | 'asks' | 'where' | 'voice' | 'platforms' | 'sync';
export interface Rival { id: BrowserId; name: string; cells: Partial<Record<RowId, Cell>> }

export const CHECKED = '2 December 2026';

export const rows: { id: RowId; label: string; novella: string; behind?: boolean }[] = [
  { id: 'acts', label: 'Does tasks on websites', novella: 'Yes. Clicks, types and scrolls for you' },
  { id: 'asks', label: 'Before paying or sending', novella: 'Stops and asks you out loud' },
  { id: 'where', label: 'Who can use that part', novella: 'Anyone with their own service keys. Not limited by country or plan' },
  { id: 'voice', label: 'Talking to it', novella: 'English, Hindi, Tamil, Kannada and Telugu' },
  { id: 'platforms', label: 'Runs on', novella: 'Windows download. Linux and macOS from source. No phone version', behind: true },
  { id: 'sync', label: 'Sync between devices', novella: 'Not yet', behind: true },
];

const autoBrowse = 'https://support.google.com/gemini/answer/16821166?hl=en';
const googlePlans = 'https://one.google.com/about/google-ai-plans/';
const edgeAi = 'https://support.microsoft.com/en-us/edge/copilot/browse-with-copilot';
const edgeBlog = 'https://blogs.windows.com/msedgedev/2026/05/13/new-updates-to-edge-across-desktop-and-mobile/';
const edgeSystems = 'https://learn.microsoft.com/en-us/deployedge/microsoft-edge-supported-operating-systems';
const smart = 'https://blog.mozilla.org/en/firefox/skip-the-busywork-with-smart-window/';
const braveAi = 'https://brave.com/blog/ai-browsing/';
const neon = 'https://www.operaneon.com/';
const operator = 'https://press.opera.com/2025/03/03/opera-browser-operator-ai-agentics/';
const macVoice = 'https://www.apple.com/macos/feature-availability/';

export const rivals: Rival[] = [
  { id: 'chrome', name: 'Chrome', cells: {
    acts: { text: 'Auto browse does multi-step tasks, with a paid Google AI plan', source: autoBrowse },
    asks: { text: 'Designed to pause and ask before purchases and posts', source: 'https://blog.google/products-and-platforms/products/chrome/gemini-3-auto-browse/' },
    where: { text: 'Adults in the US and India', source: googlePlans },
    voice: { text: 'Auto browse isn’t available in Gemini’s live voice chats, and needs the device set to English', source: autoBrowse },
    platforms: { text: 'Windows, macOS, Linux, Android and iPhone', source: 'https://support.google.com/chrome/answer/95346' },
    sync: { text: 'Yes', source: 'https://support.google.com/chrome/answer/185277' },
  } },
  { id: 'edge', name: 'Edge', cells: {
    acts: { text: 'Browse with Copilot selects, scrolls and types, with Microsoft 365 Premium', source: edgeAi },
    asks: { text: 'Asks for supervision when buying, booking or emailing', source: edgeAi },
    where: { text: 'Subscribers in the US', source: edgeAi },
    voice: { text: 'Copilot Voice, wherever Copilot is offered', source: edgeBlog },
    platforms: { text: 'Windows, macOS, Linux, Android and iPhone', source: edgeSystems },
    sync: { text: 'Yes', source: 'https://support.microsoft.com/en-us/edge' },
  } },
  { id: 'safari', name: 'Safari', cells: {
    voice: { text: 'macOS Voice Control, in 20 language and region versions. None is Hindi, Tamil, Kannada or Telugu', source: macVoice },
    platforms: { text: 'Mac, iPhone and iPad', source: 'https://www.apple.com/safari/' },
    sync: { text: 'Yes, across Apple devices', source: 'https://www.apple.com/safari/' },
  } },
  { id: 'firefox', name: 'Firefox', cells: {
    acts: { text: 'Smart Window (beta) suggests form answers and watches pages', source: smart },
    asks: { text: 'Won’t submit a form: you do that', source: smart },
    where: { text: 'Smart Window beta: US, Canada and France', source: 'https://blog.mozilla.org/en/firefox/firefox-smart-window/' },
    platforms: { text: 'Windows, macOS, Linux, Android and iPhone', source: 'https://www.firefox.com/en-US/download/all/' },
    sync: { text: 'Yes', source: 'https://www.firefox.com/en-US/features/sync/' },
  } },
  { id: 'brave', name: 'Brave', cells: {
    acts: { text: 'AI browsing, in early testing behind a flag', source: braveAi },
    asks: { text: 'Asks when its checks flag an action as out of line', source: braveAi },
    where: { text: 'Testers who turn on the flag, on every release channel', source: braveAi },
    platforms: { text: 'Windows, macOS, Linux and phones', source: 'https://brave.com/download/' },
    sync: { text: 'Yes', source: 'https://brave.com/features/' },
  } },
  { id: 'opera', name: 'Opera', cells: {
    acts: { text: 'Opera Neon, a separate browser, acts with a subscription', source: neon },
    asks: { text: 'You can take over or cancel at any time (Browser Operator)', source: operator },
    where: { text: 'Neon subscribers', source: neon },
    voice: { text: 'Voice in and out with Opera AI', source: 'https://www.opera.com/features/opera-ai' },
    platforms: { text: 'Windows, macOS, Linux, Android and iPhone', source: 'https://www.opera.com/download' },
    sync: { text: 'Yes', source: 'https://www.opera.com/features/sync' },
  } },
];

/** One figure for one browser. `value` places it on the chart; without one it is listed, not drawn. */
export interface Figure { id: BrowserId | 'novella'; value?: number; text: string; note?: string; source?: string }
export interface Measure { id: string; title: string; verdict: string; lead: string; how: string; kind: 'bars' | 'dots' | 'prices'; max?: number; figures: Figure[] }

const share = 'https://gs.statcounter.com/browser-market-share/desktop/worldwide';

export const measures: Measure[] = [
  {
    id: 'price', kind: 'prices', title: 'The price of being helped', verdict: 'Novella: ₹0',
    lead: 'What it costs each month for the browser to act on websites for you.',
    how: 'List prices on the makers’ pages, in the currency shown there, for the cheapest plan that includes it. Firefox, Safari and Brave publish no price for this, so they aren’t listed.',
    figures: [
      { id: 'novella', text: '₹0', note: 'Free during the alpha. Your own service keys may cost you' },
      { id: 'chrome', text: '₹399', note: 'a month, Google AI Plus in India', source: googlePlans },
      { id: 'opera', text: '$19.90', note: 'a month, Opera Neon', source: neon },
      { id: 'edge', text: '$19.99', note: 'a month, Microsoft 365 Premium, US only', source: 'https://www.microsoft.com/en-us/microsoft-365/buy/compare-all-microsoft-365-products' },
    ],
  },
  {
    id: 'size', kind: 'bars', title: 'The download', verdict: `Novella: ${release.size}`,
    lead: 'The size of the full Windows download. Smaller is better, and we’re the second largest.',
    how: 'File sizes reported by each maker’s server on 2 December 2026 for the complete 64-bit package: Chrome and Edge enterprise installers, Firefox 161, Brave 1.100.59, Opera 141. Packages are compressed differently, so this isn’t the space they take once installed. Safari has no Windows version.',
    figures: [
      { id: 'firefox', value: 96, text: '96 MB', source: 'https://www.firefox.com/en-US/download/all/' },
      { id: 'opera', value: 146, text: '146 MB', source: 'https://www.opera.com/download' },
      { id: 'brave', value: 173, text: '173 MB', source: 'https://github.com/brave/brave-browser/releases/tag/v1.100.59' },
      { id: 'chrome', value: 176, text: '176 MB', source: 'https://chromeenterprise.google/download/' },
      { id: 'novella', value: parseInt(release.size), text: release.size, source: release.page },
      { id: 'edge', value: 295, text: '295 MB', source: 'https://www.microsoft.com/en-us/edge/business/download' },
    ],
  },
  {
    id: 'systems', kind: 'dots', max: 5, title: 'Where it runs', verdict: 'Novella: 1 of 5',
    lead: 'Systems with a ready-made download, out of Windows, macOS, Linux, Android and iOS. We have the fewest.',
    how: 'Counted from the makers’ download and support pages. Novella also runs from source on Linux, and on macOS untested; neither is counted.',
    figures: [
      ...(['chrome', 'edge', 'firefox', 'brave', 'opera'] as const).map(id => ({ id, value: 5, text: '5', source: rivals.find(r => r.id === id)!.cells.platforms!.source })),
      { id: 'safari', value: 2, text: '2', source: 'https://www.apple.com/safari/' },
      { id: 'novella', value: 1, text: '1', source: `${REPO}#run-the-browser` },
    ],
  },
  {
    id: 'share', kind: 'bars', title: 'Who’s using it', verdict: 'Novella: too new to measure',
    lead: 'Share of desktop browsing worldwide, November 2026. You’d be early.',
    how: 'Statcounter Global Stats, desktop, worldwide, November 2026. Novella is an alpha and doesn’t appear in it.',
    figures: [
      { id: 'chrome', value: 67.57, text: '67.57%', source: share },
      { id: 'edge', value: 12.67, text: '12.67%', source: share },
      { id: 'safari', value: 7.63, text: '7.63%', source: share },
      { id: 'firefox', value: 5.64, text: '5.64%', source: share },
      { id: 'opera', value: 1.88, text: '1.88%', source: share },
      { id: 'brave', value: 0.99, text: '0.99%', source: share },
      { id: 'novella', text: 'Not measured' },
    ],
  },
];

export const nameOf = (id: Figure['id']) => (id === 'novella' ? 'Novella' : rivals.find(r => r.id === id)!.name);

/** Why this exists: the state of the web, from the people who measure it. */
export const webFacts = {
  failures: { figure: '95.9%', value: 95.9, text: 'of the top million home pages have accessibility failures a machine can detect.', source: 'https://webaim.org/projects/million/', by: 'WebAIM Million, 2026' },
  errors: { figure: '56.1', value: 56, text: 'of those errors on the average home page. A year earlier it was 51.', source: 'https://webaim.org/projects/million/', by: 'WebAIM Million, 2026' },
  people: { figure: '1 in 6', value: 6, text: 'people, about 1.3 billion, live with a significant disability.', source: 'https://www.who.int/news-room/fact-sheets/detail/disability-and-health', by: 'World Health Organization' },
};
