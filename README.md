# AI Website Maker

A website builder where you never type — you answer **yes/no questions** and
the AI builds a single-page site from your answers.

First you pick a generation **speed** (Fast/Balanced/Best → Haiku/Sonnet/Opus).
Then the wizard proposes one option at a time ("Pick a vibe — *Minimal*?"):
**yes** accepts it, **no** proposes the next option. After the six categories
(site type, vibe, palette, typography, layout, sections) one last yes builds
the site: the chosen model designs the HTML with image placeholders, then a
second pass draws each image and fills them in.

The default speed is **Fast (Haiku)** — quickest, ~1 min per CLI call.

## Run

```bash
npm install
node server.js
# open http://localhost:3000
```

Requires the [`claude`](https://claude.com/claude-code) CLI (or `codex`)
installed and logged in — generation runs through it locally, no API key.

| Env var | Values | Default | |
|---|---|---|---|
| `GEN_BACKEND` | `claude` `codex` `mock` | `claude` | who designs the HTML (`mock` = offline templates) |
| `IMG_BACKEND` | `cli` `openai` `none` | `cli` | who fills image placeholders (`cli` = SVG art by the same CLI) |
| `GEN_TIMEOUT_MS` | ms | `300000` | per-CLI-call timeout |
| `PORT` | port | `3000` | |

`IMG_BACKEND=openai` needs a GPT image API key (`OPENAI_IMAGE_API_KEY`, plus
optional `OPENAI_IMAGE_BASE_URL` / `OPENAI_IMAGE_MODEL`).

## Pages

- `/` — the yes/no wizard (keyboard: Y/→ yes, N/← no, Esc undo)
- `/remote.html` — phone-friendly two-button pad driving the same wizard
- `/gallery.html` — every site generated so far (kept in `sites/`)

## How input works (and the hardware plan)

The wizard state machine lives on the server (`lib/wizard.js`); browsers are
dumb renderers. Every input source sends the same events —
`{"type":"yes"}` `{"type":"no"}` `{"type":"back"}` `{"type":"reset"}` — over
WebSocket (`/ws`) or `POST /api/input`, and receives full-state broadcasts.
The speed pick is just the first yes/no step, so two buttons drive it too.

That means physical hardware (ESP with two buttons) can drive the wizard
later by POSTing two JSON events — no changes to the app. `PROGRESS.md`
documents the plan and the previous project's ESP8266 firmware this maps to.

## Layout

```
server.js          Express + WebSocket server, input API, gallery API
lib/schema.js      the six choice categories
lib/wizard.js      yes/no state machine (THE input abstraction)
lib/generator.js   two-stage generation: CLI HTML design → image fill
lib/design-prompt.js  design-craft system prompt injected into every design call
lib/images.js      optional GPT image backend (IMG_BACKEND=openai)
lib/mock-site.js   offline deterministic generator / fallback
public/            wizard UI, remote, gallery
sites/             generated sites (gitignored)
```
