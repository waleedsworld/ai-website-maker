# Variants — landing A/B & CLI output modes

Two opt-in "variant" surfaces, added without changing any default behaviour.

## 1. Web: landing A/B (`?variant=b`)

The first screen a visitor lands on (the setup / speed step) is the app's
de-facto hero. It now ships in two flavours behind a single query-param toggle:

| | Variant A (default) | Variant B (`?variant=b`) |
|---|---|---|
| Layout | Centered stack, full-height YES/NO split halves | Left-aligned editorial hero, inline pill CTA row |
| Headline | `Generation speed — "Fast"?` | `A dog is about to build you a real website.` (gradient) |
| Support copy | — | One-line explainer of the yes/no build flow |
| Speed pick | Boxed card | Inline chip |
| CTA copy | `Yes` / `No, next` | `Start at <speed>` / `Try another speed` |

- Open `http://localhost:3000/` for A, `http://localhost:3000/?variant=b` for B.
- A small **landing · A → B** pill (bottom-left) flips between them and is
  present in both, so the experiment is discoverable and easy to QA.
- Variant B rewrites **only** the landing (setup) screen. Every later wizard
  phase — choosing, review, generating, done — is identical in both variants,
  and the underlying yes/no flow is unchanged (clicking YES still advances the
  wizard and `?variant=b` persists across internal navigation).

### How it's wired (low-coupling)

- `public/variant-b.css` — all Variant-B styling, scoped under `body.variant-b`.
- `public/variant-b.js` — reads `?variant=b`, adds `body.variant-b`, mounts the
  toggle pill, and exposes `window.VariantB.afterRender(state)`.
- `public/app.js` — a single guarded line at the end of `render()`:
  `if (window.VariantB) window.VariantB.afterRender(state);`. Remove
  `variant-b.*` and the app is byte-for-byte its original self.
- `public/index.html` — two `<link>`/`<script>` includes.

## 2. CLI: `scripts/gen.js` output modes

An operator-friendly sibling of `scripts/gen-test.js`. Same engine
(`lib/generator.generateSite`), but you choose how the run reports itself.

```
node scripts/gen.js '<choices-json>' [model] [flags]
```

Output modes (pick one; `--pretty` is the default):

| Flag | Output |
|---|---|
| `--pretty` | Formatted human report: header, echoed choices, live progress, boxed result (ANSI colour when stderr is a TTY). |
| `--plain` | Terse `key: value` lines, no colour/emoji — human- and grep-friendly. |
| `--json` | One line of stable JSON on **stdout** (scripting/pipes). |

Verbosity (independent of mode): `--verbose` streams every pipeline status
line; `--quiet` emits only the final result. Default: `--pretty` is verbose,
the others quiet.

Everything except the final `--json`/`--plain`/`--pretty` payload is written to
**stderr**, so redirects stay clean:

```bash
# machine JSON, nothing else on stdout
GEN_BACKEND=mock IMG_BACKEND=none node scripts/gen.js '{}' --json > out.json

# human-readable summary you can pipe/grep
node scripts/gen.js '{"siteType":"restaurant","vibe":"elegant"}' sonnet --plain

# watch it build (default)
node scripts/gen.js '{"siteType":"startup"}' opus
```

Exit codes: `0` success, `1` generation failed, `2` bad usage (invalid choices
JSON or more than one output mode). `--help` prints the full banner.
