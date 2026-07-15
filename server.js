// AI Website Maker — choices-only wizard server.
//
// Input sources (browser now, ESP32 later) all speak the same protocol:
//   WebSocket ws://host:3000/ws  — send input events, receive state broadcasts
//   POST /api/input              — same events over plain HTTP (fire-and-forget)
// See lib/wizard.js for the event vocabulary.

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const { Wizard } = require('./lib/wizard');
const { generateSite, SITES_DIR } = require('./lib/generator');

const PORT = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/sites', express.static(SITES_DIR));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

let statusLine = null; // transient progress message during generation

const wizard = new Wizard({
  onGenerate: async ({ selections }) => {
    const result = await generateSite(selections, {
      onStatus: (msg) => { statusLine = msg; broadcast(); },
    });
    statusLine = null;
    return result;
  },
});

function stateMessage() {
  return JSON.stringify({ kind: 'state', state: wizard.getState(), status: statusLine });
}

function broadcast() {
  const msg = stateMessage();
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg);
  }
}

function handleInput(event) {
  wizard.handleInput(event || {});
  broadcast();
  // generation is async — rebroadcast when it settles
  if (wizard.phase === 'generating') {
    const poll = setInterval(() => {
      broadcast();
      if (wizard.phase !== 'generating') clearInterval(poll);
    }, 1000);
  }
}

wss.on('connection', (ws) => {
  ws.send(stateMessage());
  ws.on('message', (raw) => {
    try { handleInput(JSON.parse(raw)); } catch { /* ignore malformed frames */ }
  });
});

// HTTP variant of the same abstraction — an ESP32 can POST {"type":"select"}.
app.post('/api/input', (req, res) => {
  handleInput(req.body);
  res.json({ ok: true, state: wizard.getState() });
});

app.get('/api/state', (_req, res) => res.json(wizard.getState()));

// Gallery: every previously generated site, newest first.
app.get('/api/sites', (_req, res) => {
  let entries = [];
  try {
    entries = fs.readdirSync(SITES_DIR)
      .filter((d) => fs.existsSync(path.join(SITES_DIR, d, 'index.html')))
      .map((d) => {
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(path.join(SITES_DIR, d, 'choices.json'), 'utf8')); } catch {}
        return { id: d, url: `/sites/${d}/`, ...meta };
      })
      .sort((a, b) => (b.createdAt || b.id).localeCompare(a.createdAt || a.id));
  } catch { /* no sites dir yet */ }
  res.json(entries);
});

server.listen(PORT, () => {
  console.log(`AI Website Maker running at http://localhost:${PORT}`);
  console.log(`Generator backend: ${process.env.GEN_BACKEND || 'claude'} (set GEN_BACKEND=mock|claude|codex)`);
});
