#!/usr/bin/env node
// Re-run the visual polish pass on an existing generated site:
//   node scripts/polish-test.js <siteDir> [model]
// Uses POLISH_ROUNDS like the main pipeline. Writes index.html in place.

const fs = require('fs');
const path = require('path');
const { visualPolish } = require('../lib/generator');

const dir = path.resolve(process.argv[2] || '');
const model = process.argv[3] || 'sonnet';
if (!fs.existsSync(path.join(dir, 'index.html'))) {
  console.error('usage: polish-test.js <siteDir> [model]');
  process.exit(1);
}

const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
visualPolish(html, dir, model, (m) => console.error('[status]', m))
  .then((out) => {
    fs.writeFileSync(path.join(dir, 'index.html'), out);
    console.log(JSON.stringify({ dir, changed: out !== html }));
  })
  .catch((e) => { console.error('FAIL', e.message); process.exit(1); });
