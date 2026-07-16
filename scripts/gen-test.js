#!/usr/bin/env node
// Test harness: generate one site from a choices JSON and print the result.
//   node scripts/gen-test.js '{"siteType":"restaurant",...}' [model]
// Env: GEN_BACKEND / IMG_BACKEND / EXTRA_DESIGN_NOTES as usual.

const { generateSite } = require('../lib/generator');

const selections = JSON.parse(process.argv[2] || '{}');
const model = process.argv[3] || 'sonnet';

generateSite(selections, {
  model,
  onStatus: (m) => console.error('[status]', m),
})
  .then((r) => console.log(JSON.stringify(r)))
  .catch((e) => { console.error('FAIL', e.message); process.exit(1); });
