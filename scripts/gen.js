#!/usr/bin/env node
// gen.js — generate one site from the command line, with selectable OUTPUT MODES.
//
// This is the operator-friendly sibling of gen-test.js. Same engine
// (lib/generator.generateSite), but you choose how the run reports itself —
// useful whether a human is watching or another script is parsing stdout.
//
// Usage:
//   node scripts/gen.js '<choices-json>' [model] [flags]
//
// Choices JSON is the same shape gen-test.js takes, e.g.
//   '{"siteType":"restaurant","vibe":"elegant","palette":"sunset"}'
//   (omit / pass {} to let the pipeline fill sensible defaults)
//
// Output modes (pick one; --pretty is the default):
//   --pretty    Formatted human report: header, echoed choices, live progress,
//               boxed result.                                  [default]
//   --plain     Terse machine-and-human `key: value` lines, no color/emoji.
//   --json      One line of stable JSON on stdout (scripting/pipes).
//
// Verbosity (independent of mode):
//   --verbose   Stream every pipeline status line (default for --pretty).
//   --quiet     Suppress progress; emit only the final result.
//
// Everything except the final --json/--plain/--pretty payload goes to STDERR,
// so `node scripts/gen.js '{}' --json > out.json` yields clean JSON.
//
// Offline demo (no claude/codex CLIs needed):
//   GEN_BACKEND=mock IMG_BACKEND=none node scripts/gen.js '{}' --plain

const { generateSite } = require('../lib/generator');

// ---- arg parsing ----------------------------------------------------------
const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const positional = argv.filter((a) => !a.startsWith('--'));

if (flags.has('--help') || flags.has('-h')) {
  // Print the usage banner (the header comment block) and exit.
  const src = require('fs').readFileSync(__filename, 'utf8');
  const banner = src.split('\n').filter((l) => l.startsWith('//')).map((l) => l.replace(/^\/\/ ?/, '')).join('\n');
  process.stdout.write(banner + '\n');
  process.exit(0);
}

const MODES = ['pretty', 'plain', 'json'];
const chosen = MODES.filter((m) => flags.has(`--${m}`));
if (chosen.length > 1) {
  console.error(`gen: pick at most one output mode (${MODES.map((m) => '--' + m).join(', ')})`);
  process.exit(2);
}
const mode = chosen[0] || 'pretty';

// verbosity: explicit flags win; otherwise pretty is verbose, others quiet.
const verbose = flags.has('--verbose') ? true : flags.has('--quiet') ? false : mode === 'pretty';

let selections;
try {
  selections = JSON.parse(positional[0] || '{}');
} catch (e) {
  console.error(`gen: choices arg is not valid JSON — ${e.message}`);
  process.exit(2);
}
const model = positional[1] || 'sonnet';

// ---- tiny ANSI helper (auto-disabled when stderr isn't a TTY) --------------
const color = process.stderr.isTTY && mode === 'pretty';
const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = (s) => c('1', s);
const dim = (s) => c('2', s);
const accent = (s) => c('35', s); // magenta ~ the app's --accent
const green = (s) => c('32', s);

// ---- run ------------------------------------------------------------------
const startedAt = Date.now();

if (mode === 'pretty' && verbose) {
  process.stderr.write('\n' + accent('✳ AI Website Maker') + dim(' — generating one site\n'));
  const picked = Object.entries(selections);
  process.stderr.write(dim('  model: ') + bold(model) + '\n');
  if (picked.length) {
    process.stderr.write(dim('  choices:\n'));
    for (const [k, v] of picked) {
      process.stderr.write('    ' + dim(k + ':') + ' ' + [].concat(v).join(', ') + '\n');
    }
  } else {
    process.stderr.write(dim('  choices: (defaults)\n'));
  }
  process.stderr.write('\n');
} else if (mode === 'plain' && verbose) {
  console.error(`model: ${model}`);
  console.error(`choices: ${JSON.stringify(selections)}`);
}

function onStatus(msg) {
  if (!verbose) return;
  if (mode === 'json') return; // never pollute; json is stdout-only anyway
  if (mode === 'pretty') process.stderr.write('  ' + dim('›') + ' ' + msg + '\n');
  else console.error(`[status] ${msg}`);
}

generateSite(selections, { model, onStatus })
  .then((r) => {
    const seconds = r.seconds != null ? r.seconds : Math.round((Date.now() - startedAt) / 1000);
    const out = { ...r, seconds };

    if (mode === 'json') {
      process.stdout.write(JSON.stringify(out) + '\n');
      return;
    }
    if (mode === 'plain') {
      const line = (k, v) => process.stdout.write(`${k}: ${v}\n`);
      line('ok', 'true');
      line('url', out.url || '');
      line('id', out.id || '');
      line('generator', out.generator || '');
      line('seconds', seconds);
      if (out.imagesPending != null) line('imagesPending', out.imagesPending);
      return;
    }
    // pretty
    const w = process.stderr;
    const rows = [
      ['site', green(out.url || '(no url)')],
      ['id', out.id || '—'],
      ['engine', out.generator || model],
      ['took', `${seconds}s`],
    ];
    if (out.imagesPending) rows.push(['images', dim('still generating…')]);
    const label = Math.max(...rows.map(([k]) => k.length));
    w.write('\n' + green('✓ ') + bold('Site ready') + '\n');
    for (const [k, v] of rows) w.write('  ' + dim((k + ':').padEnd(label + 2)) + v + '\n');
    w.write('\n' + dim('  open it: ') + (out.url || '') + '\n\n');
  })
  .catch((e) => {
    if (mode === 'json') {
      process.stdout.write(JSON.stringify({ ok: false, error: String(e.message || e) }) + '\n');
    } else if (mode === 'plain') {
      process.stdout.write('ok: false\n');
      process.stdout.write(`error: ${e.message || e}\n`);
    } else {
      process.stderr.write('\n' + c('31', '✗ generation failed') + ' — ' + (e.message || e) + '\n\n');
    }
    process.exit(1);
  });
