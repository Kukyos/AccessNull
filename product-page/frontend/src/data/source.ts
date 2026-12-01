import { REPO } from './release';

/** Linux and macOS have no packaged build: these are the repository's current source. */
export const source = { tar: `${REPO}/archive/refs/heads/main.tar.gz`, zip: `${REPO}/archive/refs/heads/main.zip` };
// Electron arrives on its first run. The installer's own cookie-encryption step looks for electron.exe, so Linux names the file.
const linux = (c: string) => c.replace('npm start', 'npx electron --version\nnode scripts/fuses.cjs node_modules/electron/dist/electron\nnpm start');
const build = 'cd AccessNull-main/browser\nnpm install\nnpm run fetch-model\nnpm start';
const archive = `curl -fL ${source.tar} | tar xz\n${build}`;
const git = `git clone --depth 1 ${REPO}.git\n${build.replace('AccessNull-main', 'AccessNull')}`;
export const commands = {
  macos: { archive, git },
  linux: { archive: linux(archive), git: linux(git) },
  node: {
    'Arch, Omarchy': 'sudo pacman -S --needed nodejs npm curl git tar bzip2 gnome-keyring',
    'Debian, Ubuntu': 'sudo apt install curl git bzip2 gnome-keyring',
    Fedora: 'sudo dnf install nodejs npm curl git bzip2 gnome-keyring',
  },
};
