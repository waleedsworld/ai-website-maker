'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { WILDCARDS, ARCHITECTURES, drawWildcards, drawArchitecture } = require('../lib/wildcards');

test('decks are non-empty', () => {
  assert.ok(WILDCARDS.length > 10);
  assert.ok(ARCHITECTURES.length >= 5);
});

test('drawWildcards returns the requested count with no duplicates', () => {
  for (let i = 0; i < 50; i++) {
    const drawn = drawWildcards(2);
    assert.equal(drawn.length, 2);
    assert.notEqual(drawn[0], drawn[1], 'drawn wildcards are distinct');
    for (const w of drawn) assert.ok(WILDCARDS.includes(w));
  }
});

test('drawWildcards is bounded by the deck size', () => {
  const drawn = drawWildcards(WILDCARDS.length + 10);
  assert.equal(drawn.length, WILDCARDS.length);
  assert.equal(new Set(drawn).size, WILDCARDS.length, 'all drawn are unique');
});

test('drawArchitecture returns a real architecture from the deck', () => {
  for (let i = 0; i < 20; i++) {
    assert.ok(ARCHITECTURES.includes(drawArchitecture()));
  }
});

test('FORCE_ARCH env pins the architecture by prefix', () => {
  const prev = process.env.FORCE_ARCH;
  try {
    process.env.FORCE_ARCH = 'split';
    const arch = drawArchitecture();
    assert.ok(arch.toLowerCase().startsWith('split'));
  } finally {
    if (prev === undefined) delete process.env.FORCE_ARCH;
    else process.env.FORCE_ARCH = prev;
  }
});

test('unmatched FORCE_ARCH falls back to a random valid architecture', () => {
  const prev = process.env.FORCE_ARCH;
  try {
    process.env.FORCE_ARCH = 'does-not-exist';
    assert.ok(ARCHITECTURES.includes(drawArchitecture()));
  } finally {
    if (prev === undefined) delete process.env.FORCE_ARCH;
    else process.env.FORCE_ARCH = prev;
  }
});
