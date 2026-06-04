'use strict';

// End-to-end smoke test: boot the real Express + WebSocket server with the
// offline mock backend, drive the wizard through the HTTP input API exactly
// as the browser would, and assert a real site is generated and served.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { WebSocket } = require('ws');

const { CATEGORIES } = require('../lib/schema');
const { SITES_DIR } = require('../lib/generator');
const { waitFor } = require('./helpers/drive');

const PORT = Number(process.env.TEST_PORT || 8938);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.join(__dirname, '..');

let server;
const createdBefore = new Set();

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn('node', ['server.js'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), GEN_BACKEND: 'mock', IMG_BACKEND: 'none' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const onData = (d) => {
      out += d.toString();
      if (out.includes('running at')) resolve();
    };
    server.stdout.on('data', onData);
    server.stderr.on('data', () => {});
    server.on('exit', (code) => reject(new Error(`server exited early (${code})`)));
    setTimeout(() => reject(new Error('server did not start in time')), 10000);
  });
}

async function post(pathname, body) {
  const res = await fetch(BASE + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function getState() {
  const res = await fetch(BASE + '/api/state');
  return res.json();
}

// Drive the server-side wizard from setup to review over /api/input.
async function driveToReview() {
  let state = await getState();
  while (state.phase === 'setup') {
    ({ json: { state } } = await post('/api/input', { type: 'yes' }));
  }
  let guard = 0;
  while (state.phase === 'choosing') {
    if (guard++ > 200) throw new Error('did not reach review');
    const cat = CATEGORIES[state.stepIndex];
    const first = state.option.id === cat.options[0].id;
    ({ json: { state } } = await post('/api/input', { type: cat.multi && !first ? 'no' : 'yes' }));
  }
  return state;
}

before(async () => {
  // Record pre-existing sites so cleanup only removes what this test made.
  try { for (const d of fs.readdirSync(SITES_DIR)) createdBefore.add(d); } catch {}
  await startServer();
});

after(async () => {
  if (server && !server.killed) { server.kill('SIGKILL'); }
  try {
    for (const d of fs.readdirSync(SITES_DIR)) {
      if (!createdBefore.has(d)) fs.rmSync(path.join(SITES_DIR, d), { recursive: true, force: true });
    }
  } catch {}
});

test('serves the SPA shell', async () => {
  const res = await fetch(BASE + '/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.toLowerCase().includes('<!doctype html') || html.includes('<html'));
});

test('GET /api/state returns the initial setup phase', async () => {
  const state = await getState();
  assert.equal(state.phase, 'setup');
  assert.equal(state.totalSteps, CATEGORIES.length);
});

test('full flow: drive the wizard and generate a served site', async () => {
  const review = await driveToReview();
  assert.equal(review.phase, 'review');

  // Confirm the build.
  const { json } = await post('/api/input', { type: 'yes' });
  assert.ok(['generating', 'done'].includes(json.state.phase));

  // Wait for the mock build to complete.
  const done = await waitFor(async () => {
    const s = await getState();
    return s.phase === 'done' ? s : null;
  }, { timeout: 15000 });

  const url = done.result.url;
  assert.match(url, /^\/sites\/site-/);

  // The generated page is actually served.
  const page = await fetch(BASE + url);
  assert.equal(page.status, 200);
  const pageHtml = await page.text();
  assert.match(pageHtml, /<!DOCTYPE html>/);

  // And it shows up in the gallery listing.
  const listRes = await fetch(BASE + '/api/sites');
  const list = await listRes.json();
  assert.ok(list.some((e) => e.url === url), 'new site appears in /api/sites');
});

test('/api/sites/:id/skip rejects an unknown/invalid id', async () => {
  const { status } = await post('/api/sites/not-a-site/skip', {});
  assert.equal(status, 404);
});

test('WebSocket clients receive a state snapshot on connect', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const msg = await new Promise((resolve, reject) => {
    ws.on('message', (raw) => resolve(JSON.parse(raw.toString())));
    ws.on('error', reject);
    setTimeout(() => reject(new Error('no ws message')), 5000);
  });
  ws.close();
  assert.equal(msg.kind, 'state');
  assert.ok(msg.state && msg.state.phase);
});
