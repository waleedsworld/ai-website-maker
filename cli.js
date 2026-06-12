#!/usr/bin/env node
// AI Website Maker — interactive terminal wizard.
//
//   node cli.js            rich TUI (arrow keys, live spinner, progress bar)
//   node cli.js --plain    line-based prompts (pipes, CI, dumb terminals)
//   node cli.js --demo     print one static frame per phase and exit
//
// Env is identical to the server: GEN_BACKEND / IMG_BACKEND / model aliases.
// Offline demo:  GEN_BACKEND=mock IMG_BACKEND=none node cli.js --demo
//
// The wizard *logic* is shared with the web app (lib/wizard.js) — this file is
// purely a second front-end onto the same YES/NO state machine, so the terminal
// and the browser can never drift apart.

const readline = require('readline');
const U = require('./lib/tui');
const { Wizard, MODELS } = require('./lib/wizard');
const { CATEGORIES } = require('./lib/schema');
const { generateSite, SITES_DIR } = require('./lib/generator');

const WIDTH = Math.min(72, Math.max(52, (process.stdout.columns || 80) - 2));

// ─── shared render helpers ────────────────────────────────────────────────

function banner() {
  const mark = U.gradient('  ✳  AI WEBSITE MAKER  ', U.C.accent, U.C.yes);
  const sub = U.dim('build a site with nothing but YES / NO');
  return `${mark}\n  ${sub}\n`;
}

function progressLine(state) {
  const now = state.phase === 'choosing' ? state.stepIndex : -1;
  const doneCount =
    state.phase === 'review' || state.phase === 'generating' || state.phase === 'done'
      ? state.totalSteps
      : state.stepIndex;
  const bar = U.segbar(state.totalSteps, doneCount, now, WIDTH - 18);
  const label =
    state.phase === 'choosing'
      ? `step ${state.stepIndex + 1}/${state.totalSteps}`
      : state.phase === 'setup'
      ? 'setup'
      : state.phase;
  return `  ${bar}  ${U.dim(label)}`;
}

// The current category rendered as a menu: every option listed, the proposed
// one highlighted with a caret, already-picked ones checked.
function optionMenu(state, wiz) {
  if (state.phase === 'setup') {
    return MODELS.map((m) => {
      const on = m.id === state.option.id;
      const mark = on ? U.accent('▸') : ' ';
      const name = on ? U.bold(m.label) : U.dim(m.label);
      return `  ${mark} ${U.pad(name, 12)} ${U.dim(m.hint)}`;
    });
  }
  const cat = CATEGORIES[state.stepIndex];
  if (!cat) return [];
  const picked = [].concat(wiz.selections[cat.id] || []);
  return cat.options.map((o) => {
    const proposed = o.id === state.option.id;
    const chosen = picked.includes(o.id);
    const caret = proposed ? U.accent('▸') : ' ';
    const check = cat.multi ? (chosen ? U.yes('◉') : U.dim('◯')) : chosen ? U.yes('✓') : ' ';
    const name = proposed ? U.bold(o.label) : chosen ? U.paint(o.label, U.C.text) : U.dim(o.label);
    const sw = o.swatch ? '  ' + U.swatchRow(o.swatch) : '';
    return `  ${caret} ${check} ${U.pad(name, 22)}${sw}`;
  });
}

function questionCard(state, wiz) {
  const lines = [];
  lines.push(U.dim((state.category || '').toUpperCase()));
  lines.push('');
  for (const l of U.wrap(state.question, WIDTH - 8)) lines.push(U.bold(l));
  if (state.option && state.option.hint) {
    lines.push('');
    lines.push(U.dim(state.option.hint));
  }
  lines.push('');
  lines.push(U.dim('─'.repeat(WIDTH - 6)));
  for (const l of optionMenu(state, wiz)) lines.push(l);
  return U.box(lines, { width: WIDTH, title: 'CHOOSE', color: U.C.accent });
}

function reviewCard(state) {
  const rows = [];
  rows.push(`  ${U.pad(U.dim('Speed'), 20)} ${U.gold(state.model)}`);
  for (const s of state.summary) {
    const val = s.picked.length ? s.picked.join(', ') : U.dim('—');
    rows.push(`  ${U.pad(U.dim(s.title), 20)} ${val}`);
  }
  return U.box(rows, { width: WIDTH, title: 'YOUR SITE', color: U.C.yes });
}

function hintBar(state) {
  if (state.phase === 'review') {
    return `  ${U.yes('[Y] build it')}    ${U.no('[N] start over')}    ${U.dim('[Q] quit')}`;
  }
  if (state.phase === 'done' || state.phase === 'error') {
    return `  ${U.yes('[Y] make another')}    ${U.dim('[Q] quit')}`;
  }
  const nextWord = state.phase === 'setup' || (CATEGORIES[state.stepIndex] || {}).multi ? 'skip / next' : 'next option';
  return `  ${U.yes('[Y / →] yes')}    ${U.no('[N / ←] ' + nextWord)}    ${U.dim('[Bksp] undo   [Q] quit')}`;
}

function frame(state, wiz, { spin = 0 } = {}) {
  const out = [banner(), progressLine(state), ''];
  if (state.phase === 'setup' || state.phase === 'choosing') {
    out.push(questionCard(state, wiz), '', hintBar(state));
  } else if (state.phase === 'review') {
    out.push(reviewCard(state), '', hintBar(state));
  } else if (state.phase === 'generating') {
    out.push(...generatingCard(state, spin));
  } else if (state.phase === 'done') {
    out.push(...doneCard(state), '', hintBar(state));
  } else if (state.phase === 'error') {
    out.push(U.box([U.no('Something went wrong.'), '', U.dim(state.error || '')], { width: WIDTH, title: 'ERROR', color: U.C.no }), '', hintBar(state));
  }
  return out.join('\n') + '\n';
}

let genStatus = 'Warming up the model…';
function generatingCard(state, spin) {
  const secs = state.genStartedAt ? Math.round((Date.now() - state.genStartedAt) / 1000) : 0;
  const elapsed = secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`;
  // Indeterminate pulse — generation time is unknown, so animate, don't fake %.
  const pulse = (spin % 32) / 32;
  const wave = 0.5 + 0.5 * Math.sin(pulse * Math.PI * 2);
  const lines = [
    `${U.spinner(spin)}  ${U.bold('Building your site…')}`,
    '',
    U.ratioBar(wave, WIDTH - 12),
    '',
    `${U.dim('elapsed')} ${U.accent(elapsed)}    ${U.dim(genStatus)}`,
  ];
  return [U.box(lines, { width: WIDTH, title: 'GENERATING', color: U.C.accent })];
}

// Middle-truncate so long paths/URLs never blow past the box border.
function ellipsize(s, max) {
  if (s.length <= max) return s;
  const keep = max - 1;
  const head = Math.ceil(keep / 2);
  return s.slice(0, head) + '…' + s.slice(s.length - (keep - head));
}

function doneCard(state) {
  const r = state.result || {};
  const built = r.seconds ? `built in ${r.seconds}s` : '';
  const avail = WIDTH - 12; // box padding + label column
  const dir = r.dir || (SITES_DIR + '/' + (r.id || ''));
  const lines = [
    U.yes('✓ Your site is ready.'),
    '',
    `${U.dim('open')}   ${U.accent(ellipsize('http://localhost:3000' + (r.url || ''), avail))}`,
    `${U.dim('files')}  ${U.paint(ellipsize(dir, avail), U.C.text)}`,
    `${U.dim('engine')} ${U.gold(r.generator || 'mock')}   ${U.dim(built)}`,
  ];
  return [U.box(lines, { width: WIDTH, title: 'DONE', color: U.C.yes })];
}

// ─── interactive (raw-mode) driver ────────────────────────────────────────

function runInteractive() {
  const wiz = new Wizard({
    onGenerate: ({ selections, model }) =>
      generateSite(selections, {
        model,
        deferImages: false,
        onStatus: (m) => { genStatus = m; },
      }),
    onChange: () => paint(),
  });

  let spin = 0;
  let timer = null;

  process.stdout.write(U.altScreen() + U.hideCursor());
  function paint() {
    process.stdout.write(U.clear() + frame(wiz.getState(), wiz, { spin }));
  }
  function tick() {
    spin += 1;
    if (wiz.phase === 'generating') paint();
  }
  timer = setInterval(tick, 90);

  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);

  function quit(code = 0) {
    clearInterval(timer);
    process.stdout.write(U.showCursor() + U.mainScreen());
    process.exit(code);
  }

  process.stdin.on('keypress', (str, key) => {
    if (!key) return;
    const k = key.name;
    if (key.ctrl && k === 'c') return quit(0);
    if (k === 'q' && wiz.phase !== 'generating') return quit(0);
    if (wiz.phase === 'generating') return; // input locked while building
    if (k === 'y' || k === 'right' || k === 'return') wiz.handleInput({ type: 'yes' });
    else if (k === 'n' || k === 'left') wiz.handleInput({ type: 'no' });
    else if (k === 'backspace' || k === 'escape') wiz.handleInput({ type: 'back' });
    else return;
    paint();
  });

  paint();
}

// ─── plain (line-based) driver — pipes, CI, NO_COLOR ──────────────────────

function runPlain() {
  const wiz = new Wizard({
    onGenerate: ({ selections, model }) =>
      generateSite(selections, { model, deferImages: false, onStatus: (m) => console.log('   …', m) }),
  });
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  let closed = false;
  rl.on('close', () => { closed = true; process.exit(0); });

  function show() {
    const s = wiz.getState();
    console.log('');
    if (s.phase === 'setup' || s.phase === 'choosing') {
      const step = s.phase === 'choosing' ? `[${s.stepIndex + 1}/${s.totalSteps}] ` : '[setup] ';
      console.log(`${step}${s.category}`);
      console.log(`  ${s.question}${s.option && s.option.hint ? '  (' + s.option.hint + ')' : ''}`);
      console.log('  y = yes/pick   n = no/next   b = undo   q = quit');
    } else if (s.phase === 'review') {
      console.log('Review your site:');
      console.log(`  speed: ${s.model}`);
      for (const x of s.summary) console.log(`  ${x.title}: ${x.picked.join(', ') || '—'}`);
      console.log('  y = build it   n = start over   q = quit');
    } else if (s.phase === 'done') {
      const r = s.result || {};
      console.log('DONE — your site is ready.');
      console.log(`  open:  http://localhost:3000${r.url || ''}`);
      console.log(`  files: ${r.dir || ''}`);
      console.log('  y = make another   q = quit');
    } else if (s.phase === 'error') {
      console.log('ERROR: ' + (s.error || ''));
      console.log('  y = start over   q = quit');
    }
  }

  function prompt() {
    if (closed || wiz.phase === 'generating') return;
    show();
    rl.question('> ', (ans) => {
      const a = (ans || '').trim().toLowerCase()[0];
      if (a === 'q') { rl.close(); process.exit(0); }
      else if (a === 'y') wiz.handleInput({ type: 'yes' });
      else if (a === 'n') wiz.handleInput({ type: 'no' });
      else if (a === 'b') wiz.handleInput({ type: 'back' });
      if (wiz.phase === 'generating') {
        console.log('\n   building… (this can take a while)');
        const iv = setInterval(() => process.stdout.write('.'), 1000);
        const wait = setInterval(() => {
          if (wiz.phase !== 'generating') { clearInterval(iv); clearInterval(wait); console.log(''); prompt(); }
        }, 200);
      } else prompt();
    });
  }
  prompt();
}

// ─── demo: static snapshot of every phase (for eyeballing / tests) ─────────

function runDemo() {
  const wiz = new Wizard({ onGenerate: async () => ({}) });
  const frames = [];
  frames.push(['setup', wiz.getState()]);
  wiz.handleInput({ type: 'yes' }); // accept model -> choosing
  frames.push(['choosing (single-select w/ swatches)', (() => { wiz.stepIndex = 2; wiz.optionIndex = 1; return wiz.getState(); })()]);
  frames.push(['choosing (multi-select sections)', (() => { wiz.stepIndex = 5; wiz.optionIndex = 2; wiz.selections.sections = ['about', 'gallery']; return wiz.getState(); })()]);
  wiz.selections = { siteType: 'restaurant', vibe: 'elegant', palette: 'sunset', fonts: 'classicSerif', layout: 'magazine', sections: ['about', 'services', 'contact'] };
  wiz.phase = 'review';
  frames.push(['review', wiz.getState()]);
  wiz.phase = 'generating'; wiz.genStartedAt = Date.now() - 42000;
  frames.push(['generating', wiz.getState()]);
  wiz.phase = 'done'; wiz.result = { url: '/sites/site-demo/', dir: SITES_DIR + '/site-demo', generator: 'claude · sonnet', seconds: 63 };
  frames.push(['done', wiz.getState()]);

  for (const [name, st] of frames) {
    process.stdout.write('\n' + U.dim('  ── ' + name + ' ' + '─'.repeat(Math.max(0, WIDTH - name.length - 6))) + '\n\n');
    process.stdout.write(frame(st, wiz, { spin: 3 }));
  }
  process.stdout.write('\n');
}

// ─── entry ─────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
if (argv.includes('--demo')) runDemo();
else if (argv.includes('--plain') || !process.stdin.isTTY) runPlain();
else runInteractive();
