// The right-click menus, as plain lists. Pure: what was clicked and a set of actions in, menu items out, so they can be tested
// without a window. main.js pops them up as native menus (screen readers read those).
const sep = { type: 'separator' };
const http = u => /^https?:/i.test(u || '');
export const short = (s, n = 30) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const amp = s => s.replace(/&/g, '&&'); // a single & in a native menu underlines the next letter and disappears
// the shortcut is only shown: keys() in main.js does the work, so the menu must not register it too
const key = accelerator => ({ accelerator, registerAccelerator: false });
export const tidy = items => items.filter((x, i, a) => !(x.type === 'separator' && (i === 0 || i === a.length - 1 || a[i - 1].type === 'separator')));

// p: Electron's context-menu params. s: { canBack, canForward, loading, muted, zoom, private, bookmarked, web, app }. do: actions, one per item.
export function pageItems(p, s, act) {
  const items = [], add = (...x) => items.push(...x, sep);
  const password = p.formControlType === 'input-password'; // nothing typed there goes to Nova, a search or the clipboard
  const sel = password ? '' : (p.selectionText || '').trim();
  const link = p.linkURL || '', mail = /^mailto:/i.test(link), tel = /^tel:/i.test(link), js = /^javascript:/i.test(link);
  const image = p.mediaType === 'image', av = p.mediaType === 'video' || p.mediaType === 'audio', src = p.srcURL || '';
  const f = p.editFlags || {}, m = p.mediaFlags || {};

  if (p.isEditable && p.misspelledWord) add(
    ...(p.dictionarySuggestions?.length ? p.dictionarySuggestions.slice(0, 5).map(w => ({ label: amp(w), click: () => act.spell(w) })) : [{ label: 'No spelling suggestions', enabled: false }]),
    { label: 'Add to dictionary', click: () => act.learn(p.misspelledWord) });

  if (link && !js) {
    if (mail || tel) add({ label: mail ? 'Write an email to this address' : 'Call this number', click: () => act.external(link) },
      { label: mail ? 'Copy email address' : 'Copy phone number', click: () => act.copyText(decode(link.replace(/^(mailto|tel):/i, '').split('?')[0])) });
    else if (http(link)) add({ label: 'Open link in new tab', click: () => act.open(link, { activate: false }) },
      { label: 'Open link and go to it', click: () => act.open(link, { activate: true }) },
      { label: 'Open link in private tab', click: () => act.open(link, { private: true }) }, sep,
      { label: 'Save link as…', click: () => act.saveUrl(link) },
      { label: 'Copy link address', click: () => act.copyText(link) },
      { label: 'Copy link text', enabled: !!p.linkText?.trim(), click: () => act.copyText(p.linkText.trim()) },
      { label: 'Bookmark this link', click: () => act.bookmarkLink(link, p.linkText?.trim() || link) },
      { label: 'Ask Nova about this link', enabled: !s.private, click: () => act.ask(`What is this link on the page I'm on, and where does it go? "${short(p.linkText || link, 120)}" (${link.slice(0, 300)})`) });
    else if (s.ours && act.canOpen(link)) add({ label: 'Open link in new tab', click: () => act.open(link, { activate: false }) });
  }
  if (image) add(
    { label: 'Open image in new tab', enabled: act.canOpen(src), click: () => act.open(src, { activate: false }) },
    { label: 'Save image', click: () => act.download(src) }, { label: 'Save image as…', click: () => act.saveUrl(src) },
    { label: 'Copy image', enabled: p.hasImageContents !== false, click: () => act.copyImage() },
    { label: 'Copy image address', enabled: !!src, click: () => act.copyText(src) },
    ...(p.altText ? [{ label: 'Copy image description', click: () => act.copyText(p.altText) }] : []),
    { label: 'Search the web for this image', enabled: http(src) && !s.private, click: () => act.open('https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(src), { activate: true }) },
    { label: 'Ask Nova what this image shows', enabled: !s.private, click: () => act.ask('Describe the image I just right-clicked on this page.') });
  if (av) add(
    { label: m.isPaused ? 'Play' : 'Pause', enabled: !m.inError, click: () => act.media('play') },
    { label: m.isMuted ? 'Unmute' : 'Mute', enabled: m.hasAudio !== false, click: () => act.media('mute') },
    { label: 'Loop', type: 'checkbox', checked: !!m.isLooping, enabled: m.canLoop !== false, click: () => act.media('loop') },
    { label: 'Show controls', type: 'checkbox', checked: !!m.isControlsVisible, enabled: m.canToggleControls !== false, click: () => act.media('controls') },
    { label: 'Speed', submenu: [0.5, 0.75, 1, 1.25, 1.5, 2].map(n => ({ label: n === 1 ? 'Normal' : n + '×', click: () => act.media('speed', n) })) },
    ...(p.mediaType === 'video' ? [{ label: 'Picture in picture', enabled: m.canShowPictureInPicture !== false, click: () => act.media('pip') }] : []), sep,
    { label: `Open ${p.mediaType} in new tab`, enabled: http(src), click: () => act.open(src, { activate: false }) },
    { label: `Save ${p.mediaType} as…`, enabled: http(src), click: () => act.saveUrl(src) },
    { label: `Copy ${p.mediaType} address`, enabled: http(src), click: () => act.copyText(src) });

  if (p.isEditable) add(
    ...(act.emoji ? [{ label: 'Emoji and symbols', click: () => act.emoji() }, sep] : []),
    { label: 'Undo', enabled: f.canUndo !== false, ...key('CmdOrCtrl+Z'), click: () => act.edit('undo') }, { label: 'Redo', enabled: f.canRedo !== false, ...key('CmdOrCtrl+Shift+Z'), click: () => act.edit('redo') }, sep,
    { label: 'Cut', enabled: !password && f.canCut !== false, ...key('CmdOrCtrl+X'), click: () => act.edit('cut') },
    { label: 'Copy', enabled: !password && f.canCopy !== false, ...key('CmdOrCtrl+C'), click: () => act.edit('copy') },
    { label: 'Paste', enabled: f.canPaste !== false, ...key('CmdOrCtrl+V'), click: () => act.edit('paste') },
    { label: 'Paste as plain text', enabled: f.canPaste !== false, ...key('CmdOrCtrl+Shift+V'), click: () => act.edit('pasteAndMatchStyle') },
    { label: 'Delete', enabled: f.canDelete !== false, click: () => act.edit('delete') },
    { label: 'Select all', enabled: f.canSelectAll !== false, ...key('CmdOrCtrl+A'), click: () => act.edit('selectAll') });
  else if (sel) add({ label: 'Copy', ...key('CmdOrCtrl+C'), click: () => act.edit('copy') });
  if (sel && !s.app) {
    const at = /^(https?:\/\/\S+|[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?)$/i.test(sel) ? (http(sel) ? sel : 'https://' + sel) : '';
    add(...(at ? [{ label: `Go to ${amp(short(sel, 40))}`, click: () => act.open(at, { activate: true }) }] : []),
      { label: `Search the web for “${amp(short(sel))}”`, click: () => act.search(sel) },
      { label: 'Translate this', enabled: !s.private, click: () => act.open('https://translate.google.com/?sl=auto&tl=en&op=translate&text=' + encodeURIComponent(sel.slice(0, 1500)), { activate: true }) },
      { label: 'Ask Nova about this', enabled: !s.private, click: () => act.ask(`Explain this, from the page I'm on: "${sel.slice(0, 600)}"`) },
      { label: 'Read this out loud', click: () => act.read(sel.slice(0, 2000)) },
      { label: 'Print…', click: () => act.print() });
  }
  if (!link && !image && !av && !sel && !p.isEditable) {
    add({ label: 'Back', enabled: s.canBack, ...key('Alt+Left'), click: () => act.back() }, { label: 'Forward', enabled: s.canForward, ...key('Alt+Right'), click: () => act.forward() },
      s.loading ? { label: 'Stop loading', click: () => act.stop() } : { label: 'Reload', ...key('CmdOrCtrl+R'), click: () => act.reload() },
      { label: 'Reload without the saved copy', ...key('CmdOrCtrl+Shift+R'), click: () => act.hardReload() });
    add({ label: s.bookmarked ? 'Remove bookmark' : 'Bookmark this page', enabled: s.web, ...key('CmdOrCtrl+D'), click: () => act.bookmarkPage() },
      { label: 'Copy page address', enabled: s.web, click: () => act.copyText(s.url) },
      { label: 'Save page as…', enabled: s.web, ...key('CmdOrCtrl+S'), click: () => act.savePage() }, { label: 'Save page as PDF', click: () => act.pdf() }, { label: 'Print…', ...key('CmdOrCtrl+P'), click: () => act.print() });
    add({ label: 'Find on page…', enabled: s.tab !== false, ...key('CmdOrCtrl+F'), click: () => act.find() }, { label: 'Select all', ...key('CmdOrCtrl+A'), click: () => act.edit('selectAll') },
      { label: `Zoom (${s.zoom}%)`, submenu: [{ label: 'Zoom in', ...key('CmdOrCtrl+Plus'), click: () => act.zoom('in') }, { label: 'Zoom out', ...key('CmdOrCtrl+-'), click: () => act.zoom('out') }, { label: 'Normal size', ...key('CmdOrCtrl+0'), click: () => act.zoom('reset') }] },
      { label: s.muted ? 'Unmute this site' : 'Mute this site', click: () => act.mute() },
      { label: 'Full screen', ...key('F11'), click: () => act.fullscreen() });
    if (!s.app) add({ label: 'Ask Nova about this page', enabled: !s.private, click: () => act.ask('What is this page about? Briefly.') });
  }
  if (http(p.frameURL) && p.frameURL !== p.pageURL && !s.app) add({ label: 'This frame', submenu: [
    { label: 'Open frame in new tab', click: () => act.open(p.frameURL, { activate: false }) }, { label: 'Reload frame', click: () => act.reloadFrame() }, { label: 'Copy frame address', click: () => act.copyText(p.frameURL) }] });
  add(...(s.web && !s.app ? [{ label: 'View page source', ...key('CmdOrCtrl+U'), click: () => act.source() }] : []), { label: 'Inspect', click: () => act.inspect() });
  return tidy(items);
}
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

// right-click on a tab. n: { left, right, others } = how many tabs "close" would take (pinned ones are kept)
export function tabItems(i, s, act) {
  const web = http(i.url);
  return tidy([
    { label: 'New tab beside this one', click: () => act.newBeside() },
    { label: 'New private tab', ...key('CmdOrCtrl+Shift+N'), click: () => act.newPrivate() }, sep,
    i.status === 'loading' ? { label: 'Stop loading', click: () => act.stop() } : { label: 'Reload', ...key('CmdOrCtrl+R'), click: () => act.reload() },
    { label: 'Duplicate', click: () => act.duplicate() },
    { label: i.pinned ? 'Unpin' : 'Pin', click: () => act.pin() },
    { label: i.muted ? 'Unmute site' : 'Mute site', click: () => act.mute() },
    { label: i.group ? 'Remove from group' : 'Add to a new group', click: () => act.group() },
    ...(s.groups.length ? [{ label: 'Add to group', submenu: s.groups.map(g => ({ label: amp(g), click: () => act.joinGroup(g) })) }] : []), sep,
    { label: 'Move left', enabled: s.canLeft, ...key('CmdOrCtrl+Shift+PageUp'), click: () => act.move(-1) },
    { label: 'Move right', enabled: s.canRight, ...key('CmdOrCtrl+Shift+PageDown'), click: () => act.move(1) }, sep,
    { label: 'Copy address', enabled: web, click: () => act.copy() },
    { label: s.bookmarked ? 'Remove bookmark' : 'Bookmark this tab', enabled: web, click: () => act.bookmark() },
    { label: 'Add to the sidebar', enabled: web, click: () => act.sidebar() }, sep,
    { label: 'Close', ...key('CmdOrCtrl+W'), click: () => act.close() },
    { label: 'Close other tabs', enabled: s.others > 0, click: () => act.closeOthers() },
    { label: 'Close tabs to the right', enabled: s.right > 0, click: () => act.closeRight() },
    { label: 'Close tabs to the left', enabled: s.left > 0, click: () => act.closeLeft() },
    { label: 'Reopen closed tab', enabled: s.canReopen, ...key('CmdOrCtrl+Shift+T'), click: () => act.reopen() },
  ]);
}
// right-click on a bookmark, in the bar or the sidebar (history rows have no "remove" here)
export function linkItems(act, { removable = true } = {}) {
  return tidy([
    { label: 'Open', click: () => act.here() }, { label: 'Open in new tab', click: () => act.tab() }, { label: 'Open in private tab', click: () => act.private() }, sep,
    { label: 'Copy address', click: () => act.copy() }, ...(removable ? [{ label: 'Remove bookmark', click: () => act.remove() }] : []),
  ]);
}
