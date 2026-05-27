#!/usr/bin/env node
// Full-page screenshot with correct viewport proportions (svh/vh intact):
//   node scripts/screenshot.js <file-or-url> <out.png> [width height]
// Drives headless Chrome over CDP; captureBeyondViewport gives the full page
// at a real 1440x900 viewport instead of a giant distorting window.

const { spawn } = require('child_process');
const fs = require('fs');
const WebSocket = require('ws');
const { resolveChrome } = require('../lib/chrome-path');

const [, , target, out, w = '1440', h = '900'] = process.argv;
if (!target || out === undefined || target === '--help' || target === '-h') {
  console.error('usage: screenshot.js <file-or-url> <out.png> [w h]');
  console.error('  Drives headless Chrome over CDP for a full-page screenshot.');
  console.error('  Set CHROME_BIN to pick a specific Chrome/Chromium binary.');
  process.exit(target === '--help' || target === '-h' ? 0 : 1);
}

let CHROME;
try { CHROME = resolveChrome(); } catch (e) { console.error('FAIL', e.message); process.exit(1); }

const url = target.startsWith('http') || target.startsWith('file:') ? target : `file://${require('path').resolve(target)}`;

const chrome = spawn(CHROME, [
  '--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--window-size=${w},${h}`, '--remote-debugging-port=0', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

let wsUrl = '';
chrome.stderr.on('data', (d) => {
  const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
  if (m && !wsUrl) { wsUrl = m[1]; run().catch(fail); }
});
setTimeout(() => { if (!wsUrl) fail(new Error('chrome did not expose devtools')); }, 15000);

function fail(err) { console.error('FAIL', err.message); chrome.kill(); process.exit(1); }

async function run() {
  const browser = await connect(wsUrl);
  const { targetId } = (await browser.send('Target.createTarget', { url: 'about:blank' }));
  const page = await connect(wsUrl.replace(/\/devtools\/.*$/, `/devtools/page/${targetId}`));

  await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: Number(w), height: Number(h), deviceScaleFactor: 1, mobile: false,
  });
  const loaded = new Promise((res) => page.on('Page.loadEventFired', res));
  await page.send('Page.navigate', { url });
  await loaded;
  await new Promise((r) => setTimeout(r, 2500)); // fonts/images settle

  const { data } = await page.send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
  });
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  console.log(out);
  chrome.kill();
  process.exit(0);
}

function connect(addr) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(addr, { maxPayload: 256 * 1024 * 1024 });
    let id = 0;
    const pending = new Map();
    const listeners = new Map();
    socket.on('open', () => resolve({
      send: (method, params = {}) => new Promise((res, rej) => {
        const mid = ++id;
        pending.set(mid, { res, rej });
        socket.send(JSON.stringify({ id: mid, method, params }));
      }),
      on: (event, cb) => listeners.set(event, cb),
    }));
    socket.on('message', (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        listeners.get(msg.method)(msg.params);
      }
    });
    socket.on('error', reject);
  });
}
