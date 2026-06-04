# Tests

Automated test suite for AI Website Maker, using Node's built-in test runner
(`node:test`) — no extra dependencies, no build step.

## Running

```bash
npm test          # everything (unit + e2e), fully offline
npm run test:unit # pure unit tests only (fast)
npm run test:e2e  # server smoke/e2e only
```

The suite is fully offline: it never shells out to the real `claude`/`codex`
CLIs. The generator is exercised through the deterministic `mock` backend
(`GEN_BACKEND=mock`, `IMG_BACKEND=none`), which is also the product's built-in
fallback, so the tests cover the same assembly path real builds fall back to.

## Layout

| File | Covers |
| --- | --- |
| `schema.test.js` | Choice-category integrity (ids, options, swatches) |
| `wildcards.test.js` | `drawWildcards` / `drawArchitecture`, `FORCE_ARCH` |
| `mock-site.test.js` | Deterministic template renderer output |
| `wizard.test.js` | The YES/NO state machine — setup, choosing, multi-select, back, reset, review, generate, error |
| `generator.test.js` | `buildPrompt` prompt assembly + `generateSite` writing a full site to disk |
| `server.e2e.test.js` | Boots the real Express + WebSocket server (port 8938) and drives the wizard end-to-end over `/api/input`, verifying the generated site is served and listed |

`helpers/drive.js` holds shared helpers (walk the wizard to `review`, poll for
a condition). It is not a test file.

CI runs the whole suite on Node 22 and 24 — see `.github/workflows/test.yml`.
