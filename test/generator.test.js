'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { generateSite, buildPrompt, SITES_DIR } = require('../lib/generator');

const created = [];
after(() => {
  for (const id of created) {
    try { fs.rmSync(path.join(SITES_DIR, id), { recursive: true, force: true }); } catch {}
  }
});

const CHOICES = {
  siteType: 'photography',
  vibe: 'elegant',
  palette: 'sunset',
  fonts: 'displayMix',
  layout: 'magazine',
  sections: ['gallery', 'about', 'contact'],
};

// ---- buildPrompt (pure) ----

test('buildPrompt embeds every choice label and the wildcards', () => {
  const prompt = buildPrompt(CHOICES, ['duotone treatment on all imagery'], null);
  assert.ok(prompt.includes('Photography Studio'), 'includes siteType label');
  assert.ok(prompt.includes('Sunset'), 'includes palette label');
  assert.ok(prompt.includes('duotone treatment on all imagery'), 'includes the wildcard');
  assert.ok(prompt.includes('data-image-prompt'), 'instructs image placeholders');
});

test('buildPrompt promotes the architecture to a primary directive when given', () => {
  const arch = 'SPLIT CANVAS — a true 50/50 split-screen ...';
  const withArch = buildPrompt(CHOICES, [], arch);
  const without = buildPrompt(CHOICES, [], null);
  assert.ok(withArch.includes('PRIMARY DIRECTIVE'));
  assert.ok(withArch.includes(arch));
  assert.ok(!without.includes('PRIMARY DIRECTIVE'));
});

test('buildPrompt tolerates empty selections and no wildcards', () => {
  const prompt = buildPrompt({}, [], null);
  assert.ok(prompt.includes('<!DOCTYPE html>'));
  assert.ok(!prompt.includes('MANDATORY CREATIVE MOVES'));
});

// ---- generateSite via the deterministic mock backend (no CLI) ----

test('generateSite (mock backend) writes a complete site to disk', async () => {
  process.env.GEN_BACKEND = 'mock';
  process.env.IMG_BACKEND = 'none';

  const statuses = [];
  const result = await generateSite(CHOICES, { model: 'haiku', onStatus: (m) => statuses.push(m) });
  created.push(result.id);

  assert.match(result.id, /^site-/);
  assert.equal(result.url, `/sites/${result.id}/`);
  assert.equal(result.generator, 'mock');

  const dir = path.join(SITES_DIR, result.id);
  const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(index, /^<!DOCTYPE html>/);
  assert.ok(index.includes('Halftone & Light'), 'photography brand rendered');

  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'choices.json'), 'utf8'));
  assert.deepEqual(meta.selections, CHOICES);
  assert.equal(meta.generator, 'mock');
  assert.ok(meta.createdAt, 'records a timestamp');
  assert.ok(Array.isArray(meta.wildcards), 'records the drawn wildcards');
});

test('generateSite produces a distinct id per build', async () => {
  process.env.GEN_BACKEND = 'mock';
  process.env.IMG_BACKEND = 'none';
  const a = await generateSite(CHOICES, { model: 'haiku' });
  await new Promise((r) => setTimeout(r, 5)); // ids are millisecond-stamped
  const b = await generateSite(CHOICES, { model: 'haiku' });
  created.push(a.id, b.id);
  assert.notEqual(a.id, b.id);
});
