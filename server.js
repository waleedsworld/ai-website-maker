#!/usr/bin/env node
// AI Website Maker — a website builder driven entirely by YES/NO choices.
//
// Input sources (browser now, two hardware buttons later) all speak the same
// protocol — see lib/wizard.js for the event vocabulary:
//   WebSocket ws://host:3000/ws  — send input events, receive state broadcasts
//   POST /api/input              — same events over plain HTTP

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const { Wizard } = require('./lib/wizard');
const { generateSite, speculativeStart, speculativeFinish, speculativeDiscard, SITES_DIR } = require('./lib/generator');
const { buildSiteZip } = require('./lib/export');
const { computeInsights } = require('./lib/insights');

// Read every finished site's choices.json off disk (newest first). Shared by
// the gallery and insights routes.
function readSites() {
  try {
    return fs.readdirSync(SITES_DIR)
      .filter((d) => fs.existsSync(path.join(SITES_DIR, d, 'index.html')))
      .map((d) => {
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(path.join(SITES_DIR, d, 'choices.json'), 'utf8')); } catch {}
        return { id: d, url: `/sites/${d}/`, ...meta };
      })
      .sort((a, b) => (b.createdAt || b.id).localeCompare(a.createdAt || a.id));
  } catch { return []; }
}

const PORT = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/sites', express.static(SITES_DIR));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

let statusLine = null; // transient progress message while generating
let previewUrl = null; // live build preview (the page forming in realtime)

const wizard = new Wizard({
  onGenerate: async ({ selections, model }) => {
    try {
      // If a speculative build has been running since the core choices
      // landed, the site opens near-instantly and refines itself on-page.
      const spec = await speculativeFinish(selections, {
        model,
        onStatus: (msg) => { statusLine = msg; broadcast(); },
      }).catch(() => null);
      if (spec) return spec;

      return await generateSite(selections, {
        model,
        deferImages: true, // ship the page fast; images land live on the site
        onStatus: (msg) => { statusLine = msg; broadcast(); },
        onPreview: (url) => { previewUrl = url; broadcast(); },
      });
    } finally {
      statusLine = null; // wizard fires onChange -> broadcast right after
      previewUrl = null;
    }
  },
  onChange: () => broadcast(),
});

function stateMessage() {
  return JSON.stringify({ kind: 'state', state: wizard.getState(), status: statusLine, previewUrl });
}

function broadcast() {
  const msg = stateMessage();
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

function handleInput(event) {
  wizard.handleInput(event);
  // Buttons are pressed slowly (dog-operated): once the core choices exist,
  // start designing + pre-generating images so the finish feels instant.
  if (event.type === 'reset') speculativeDiscard();
  else if (wizard.phase === 'choosing' || wizard.phase === 'review') {
    speculativeStart(wizard.selections, wizard.model);
  }
  broadcast();
}

wss.on('connection', (ws) => {
  ws.send(stateMessage());
  ws.on('message', (raw) => {
    try { handleInput(JSON.parse(raw)); } catch { /* ignore malformed frames */ }
  });
});

app.post('/api/input', (req, res) => {
  handleInput(req.body);
  res.json({ ok: true, state: wizard.getState() });
});

app.get('/api/state', (_req, res) => res.json(wizard.getState()));

// The on-page loader's skip button: stop generating the remaining images.
app.post('/api/sites/:id/skip', (req, res) => {
  const { id } = req.params;
  if (!/^site-[A-Za-z0-9-]+$/.test(id) || !fs.existsSync(path.join(SITES_DIR, id))) {
    return res.status(404).json({ ok: false });
  }
  fs.writeFileSync(path.join(SITES_DIR, id, '.skip-images'), '1');
  res.json({ ok: true });
});

// Export a generated site as a clean, deployable ZIP (index.html + assets/,
// the live image-loader widget stripped) so it can be hosted anywhere.
app.get('/api/sites/:id/export', (req, res) => {
  const { id } = req.params;
  const dir = path.join(SITES_DIR, id);
  if (!/^site-[A-Za-z0-9-]+$/.test(id) || !fs.existsSync(path.join(dir, 'index.html'))) {
    return res.status(404).json({ ok: false, error: 'site not found' });
  }
  try {
    const { buffer, filename } = buildSiteZip(dir, id);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err.message || err) });
  }
});

// Gallery: every previously generated site, newest first.
app.get('/api/sites', (_req, res) => res.json(readSites()));

// Insights: aggregate stats across every generated site for the dashboard.
app.get('/api/insights', (_req, res) => res.json(computeInsights(readSites())));

server.listen(PORT, () => {
  console.log(`AI Website Maker running at http://localhost:${PORT}`);
  console.log(`Backends — site: ${process.env.GEN_BACKEND || 'claude'} (GEN_BACKEND=claude|codex|mock), images: ${process.env.IMG_BACKEND || 'codex'} (IMG_BACKEND=codex|cli|openai|none)`);
});
