<h1 align="center">AI Website Maker 🐕</h1>

<p align="center"><em>A website builder where nobody types — not even a human.</em></p>

<p align="center">
  <a href="https://nodejs.org"><img alt="Node.js" src="https://img.shields.io/badge/node-%E2%89%A522-339933?logo=node.js&logoColor=white"></a>
  <a href="https://expressjs.com"><img alt="Express 5" src="https://img.shields.io/badge/express-5-000000?logo=express&logoColor=white"></a>
  <a href="https://github.com/websockets/ws"><img alt="WebSocket" src="https://img.shields.io/badge/realtime-ws-1f6feb"></a>
  <img alt="Tests" src="https://img.shields.io/badge/tests-40%20passing-00d4aa">
  <a href="#-project-layout"><img alt="No build step" src="https://img.shields.io/badge/build-none%20(vanilla%20JS)-00d4aa"></a>
  <a href="#-run-it-in-30-seconds"><img alt="Offline demo" src="https://img.shields.io/badge/offline%20demo-mock%20backend-e85d47"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-7c5cff"></a>
</p>

<p align="center">
  <img src="docs/media/demo.gif" alt="Answering YES / NO questions while the AI designs a full website live" width="860">
</p>

The operator answers **yes/no questions** — the two buttons are designed to be
pressed by a **dog** (an ESP two-button pad is the planned hardware) — and the
AI designs, writes, illustrates, and polishes a complete single-page website.
No prompt box. No text field. No opposable thumbs required.

The end goal: a good boy "builds" a genuinely beautiful, Pinterest-worthy
website live, in the 3–5 minutes it takes to press the buttons. Every choice is
a fork in the road; the AI takes it from there.

> **Live demo:** _deploying soon._ In the meantime the whole thing runs offline
> in one command — see [Run it in 30 seconds](#-run-it-in-30-seconds).

---

## 🦴 What's new in this release

Eight parallel tracks of work landed — the app went from "cool demo" to
"actually shippable." Highlights:

| ✨ | Feature | Where |
|---|---|---|
| 📦 | **Export any site as a deployable ZIP** — one click bundles `index.html` (live image-loader stripped), real `assets/`, and an `about.txt` of the yes/no choices. Drop it on Netlify / Cloudflare Pages / GitHub Pages / S3. Store-only ZIP, **zero new dependencies**. | `lib/export.js`, gallery **Download ZIP** button |
| 📊 | **Insights dashboard** — aggregates stats across every site you've generated: most-picked vibes, palettes, layouts, section combos. | `/insights.html`, `lib/insights.js` |
| 🖥️ | **A rich terminal front-end** — `cli.js` drives the *exact same* wizard state machine as the browser: gradient wordmark, live progress bar, color swatches, animated build spinner. Degrades gracefully to plain text for pipes/CI/`NO_COLOR`. | `cli.js`, `lib/tui.js` |
| 🎛️ | **A/B landing variant** — `?variant=b` swaps the hero for a distinct editorial layout; a corner pill flips between A and B for instant QA. | `public/variant-b.*` |
| 🧾 | **Scriptable generator with output modes** — `scripts/gen.js --pretty / --plain / --json`, plus `--verbose` / `--quiet`. | `scripts/gen.js` |
| ♿ | **Accessibility + polish pass** — keyboard focus rings, skip link, ARIA landmarks & live regions, `prefers-reduced-motion` support, decorative-image hiding, micro-interaction keycap hints (Y/N). | `public/*`, `enhance.js` |
| 📱 | **Hardened responsive + robustness** — mobile/tablet layout fixes, cross-platform headless-Chrome path detection, CLI edge-case guards. | `lib/chrome-path.js`, `public/responsive.css` |
| ✅ | **Automated test suite + CI** — 40 unit + end-to-end tests (`node --test`) driving a real server through a full generation, wired to GitHub Actions. | `test/`, `.github/workflows/test.yml` |
| 🔍 | **Discoverability & packaging** — SEO/OpenGraph/Twitter meta, JSON-LD, full favicon set, web manifest, sitemap, robots.txt, MIT license. | `public/`, `LICENSE` |

---

## 📸 A look around

| The immersive YES / NO wizard | Color palette step (swatches + progress) |
|---|---|
| ![Wizard setup](docs/media/desktop-wizard.png) | ![Palette step](docs/media/desktop-palette.png) |

| Landing **Variant B** (`?variant=b`) | Your site, built 🎉 |
|---|---|
| ![Variant B](docs/media/desktop-variant-b.png) | ![Done screen](docs/media/desktop-done.png) |

| Gallery + one-click **Download ZIP** | Mobile |
|---|---|
| ![Gallery](docs/media/desktop-gallery.png) | <img src="docs/media/mobile-wizard.png" alt="Mobile wizard" width="260"> |

---

## 🚀 Run it in 30 seconds

No CLIs, no API keys, fully offline — the **mock backend** uses deterministic
templates and placeholder art so you can explore the whole thing immediately:

```bash
git clone https://github.com/waleedsworld/ai-website-maker.git
cd ai-website-maker
npm install

npm run demo     # offline: GEN_BACKEND=mock IMG_BACKEND=none → http://localhost:3000
```

Prefer the terminal? Same wizard, no browser:

```bash
GEN_BACKEND=mock IMG_BACKEND=none npm run cli
```

### The full pipeline

For real AI generation, `npm start` runs the whole thing. It needs the
[`claude`](https://claude.com/claude-code) CLI installed and logged in
(generation runs locally through it — **no API key**), and the `codex` CLI for
real photo generation.

```bash
npm start        # full pipeline → http://localhost:3000
```

### npm scripts

| Script | What it does |
|---|---|
| `npm run demo` | offline server — mock generator, no images, no external CLIs |
| `npm start` | full pipeline server (needs the `claude` + `codex` CLIs) |
| `npm run cli` | interactive terminal wizard (add `--plain` / `--demo`) |
| `npm test` | the full unit + e2e suite (40 tests, `node --test`) |
| `npm run gen:test -- '{"siteType":"studio"}'` | one-shot generation harness |
| `npm run polish:test -- sites/<id>` | re-run the visual-polish pass on a site |
| `npm run screenshot -- <url-or-file> out.png` | CDP full-page capture |

---

## 🎬 How a session works

1. **Setup**: pick a speed — Fast / Balanced / Best (Haiku / Sonnet / Opus).
2. The wizard proposes one option at a time ("Pick a vibe — *Playful*?").
   **Yes** accepts, **no** proposes the next. Six categories: site type, vibe,
   palette, typography, layout, sections.
3. **Speculative dog-mode**: the moment the first three core choices land
   (site type, vibe, palette), the design starts building with tasteful
   assumptions for the rest, and three on-brand photos start generating — all
   while the dog is still deliberating.
4. On the final yes, the site **opens immediately** with the speculative
   design. A pill on the live page narrates the refine ("Applying Fonts:
   Rounded… Adding gallery…") as the late choices are folded in, the
   pre-generated images attach, and the page reloads itself final.
5. While any build runs, the wizard shows the page **forming live** — the
   design streams into a fullscreen preview under a transparent loading veil.

### A/B landing note

The landing hero ships in two flavors. **Variant A** (default) is the immersive
split screen; **Variant B** (`/?variant=b`) is a left-aligned editorial hero
with a big statement headline and pill CTAs. Only the first screen changes —
every later wizard phase is shared. A bottom-left pill flips between them for
easy QA. Details in [`docs/variants.md`](docs/variants.md).

---

## 🏭 The generation pipeline

| Stage | What happens | Tiers |
|---|---|---|
| 1. Design | `claude` CLI writes the full HTML/CSS from an architecture-first prompt: one of five mandatory page skeletons (poster stack, split canvas, collage pile, editorial spread, diagonal flow), two random wildcards from a 36-move design deck, structure rules, and a machine-readable design brief in a meta tag | all |
| 1.5 Architecture audit | A revision pass checks six named violations (band skeletons, divider misuse, repeated headers, grid sameness, image dupes, motif abandonment) and restructures | Balanced/Best |
| 2. Images | `codex` CLI's GPT image tool generates real photos per placeholder, with the design brief injected so every image lives in the site's exact palette; failed slots retry, then reuse | all |
| 3. Visual polish | Headless Chrome captures true full-page desktop + mobile renders; claude *views* them and fixes what only eyes catch (dead zones, invisible ghost type, template moments, caption mismatches); up to 2 rounds with a SHIP-IT early exit | Balanced/Best |

Sites ship instantly with placeholders when images are pending — a bottom pill
on the page shows progress, hot-swaps each finished image in, offers **Skip
images**, and reloads once when final.

### Design quality: the campaign

The pipeline was built by an 11-round agentic loop: generate → art-director
judges score the rendered page (0–10 "would a designer pin this?") → every
finding becomes a permanent prompt rule or pipeline stage → repeat.

Score trajectory on a fixed benchmark config: **5 → 7 → 7 → 8/10**, with
architecture compliance 4 → 9 and asset-theme match consistently 8–9 after the
design-brief → image-prompt injection. Key lessons are in
[PROGRESS.md](PROGRESS.md); the decisive one: *text rules plateau — the model
must see its own render to pass 7/10.*

### Showcase renders

Full sample sites live in [`showcase/`](showcase/) (open their `index.html`
directly); full-page renders below.

| | |
|---|---|
| **Marée — porthole system** (8/10 milestone; sonnet full pipeline) — brass porthole as a total design system. [`showcase/maree-porthole`](showcase/maree-porthole) | ![Marée](docs/renders/maree-porthole.png) |
| **Marée — tide gauge** (final benchmark: compliance 9, assets 9, zero duplicate images) — a fixed brass tide-gauge scroll instrument tracking the page. | ![Tide gauge](docs/renders/tide-gauge.png) |
| **Sherbet Studios** (poster-stack breakthrough) — five full-viewport poster scenes with a Kodachrome hero. | ![Sherbet](docs/renders/sherbet-poster.png) |
| **Canopy** (playful forest startup) — pure-CSS tree-ring brand motif, page-wide duotone system. [`showcase/canopy-forest`](showcase/canopy-forest) | ![Canopy](docs/renders/canopy-forest.png) |
| **Forge** (fast tier, single 3-min haiku pass) — stacked mono poster hero, numbered bento, inverted CTA scene. [`showcase/forge-fast`](showcase/forge-fast) | ![Forge](docs/renders/forge-fast.png) |

---

## 🖥️ The terminal wizard

`node cli.js` is a full second front-end onto the very same wizard state machine
as the browser (`lib/wizard.js`), so the two can never drift. It's a
zero-dependency ANSI TUI — gradient wordmark, a per-step progress bar, a live
option menu with color swatches, an animated build spinner, and a summary card.

```bash
node cli.js            # rich TUI (arrow keys / Y / N, Bksp undo, Q quit)
node cli.js --plain    # line-based prompts for pipes, CI, NO_COLOR terminals
node cli.js --demo     # print one static frame per phase and exit
GEN_BACKEND=mock IMG_BACKEND=none node cli.js   # offline, no CLIs needed
```

It degrades automatically: no TTY (a pipe), `NO_COLOR`, or `TERM=dumb` drop to
plain text; otherwise you get the full-color interface.

---

## 🧭 Pages

- `/` — the yes/no wizard (keyboard: **Y/→** yes, **N/←** no, **Esc** undo)
- `/?variant=b` — the A/B editorial landing variant
- `/insights.html` — aggregate stats across every site you've generated
- `/gallery.html` — every site so far, each with a **Download ZIP** export
  (`GET /api/sites/:id/export`): a clean, deployable bundle written by
  `lib/export.js` with no new dependencies
- `/remote.html` — phone-friendly two-button pad driving the same wizard

---

## 🎚️ Environment knobs

| Var | Default | Meaning |
|---|---|---|
| `GEN_BACKEND` | `claude` | `claude` \| `codex` \| `mock` (offline templates) |
| `IMG_BACKEND` | `codex` | `codex` (real photos) \| `cli` (SVG art) \| `openai` \| `none` |
| `GEN_TIMEOUT_MS` | `600000` | per-CLI-call timeout |
| `POLISH_ROUNDS` | `2` | visual polish iterations |
| `VISUAL_PASS` | on | `0` disables the polish stage |
| `FULL_PIPELINE` | off | `1` gives Fast/haiku the audit+polish passes |
| `SECTIONED` | off | `1` enables experimental parallel section generation (measured slower) |
| `FORCE_ARCH` | random | pin a page architecture by prefix, e.g. `poster` |
| `CODEX_MODEL` | account default | codex model override |
| `OPENAI_IMAGE_API_KEY` | — | only for `IMG_BACKEND=openai` |
| `PORT` | `3000` | server port |

### Timings (measured)

- **Fast (haiku)**: site browsable ~3 min; with dog-mode speculation the open
  is **0 s** after the last click on a 3–5 min session (validated across 5
  simulated dog scenarios: mind-change, impatient, mid-session reset, slow).
- **Balanced (sonnet)**: ~15 min average for the full audit+polish pipeline.
- Codex photos: ~2 min each, two in parallel, retry on failure.

---

## 🎛️ How input works (and the hardware plan)

The wizard state machine lives on the server (`lib/wizard.js`); browsers and the
CLI are dumb renderers. Every input source sends the same events —
`{"type":"yes"}` `{"type":"no"}` `{"type":"back"}` `{"type":"reset"}` — over
WebSocket (`/ws`) or `POST /api/input`, and receives full-state broadcasts. The
speed pick is just the first yes/no step, so **two buttons drive everything.**

Physical hardware (an ESP with two buttons) can therefore drive the wizard by
POSTing two JSON events — no app changes needed. `PROGRESS.md` documents the
plan and the prior ESP8266 firmware this maps to. (Hardware is currently parked
by choice; the software side is ready for it.)

---

## 📂 Project layout

```
server.js             express + ws server, wizard state, speculative wiring
cli.js                terminal front-end onto the same wizard
lib/wizard.js         yes/no state machine (THE input abstraction)
lib/generator.js      the whole pipeline: prompts, stages, speculation, widgets
lib/export.js         dependency-free ZIP exporter for generated sites
lib/insights.js       cross-site stat aggregation for the dashboard
lib/tui.js            ANSI rendering for the terminal wizard
lib/chrome-path.js    cross-platform headless-Chrome discovery
lib/wildcards.js      36-move creative deck + 5 page architectures
lib/schema.js         the six question categories
lib/mock-site.js      deterministic fallback / instant-draft generator
scripts/gen.js        scriptable generator with output modes
scripts/screenshot.js CDP full-page capture (powers the polish stage)
public/               wizard UI, variant B, gallery, insights, remote, assets
test/                 unit + e2e suite (node --test)
showcase/             curated sample sites (tracked)
docs/media/           the GIF + screenshots above
docs/renders/         full-page showcase renders
PROGRESS.md           running engineering log: campaigns, decisions, results
sites/                all generated sites (gitignored)
```

---

## License

[MIT](LICENSE) © Waleed Ajmal
