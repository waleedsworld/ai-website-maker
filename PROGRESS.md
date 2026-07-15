# AI Website Maker — Progress

A website builder where the user never types — they step through choices and
the AI generates a single-page site. Phase 2 (later): ESP32 physical controls
drive the same choices.

## Status (2026-07-15)

**Phase 1 prototype working end-to-end** (verified in mock mode via HTTP input events).

## How to run

```bash
npm install
node server.js            # uses claude CLI for generation (default)
GEN_BACKEND=mock node server.js    # deterministic template generator, no CLI
GEN_BACKEND=codex node server.js   # codex exec instead of claude
# open http://localhost:3000
```

Generated sites land in `sites/<id>/index.html` (gitignored) with a
`choices.json` alongside recording the selections.

## Architecture

- `server.js` — Express + WebSocket server. Serves the wizard UI, generated
  sites under `/sites/`, and the input API.
- `lib/schema.js` — the six choice categories (site type, vibe, palette,
  fonts, layout, sections). Sections is multi-select.
- `lib/wizard.js` — **server-authoritative state machine.** All input goes
  through `handleInput(event)` — the single abstraction ESP32 input will use.
  Event vocabulary: `{type:'nav',dir:'up'|'down'}`, `{type:'select'}`,
  `{type:'choose',index}`, `{type:'confirm'}`, `{type:'back'}`, `{type:'reset'}`.
- `lib/generator.js` — builds a prompt from the choices and shells out to
  `claude -p` (or `codex exec`) headlessly, extracts the HTML document from
  stdout, falls back to the mock on failure/timeout (GEN_TIMEOUT_MS, default 300s).
- `lib/mock-site.js` — deterministic template assembly (choices → CSS vars /
  layout variants). Always works offline.
- `public/` — dumb renderer of server state over WebSocket. Mouse clicks and
  keyboard (↑↓ Enter Space Esc) both translate to the same input events.

## ESP32 integration points (Phase 2 — shape not yet decided, ask user)

Two equivalent transports already live:
- WebSocket `ws://host:3000/ws` — send input-event JSON, receive full state
  broadcasts (could drive a small display).
- `POST /api/input` with the same JSON — fire-and-forget from firmware.
`GET /api/state` returns current state for polling.

Keyboard mapping in `public/app.js` mirrors what encoder/buttons would send:
rotate = nav, press = select, long-press = confirm, second button = back.

## Old-project assets (mapped 2026-07-15, left untracked by git)

The copied-in previous project ("Wire Touch HTML Agent") is a FastAPI
prototype of this same concept: landing pages built via physical wire-touch
button answers. Most reusable pieces:

- **ESP hardware pattern** — it's an **ESP8266** (NodeMCU), not ESP32.
  `wire_touch_detector/wire_touch_detector.ino`: WiFi station at static IP
  192.168.100.130, HTTP server, pins D1/D2/D3/D5/D6/D7 INPUT_PULLUP ("press"
  = wire shorted to GND), `GET /status` returns all pin states, `GET /events`
  is SSE (~250ms). Old server polled `/status` with debounce
  (`app.py:esp_status` line 7243, `wire_poller_loop` line 7366) and had a
  mock ESP (`/mock/status`, `/mock/press/{target}`) with the identical JSON
  shape. **Phase 2 here = poll or SSE-consume that firmware and translate pin
  transitions into our input events** (nav/select/confirm/back).
- **`wire_touch_detector/button_screen.html`** — drop-in full-screen button
  pad UI (polls `/status` every 90ms, blinks tiles + speaks on press,
  `?autostart&pins&api` deep-link).
- **`codex_output_schema.json`** — structured-output contract the old app
  used with both CLIs (`codex exec --output-schema`, `claude -p --output-format
  json --json-schema`). Its `questions[] = {id,text,yes_label,no_label}` is a
  binary-choice schema; useful if we move to schema-validated generation.
- **Prompt patterns** — `app.py:DESIGN_SYSTEM_PROMPT` (line 65, ~20-rule
  visual design system prompt) and `codex_prompt_for_state()` (line 5426);
  `NICHE_PACKS` (line 121) per-niche content packs (nav labels, headlines,
  offers, FAQs) usable as richer mock/fallback content.
- **`tools/design-finder/data/template-references/`** — 28 reference images
  with `manifest.json` + `labels.json` (industry/format taxonomy — a ready
  vocabulary for more wizard categories).
- `projects/` (117 generated sites with full `state.json`s), `static/`
  (old control/journey/decision UIs), `tools/landing_wizard.py` (terminal
  choices-only wizard: theme branches → per-section build → normalize).
- Not relevant: `HANDOVER_PROMPT.txt` and parts of `AGENT.md` describe a
  different project (Upwork bid-strategy generator); client-assets in
  design-finder data are from that.

## Decisions

- **2026-07-15: Phase 2 hardware is deferred** — user chose to continue
  software-only for now. The hardware question (reuse ESP8266 wire-touch
  firmware vs. new ESP32 + buttons/encoder) stays open; the input abstraction
  keeps it cheap.

## Software features beyond the core wizard

- `public/gallery.html` + `GET /api/sites` — browse every generated site
  (thumbnail iframes, choices, generator, timestamp).
- `public/remote.html` — **virtual hardware remote**: phone-friendly button
  pad (up/down/select/confirm/back/reset) speaking the same WebSocket events
  the ESP will; shows current step + highlighted option as a mini display.
- `lib/design-prompt.js` — the old project's DESIGN_SYSTEM_PROMPT (verbatim)
  now prefixes every CLI generation prompt; LoremFlickr photos are allowed.

## Next steps

- [ ] Compare generation quality with the design-system prompt vs. without
- [x] Test real `claude` CLI generation end-to-end (verified 2026-07-15: 30KB
      single-file site, honors choices, ~60s; codex backend still untested)
- [ ] Maybe: gallery page of previously generated sites (`sites/` already keeps them)
- [ ] Phase 2: pin down ESP32 interaction model with the user, then firmware

## Rules (from handover)

- Every choice input must flow through the one abstraction (`wizard.handleInput`).
- Never add `Co-Authored-By: Claude` to commits.
- Keep this file updated.
