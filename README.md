# AI Website Maker 🐕

A website builder where nobody types — not even a human. The operator answers
**yes/no questions** (the two buttons are designed to be pressed by a **dog**;
an ESP two-button pad is the planned hardware), and the AI designs, writes,
illustrates, and polishes a complete single-page website.

The end goal: a dog "builds" a genuinely beautiful, Pinterest-worthy website
live, in the 3–5 minutes it takes it to press the buttons.

## How a session works

1. **Setup**: pick a speed — Fast / Balanced / Best (Haiku / Sonnet / Opus).
2. The wizard proposes one option at a time ("Pick a vibe — *Playful*?").
   **Yes** accepts, **no** proposes the next. Six categories: site type, vibe,
   palette, typography, layout, sections.
3. **Speculative dog-mode**: the moment the first three core choices land
   (site type, vibe, palette), the design starts building with tasteful
   assumptions for the rest, and three on-brand photos start generating —
   all while the dog is still deliberating.
4. On the final yes, the site **opens immediately** with the speculative
   design. A pill on the live page narrates the refine ("Applying Fonts:
   Rounded… Adding gallery…") as the late choices are folded in, the
   pre-generated images attach, and the page reloads itself final.
5. While any build runs, the wizard shows the page **forming live** — the
   design streams into a fullscreen preview under a transparent loading veil.

## The generation pipeline

| Stage | What happens | Tiers |
|---|---|---|
| 1. Design | `claude` CLI writes the full HTML/CSS from an architecture-first prompt: one of five mandatory page skeletons (poster stack, split canvas, collage pile, editorial spread, diagonal flow), two random wildcards from a 36-move design deck, structure rules, and a machine-readable design brief in a meta tag | all |
| 1.5 Architecture audit | A revision pass checks six named violations (band skeletons, divider misuse, repeated headers, grid sameness, image dupes, motif abandonment) and restructures | Balanced/Best |
| 2. Images | `codex` CLI's GPT image tool generates real photos per placeholder, with the design brief injected so every image lives in the site's exact palette; failed slots retry, then reuse | all |
| 3. Visual polish | Headless Chrome captures true full-page desktop + mobile renders; claude *views* them and fixes what only eyes catch (dead zones, invisible ghost type, template moments, caption mismatches); up to 2 rounds with a SHIP-IT early exit | Balanced/Best |

Sites ship instantly with placeholders when images are pending — a bottom
pill on the page shows progress, hot-swaps each finished image in, offers
**Skip images**, and reloads once when final.

## Design quality: the campaign

The pipeline was built by an 11-round agentic loop: generate → art-director
judges score the rendered page (0–10 "would a designer pin this?") → every
finding becomes a permanent prompt rule or pipeline stage → repeat.

Score trajectory on a fixed benchmark config: **5 → 7 → 7 → 8/10**, with
architecture compliance 4 → 9 and asset-theme match consistently 8–9 after
the design-brief → image-prompt injection. Key lessons are recorded in
[PROGRESS.md](PROGRESS.md); the decisive one: *text rules plateau — the
model must see its own render to pass 7/10.*

## Showcase

Full sample sites live in [`showcase/`](showcase/) (open their `index.html`
directly); full-page renders below.

| | |
|---|---|
| **Marée — porthole system** (8/10 milestone; sonnet full pipeline) — brass porthole as a total design system: riveted CSS porthole hero, contact heading set inside a porthole over a night exterior, ghost 41°N coordinates. [`showcase/maree-porthole`](showcase/maree-porthole) | ![Marée](docs/renders/maree-porthole.png) |
| **Marée — tide gauge** (final benchmark: compliance 9, assets 9, zero duplicate images) — a fixed brass tide-gauge scroll instrument tracking the page, echoed in five components. | ![Tide gauge](docs/renders/tide-gauge.png) |
| **Sherbet Studios** (poster-stack breakthrough) — five full-viewport poster scenes: Kodachrome hero, ROLL NO. 076 filmstrip slashing at −3°, perforated ticket contact. | ![Sherbet](docs/renders/sherbet-poster.png) |
| **Canopy** (playful forest startup) — pure-CSS tree-ring brand motif, page-wide duotone system grading every photo into the palette. [`showcase/canopy-forest`](showcase/canopy-forest) | ![Canopy](docs/renders/canopy-forest.png) |
| **Forge** (fast tier, single 3-min haiku pass) — what Fast mode produces: stacked mono poster hero, numbered bento, inverted CTA scene. [`showcase/forge-fast`](showcase/forge-fast) | ![Forge](docs/renders/forge-fast.png) |

## Run

```bash
npm install
node server.js          # http://localhost:3000
```

Requires the [`claude`](https://claude.com/claude-code) CLI installed and
logged in (generation runs locally through it — no API key), and the `codex`
CLI for real photo generation.

### Pages

- `/` — the yes/no wizard (keyboard: Y/→ yes, N/← no, Esc undo)
- `/remote.html` — phone-friendly two-button pad driving the same wizard
- `/gallery.html` — every site generated so far (kept in `sites/`, gitignored)

### Environment knobs

| Var | Default | Meaning |
|---|---|---|
| `GEN_BACKEND` | `claude` | `claude` \| `codex` \| `mock` (offline templates) |
| `IMG_BACKEND` | `codex` | `codex` (real photos) \| `cli` (SVG art) \| `openai` \| `none` |
| `GEN_TIMEOUT_MS` | `600000` | per-CLI-call timeout |
| `POLISH_ROUNDS` | `2` | visual polish iterations |
| `VISUAL_PASS` | on | `0` disables the polish stage |
| `FULL_PIPELINE` | off | `1` gives Fast/haiku the audit+polish passes |
| `SECTIONED` | off | `1` enables experimental parallel section generation (measured slower — see PROGRESS.md) |
| `FORCE_ARCH` | random | pin a page architecture by prefix, e.g. `poster` |
| `CODEX_MODEL` | account default | codex model override |
| `OPENAI_IMAGE_API_KEY` | — | only for `IMG_BACKEND=openai` (+ optional `OPENAI_IMAGE_BASE_URL` / `OPENAI_IMAGE_MODEL`) |
| `PORT` | `3000` | server port |

### Timings (measured)

- **Fast (haiku)**: site browsable ~3 min; with dog-mode speculation the open
  is **0 s** after the last click on a 3–5 min session (validated across 5
  simulated dog scenarios: mind-change, impatient, mid-session reset, slow).
- **Balanced (sonnet)**: ~15 min average for the full audit+polish pipeline.
- Codex photos: ~2 min each, two in parallel, retry on failure.

## How input works (and the hardware plan)

The wizard state machine lives on the server (`lib/wizard.js`); browsers are
dumb renderers. Every input source sends the same events —
`{"type":"yes"}` `{"type":"no"}` `{"type":"back"}` `{"type":"reset"}` — over
WebSocket (`/ws`) or `POST /api/input`, and receives full-state broadcasts.
The speed pick is just the first yes/no step, so two buttons drive everything.

Physical hardware (an ESP with two buttons) can therefore drive the wizard
by POSTing two JSON events — no app changes needed. `PROGRESS.md` documents
the plan and the prior ESP8266 firmware this maps to. (Hardware is currently
parked by choice; the software side is ready for it.)

## Project layout

```
server.js             express + ws server, wizard state, speculative wiring
lib/wizard.js         yes/no state machine (THE input abstraction)
lib/generator.js      the whole pipeline: prompts, stages, speculation, widgets
lib/wildcards.js      36-move creative deck + 5 page architectures
lib/design-prompt.js  base design-craft system prompt
lib/schema.js         the six question categories
lib/images.js         optional GPT image API backend (IMG_BACKEND=openai)
lib/mock-site.js      deterministic fallback / instant-draft generator
scripts/screenshot.js CDP full-page capture (svh-safe; powers the polish stage)
scripts/gen-test.js   one-shot generation harness
scripts/polish-test.js re-run visual polish on an existing site
public/               wizard UI (live preview veil), gallery, remote
showcase/             curated sample sites (tracked)
docs/renders/         full-page renders used above
PROGRESS.md           running engineering log: campaigns, decisions, results
sites/                all generated sites (gitignored)
```
