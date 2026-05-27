// Cross-platform resolver for a Chrome/Chromium binary to drive over CDP.
//
// Order of preference:
//   1. $CHROME_BIN (explicit override — always wins)
//   2. A Playwright chromium-headless-shell if one is installed
//   3. Well-known install locations for the current OS
//
// Returns an absolute path, or throws an Error whose message lists what was
// checked plus a copy-pasteable hint — so a failure on a headless Linux box or
// Windows says something useful instead of ENOENT deep in child_process.

const fs = require('fs');
const os = require('os');
const path = require('path');

function candidates() {
  const plat = process.platform;
  const home = os.homedir();
  const out = [];

  // Playwright's chrome-headless-shell (what CI / this repo's tests use).
  const pwRoots = [];
  if (plat === 'darwin') pwRoots.push(path.join(home, 'Library', 'Caches', 'ms-playwright'));
  else if (plat === 'win32') pwRoots.push(path.join(home, 'AppData', 'Local', 'ms-playwright'));
  else pwRoots.push(path.join(home, '.cache', 'ms-playwright'));
  for (const root of pwRoots) {
    try {
      for (const dir of fs.readdirSync(root)) {
        if (!dir.startsWith('chromium')) continue;
        const shell = plat === 'win32'
          ? path.join(root, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')
          : plat === 'darwin'
            ? path.join(root, dir, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell')
            : path.join(root, dir, 'chrome-headless-shell-linux', 'chrome-headless-shell');
        out.push(shell);
        // mac x64 variant fallback
        if (plat === 'darwin') out.push(path.join(root, dir, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'));
      }
    } catch { /* no playwright cache */ }
  }

  if (plat === 'darwin') {
    out.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    );
  } else if (plat === 'win32') {
    const pf = process.env['PROGRAMFILES'] || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const local = process.env['LOCALAPPDATA'] || path.join(home, 'AppData', 'Local');
    out.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf, 'Chromium', 'Application', 'chrome.exe'),
    );
  } else {
    out.push(
      '/usr/bin/google-chrome-stable',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/snap/bin/chromium',
    );
  }
  return out;
}

function resolveChrome() {
  const override = process.env.CHROME_BIN;
  if (override) {
    if (fs.existsSync(override)) return override;
    throw new Error(`CHROME_BIN is set to "${override}" but that file does not exist.`);
  }
  const tried = candidates();
  for (const c of tried) {
    try { if (fs.existsSync(c)) return c; } catch { /* keep looking */ }
  }
  const err = new Error(
    'No Chrome/Chromium found. Set CHROME_BIN=/path/to/chrome, or install one ' +
    '(e.g. `npx playwright install chromium-headless-shell`).\nChecked:\n  ' +
    tried.join('\n  '),
  );
  err.code = 'CHROME_NOT_FOUND';
  throw err;
}

module.exports = { resolveChrome, candidates };
