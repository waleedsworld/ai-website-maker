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

## Old-project assets

The user copied a previous project into this folder (app.py, tools/,
wire_touch_detector/ with an ESP32 .ino, design-finder skill, projects/,
workspaces/…). It is left untracked by git (junk dirs gitignored) until we
decide what to reuse. Notably relevant: `wire_touch_detector/*.ino`
(existing ESP32 comms pattern) and `tools/design-finder/` (design reference
assets that could seed better generation prompts).

## Next steps

- [ ] Decide what to reuse from the old project's assets
- [ ] Test real `claude` CLI generation end-to-end (only mock verified so far)
- [ ] Maybe: gallery page of previously generated sites (`sites/` already keeps them)
- [ ] Phase 2: pin down ESP32 interaction model with the user, then firmware

## Rules (from handover)

- Every choice input must flow through the one abstraction (`wizard.handleInput`).
- Never add `Co-Authored-By: Claude` to commits.
- Keep this file updated.
