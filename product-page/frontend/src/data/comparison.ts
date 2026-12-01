import type { BrowserId } from '../lib/detectBrowser';

/** Rival cells need an official source. No source, no cell: the page then says "Not compared". */
export interface Cell { text: string; source: string }
export type RowId = 'acts' | 'asks' | 'voice' | 'platforms' | 'sync' | 'stage';
export interface Rival { id: BrowserId; name: string; cells: Partial<Record<RowId, Cell>> }

export const CHECKED = '1 December 2026';

export const rows: { id: RowId; label: string; novella: string; behind?: boolean }[] = [
  { id: 'acts', label: 'Does tasks on websites', novella: 'Yes. Clicks, types and scrolls for you' },
  { id: 'asks', label: 'Before paying or sending', novella: 'Stops and asks you out loud' },
  { id: 'voice', label: 'Talking to it', novella: 'English, Hindi, Tamil, Kannada and Telugu' },
  { id: 'platforms', label: 'Runs on', novella: 'Windows download. No phone version', behind: true },
  { id: 'sync', label: 'Sync between devices', novella: 'Not yet', behind: true },
  { id: 'stage', label: 'How finished it is', novella: 'Early alpha, with rough edges', behind: true },
];

const gemini = 'https://support.google.com/gemini/answer/16821166';
const braveAi = 'https://brave.com/blog/ai-browsing/';
const edgeAi = 'https://support.microsoft.com/en-us/topic/copilot-actions-in-edge-5ed5e17e-42df-40a3-984a-20420eba86e2';
const smart = 'https://support.mozilla.org/en-US/kb/smart-window';
const operator = 'https://press.opera.com/2025/03/03/opera-browser-operator-ai-agentics/';

export const rivals: Rival[] = [
  { id: 'chrome', name: 'Chrome', cells: {
    acts: { text: 'Auto browse, with a paid Google AI plan in some regions', source: gemini },
    asks: { text: 'Designed to pause and ask', source: 'https://blog.google/products-and-platforms/products/chrome/gemini-3-auto-browse/' },
    voice: { text: 'Gemini Live, where available', source: 'https://support.google.com/chrome/answer/16283624' },
    platforms: { text: 'Windows, macOS, Linux and phones', source: 'https://support.google.com/chrome/answer/95346' },
    sync: { text: 'Yes', source: 'https://support.google.com/chrome/answer/185277' },
    stage: { text: 'Established', source: 'https://www.google.com/chrome/' },
  } },
  { id: 'edge', name: 'Edge', cells: {
    acts: { text: 'Copilot selects, scrolls and types', source: edgeAi },
    asks: { text: 'Asks you to supervise purchases, bookings and email', source: edgeAi },
    platforms: { text: 'Windows, macOS, Linux and phones', source: 'https://www.microsoft.com/en-us/edge/download' },
    sync: { text: 'Yes', source: 'https://support.microsoft.com/en-us/edge' },
    stage: { text: 'Established', source: 'https://www.microsoft.com/en-us/edge' },
  } },
  { id: 'safari', name: 'Safari', cells: {
    voice: { text: 'Spoken commands through macOS Voice Control', source: 'https://support.apple.com/guide/mac-help/mh40719/mac' },
    platforms: { text: 'Mac, iPhone and iPad', source: 'https://www.apple.com/safari/' },
    sync: { text: 'Yes, across Apple devices', source: 'https://www.apple.com/safari/' },
    stage: { text: 'Established', source: 'https://www.apple.com/safari/' },
  } },
  { id: 'firefox', name: 'Firefox', cells: {
    acts: { text: 'Smart Window (beta) helps and fills some forms, but doesn’t act for you', source: smart },
    asks: { text: 'Won’t submit forms: you do that', source: 'https://blog.mozilla.org/en/firefox/skip-the-busywork-with-smart-window/' },
    platforms: { text: 'Windows, macOS, Linux and phones', source: 'https://www.firefox.com/en-US/browsers/' },
    sync: { text: 'Yes', source: 'https://www.firefox.com/en-US/features/sync/' },
    stage: { text: 'Established', source: 'https://www.firefox.com/' },
  } },
  { id: 'brave', name: 'Brave', cells: {
    acts: { text: 'AI browsing, in early testing behind a flag', source: braveAi },
    platforms: { text: 'Windows, macOS, Linux and phones', source: 'https://brave.com/download/' },
    sync: { text: 'Yes', source: 'https://support.brave.app/hc/en-us/articles/360021218111' },
    stage: { text: 'Established', source: 'https://brave.com/' },
  } },
  { id: 'opera', name: 'Opera', cells: {
    acts: { text: 'Browser Operator, announced as a preview in 2025', source: operator },
    asks: { text: 'You can take over or cancel at any time', source: operator },
    voice: { text: 'Voice in and out with Opera AI', source: 'https://www.opera.com/features/opera-ai' },
    platforms: { text: 'Windows, macOS, Linux and phones', source: 'https://www.opera.com/download' },
    sync: { text: 'Yes', source: 'https://www.opera.com/features/sync' },
    stage: { text: 'Established', source: 'https://www.opera.com/' },
  } },
];
