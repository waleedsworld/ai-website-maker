# AI Website Maker — Progress

See README.md for what the app is and how to run it. This file tracks state,
decisions, and what a future session needs to resume.

## Status (2026-07-15)

Working end-to-end. The wizard is **yes/no only** (user decision — see below),
generation is a **two-stage pipeline**: local CLI designs the HTML with
`<img data-image-prompt="…">` placeholders, then a second CLI call draws an
SVG illustration per placeholder and fills them in.

Verified: full yes/no flow over HTTP events (mock backend); single-stage real
claude generation. The two-stage claude run was kicked off 2026-07-15 —
check `sites/` for its output if this session ended before it landed.

## Decisions (2026-07-15, all from the user)

- **Yes/no only.** Every choice is a binary question — the wizard proposes one
  option at a time; no = next option (wraps), yes = accept. Multi-select
  categories ask yes/no once per option. Final question builds the site.
  Matches the two-button hardware model of the previous project.
- **Local CLIs only** (claude default, codex alternative) for both HTML design
  and image fill. No API keys in the default path. The GPT image backend
  (`IMG_BACKEND=openai`, lib/images.js) is kept as a verified-working opt-in —
  it reads `.state/openai_provider.json` (techrealm proxy, streaming Responses
  API) or `OPENAI_IMAGE_API_KEY`.
- **No LoremFlickr.** Its tiny photo pool kept returning the same cat-statue
  photo. All imagery is generated per-site.
- **Phase 2 hardware deferred** — software-only for now. Open question when it
  resumes: reuse the ESP8266 wire-touch firmware (see below) or new ESP32.
- Old project files live untouched in `_archive/` (gitignored). Delete when
  no longer needed.

## Model/speed selection (2026-07-15)

Generation defaults to the **fast/small model (Haiku)**. The wizard opens with
a `setup` phase asking speed as a yes/no step (Fast/Balanced/Best →
haiku/sonnet/opus, `MODELS` in lib/wizard.js). The pick threads through
`onGenerate({selections, model})` → `generateSite(.., {model})` → `runCli(..,
model)` which passes `--model` to both the claude and codex CLIs, for both the
HTML and image stages. Stored in each site's choices.json.

## Input abstraction (the hardware contract)

Events: `{"type":"yes"}` `{"type":"no"}` `{"type":"back"}` `{"type":"reset"}`
via WebSocket `/ws` or `POST /api/input`; full wizard state is broadcast to
every WebSocket client after each event. All state lives in `lib/wizard.js`;
hardware later = two buttons sending two of these events.

## Old-project reference (now in _archive/)

The previous project ("Wire Touch HTML Agent", FastAPI) was v1 of this idea.
Useful when Phase 2 starts:

- `_archive/wire_touch_detector/wire_touch_detector.ino` — ESP8266 firmware:
  WiFi station (static IP 192.168.100.130), HTTP server, pins D1-D7
  INPUT_PULLUP, "press" = wire shorted to GND, `GET /status` all pins,
  `GET /events` SSE ~250ms. Old server polled /status with debounce
  (`_archive/app.py` lines ~7243, ~7366) and had a mock ESP with the same
  JSON shape.
- `_archive/wire_touch_detector/button_screen.html` — full-screen button pad.
- `_archive/app.py` — `NICHE_PACKS` (line ~121) per-niche content packs;
  `codex_output_schema.json` — structured-output contract with
  `questions[]={id,text,yes_label,no_label}`.
- `_archive/tools/design-finder/data/template-references/` — 28 labeled
  design reference images with an industry/format taxonomy.

Already ported out of the archive: the design-system prompt
(`lib/design-prompt.js`, verbatim) and the image-API client (`lib/images.js`).

## Known quirks

- The user's shell exports an invalid `ANTHROPIC_API_KEY`; `runCli()` strips
  it so the claude CLI uses its stored login. Don't remove that.
- CLI generation takes 1–3+ min per call; two-stage ≈ double. The wizard
  streams status lines over the WebSocket while it runs.

## Design-quality campaign — RESULT (2026-07-16)

**Bar met: 8/10 moodboard-worthy** (judge instructed to give 8+ only if a
designer would save the page). Trajectory on the fixed A/B config (elegant
ocean restaurant, poster-stack architecture): 5 → 7 → 7 → **8**.
Example: `sites/site-2026-07-16T09-21-22-539Z` (brass-porthole design system).

The final pipeline (all in lib/generator.js):
1. Design (claude CLI, architecture-first prompt + wildcards + structure rules)
2. Architecture audit (six-point checklist revision pass)
3. Real images (codex GPT image tool, design-brief palette-locked prompts)
4. Placeholder scrub (failed slots reuse a generated image)
5. **Visual polish** — scripts/screenshot.js (headless Chrome CDP, true
   full-page capture at 1440x900, svh-safe) then claude VIEWS the render
   (`--allowedTools Read`) and fixes what only eyes catch. VISUAL_PASS=0
   disables. Each site keeps render.png.

Key lesson: text rules plateau at 7/10 because the model designs blind;
compliance moved only when a revision pass explicitly audited each rule, and
the last point came from letting the model see its own render.

## Design-quality agent loop (2026-07-16)

Goal per user: "truly amazing Pinterest-level designs", assets matching the
theme. Workflow: rounds of [2 parallel real generations (sonnet + codex PNG
images) → 2 art-director judges (score 0-10, view PNGs, check palette match)
→ art-director synthesizes EXTRA_DESIGN_NOTES for the next round].
Script: `.claude` session workflows dir, name pinterest-quality-loop.

Results so far:
- Round 1: 7/10 + 6/10; **assetThemeMatch 9 + 8 — the design-brief → image
  pipeline works** (judges: "exceptional and precisely on-palette").
- Round 2 (with fed-back notes): 7/10, but photo config collapsed to 2.5/10 —
  heavy EXTRA_DESIGN_NOTES made stage 1 drop image placeholders entirely.
  Fix: placeholder-count guard retries stage 1 once (committed).
- Consensus flaw in all verdicts: template-shaped macro-structure (uniform
  stacked bands). Fix: STRUCTURE RULES baked into buildPrompt (committed) —
  boundary-crossing overlaps, shaped SVG dividers, poster type, varied
  rhythm, mobile-surviving signature.
- Round 3 launched against the upgraded baseline; target avg ≥ 8.

Image pipeline decision (user): IMG_BACKEND=codex is default — codex CLI's
GPT image tool generates real PNGs into assets/ (verified: editorial-quality
1536x1024, ~2 min/image). SVG drawing is only codex's internal fallback.

## Speed architecture decisions (2026-07-19)

- Fast tier (haiku) = streaming single design pass, no audit/polish
  (FULL_PIPELINE=1 restores). Measured ~197s to done, hero ~50s.
- Sectioned parallel design (shell + concurrent section calls) was built
  and A/B'd: 233s, hero 172s, integration seams (empty stats, unfired
  scroll-fades). Parked behind SECTIONED=1; only worth revisiting with a
  slim tokens-only shell. User decision: single pass is the keeper.
- Wizard UX: instant draft (mock) preview on quality tiers only; fast
  tier shows a loader until the real stream paints. Images deferred to
  the live page with the bottom loader/skip pill on all tiers.

## Speculative dog-mode (2026-07-19) — VALIDATED

Buttons are dog-pressed; sessions take 3-5 min. Once the cores land
(siteType/vibe/palette), design + 3 on-brand codex images pre-generate;
at finish the site opens with the draft, a pill narrates the refine
("Applying <choice>…"), pre-gen assets attach, page self-reloads final.

Root-cause fix found via raw-capture: EVERY "no usable output" CLI
failure was haiku trying to Write the HTML to a file and asking for
permission. Design calls now pass --disallowedTools '*' (polish keeps
its Read allowlist) + prompts state the response text IS the deliverable.

Scenario suite (scripts in session scratchpad, spec.log in sites/.pregen):
- S2 core mind-change: new speculation replaced old → open 0s, refine 93s
- S3 impatient dog (40s session): waited design remainder 195s, no crash
- S4 reset mid-session: discard + fresh spec → open 45s
- S5 slow dog (5 min, the real use case): open 0s, refine 102s
All finals: 3 assets, 0 placeholders, widget removed.

## Next steps

- [x] Two-stage pipeline verified 2026-07-15: stage 1 designs with
      placeholders; parallel per-image SVG calls (3 concurrent, one retry)
      filled 4/6 on first attempt — see sites/site-2026-07-15T00-42-30-706Z.
- [ ] Eyeball the SVG artwork quality in a browser and tune the illustration
      prompt if it looks weak
- [ ] Maybe: fill images progressively (site is already previewable after
      stage 1 — `index.html` is written before the image pass)
- [ ] Phase 2: pin down hardware with the user

## Rules (from the original handover)

- Every choice input must flow through `wizard.handleInput` — one abstraction.
- Never add `Co-Authored-By: Claude` to commits.
- Keep this file updated.
