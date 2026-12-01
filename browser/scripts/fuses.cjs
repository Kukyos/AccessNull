// Electron leaves cookies unencrypted on disk unless this fuse is on. Novella holds real sign-ins (some imported from
// Vivaldi), so they are sealed like Chrome seals them (DPAPI on Windows). One-way: run on the dev runtime and every build.
// node scripts/fuses.cjs [electron.exe]   (default: the dev runtime; it must not be running, Windows locks a running exe)
const path = require('path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');
const exe = process.argv[2] || path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
module.exports = file => flipFuses(file, { version: FuseVersion.V1, [FuseV1Options.EnableCookieEncryption]: true });
if (require.main === module) module.exports(exe).then(() => console.log('cookie encryption on:', exe), e => console.warn('cookie encryption NOT turned on yet (close Novella and run node scripts/fuses.cjs):', e.message)); // never fails npm install
