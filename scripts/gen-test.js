#!/usr/bin/env node
// Test harness: generate one site from a choices JSON and print the result.
//   node scripts/gen-test.js '{"siteType":"restaurant",...}' [model]
// Env: GEN_BACKEND / IMG_BACKEND / EXTRA_DESIGN_NOTES as usual.

const { generateSite } = require('../lib/generator');

const arg = process.argv[2];
if (arg === '--help' || arg === '-h') {
  console.error("usage: gen-test.js '<choices-json>' [model]");
  console.error('  Env: GEN_BACKEND / IMG_BACKEND / EXTRA_DESIGN_NOTES');
  process.exit(0);
}

let selections;
try {
  selections = JSON.parse(arg || '{}');
} catch (e) {
  console.error(`FAIL invalid choices JSON: ${e.message}`);
  console.error("usage: gen-test.js '<choices-json>' [model]");
  process.exit(1);
}
if (selections === null || typeof selections !== 'object' || Array.isArray(selections)) {
  console.error('FAIL choices JSON must be an object, e.g. \'{"siteType":"restaurant"}\'');
  process.exit(1);
}
const model = process.argv[3] || 'sonnet';

generateSite(selections, {
  model,
  onStatus: (m) => console.error('[status]', m),
})
  .then((r) => console.log(JSON.stringify(r)))
  .catch((e) => { console.error('FAIL', e.message); process.exit(1); });
