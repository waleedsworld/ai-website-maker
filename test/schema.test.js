'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { CATEGORIES } = require('../lib/schema');

test('schema exposes the six choice categories', () => {
  assert.equal(CATEGORIES.length, 6);
});

test('every category has a stable id, title and non-empty options', () => {
  const ids = new Set();
  for (const cat of CATEGORIES) {
    assert.ok(cat.id, 'category has an id');
    assert.ok(cat.title, `category ${cat.id} has a title`);
    assert.equal(typeof cat.multi, 'boolean', `category ${cat.id} declares multi`);
    assert.ok(Array.isArray(cat.options) && cat.options.length > 0, `category ${cat.id} has options`);
    assert.ok(!ids.has(cat.id), `category id ${cat.id} is unique`);
    ids.add(cat.id);
  }
});

test('option ids are unique and labelled within each category', () => {
  for (const cat of CATEGORIES) {
    const optIds = new Set();
    for (const opt of cat.options) {
      assert.ok(opt.id, `option in ${cat.id} has an id`);
      assert.ok(opt.label, `option ${cat.id}.${opt.id} has a label`);
      assert.ok(!optIds.has(opt.id), `option id ${opt.id} unique within ${cat.id}`);
      optIds.add(opt.id);
    }
  }
});

test('exactly one multi-select category (sections)', () => {
  const multi = CATEGORIES.filter((c) => c.multi);
  assert.equal(multi.length, 1);
  assert.equal(multi[0].id, 'sections');
});

test('palette options carry swatches usable by the mock renderer', () => {
  const palette = CATEGORIES.find((c) => c.id === 'palette');
  for (const opt of palette.options) {
    assert.ok(Array.isArray(opt.swatch) && opt.swatch.length >= 3, `${opt.id} has a swatch`);
    for (const hex of opt.swatch) assert.match(hex, /^#[0-9a-fA-F]{6}$/);
  }
});
