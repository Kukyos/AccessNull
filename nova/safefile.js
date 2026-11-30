// Encrypted files that must never be lost: settings (main.js) and saved logins (vault.js).
import fs from 'node:fs';

// { data } when it opened, { unreadable: true } when the file is there but would not open (a locked keyring, another login)
export function readSealed(file, open) {
  let raw;
  try { raw = fs.readFileSync(file); } catch (e) { return { data: null, unreadable: e.code !== 'ENOENT' }; }
  try { return { data: JSON.parse(open(raw)), unreadable: false }; } catch { return { data: null, unreadable: true }; }
}

// sealed is made by the caller first, so a computer that can't encrypt throws before anything on disk is touched.
// An unreadable file is set aside, not overwritten; the new one replaces the old in one step, so a crash leaves a whole file.
export function writeSealed(file, sealed, { unreadable = false } = {}) {
  if (unreadable && fs.existsSync(file)) fs.copyFileSync(file, `${file}.unreadable-${Date.now()}`, fs.constants.COPYFILE_EXCL);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, sealed);
  try { fs.renameSync(tmp, file); }
  catch { fs.copyFileSync(tmp, file); fs.rmSync(tmp, { force: true }); } // Windows: another program has it open for a moment
}
