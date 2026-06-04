'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { Wizard, MODELS } = require('../lib/wizard');
const { CATEGORIES } = require('../lib/schema');
const { walkToReview, waitFor } = require('./helpers/drive');

function makeWizard(onGenerate = async () => ({ url: '/sites/site-x/', id: 'site-x' })) {
  return new Wizard({ onGenerate });
}

test('starts in setup with the default model proposed', () => {
  const w = makeWizard();
  assert.equal(w.phase, 'setup');
  assert.equal(w.model, 'haiku');
  assert.equal(w.getState().category, 'Speed');
});

test('NO in setup cycles through the model options', () => {
  const w = makeWizard();
  const seen = [w.getState().option.id];
  for (let i = 0; i < MODELS.length; i++) {
    w.handleInput({ type: 'no' });
    seen.push(w.getState().option.id);
  }
  // cycled through all models and wrapped back to the start
  assert.deepEqual(seen.slice(0, MODELS.length), MODELS.map((m) => m.id));
  assert.equal(seen[MODELS.length], MODELS[0].id, 'wraps around');
});

test('YES in setup locks the model and enters choosing', () => {
  const w = makeWizard();
  w.handleInput({ type: 'no' }); // move to second model
  const chosen = w.getState().option.id;
  w.handleInput({ type: 'yes' });
  assert.equal(w.phase, 'choosing');
  assert.equal(w.model, chosen);
});

test('NO on a single-select cycles options without recording a choice', () => {
  const w = makeWizard();
  w.handleInput({ type: 'yes' }); // leave setup with haiku
  const cat = CATEGORIES[0];
  const first = w.getState().option.id;
  w.handleInput({ type: 'no' });
  assert.notEqual(w.getState().option.id, first);
  assert.equal(w.selections[cat.id], undefined, 'nothing selected yet');
});

test('a full walk records one pick per single-select and reaches review', () => {
  const w = makeWizard();
  const { picks } = walkToReview(w);
  assert.equal(w.phase, 'review');
  for (const cat of CATEGORIES) {
    if (!cat.multi) assert.equal(w.selections[cat.id], picks[cat.id]);
  }
  // multi-select recorded the first option we said yes to
  assert.deepEqual(w.selections.sections, [CATEGORIES.find((c) => c.multi).options[0].id]);
});

test('multi-select can accept several options', () => {
  const w = makeWizard();
  // advance to the sections (multi) step
  w.handleInput({ type: 'yes' });
  const multiCat = CATEGORIES.find((c) => c.multi);
  while (w.phase === 'choosing' && CATEGORIES[w.getState().stepIndex].id !== multiCat.id) {
    w.handleInput({ type: 'yes' }); // accept first option of each single-select
  }
  // say YES to every section option
  let guard = 0;
  while (w.phase === 'choosing' && CATEGORIES[w.getState().stepIndex].id === multiCat.id) {
    if (guard++ > 20) throw new Error('stuck in multi');
    w.handleInput({ type: 'yes' });
  }
  assert.equal(w.selections[multiCat.id].length, multiCat.options.length);
});

test('back() undoes the previous answer', () => {
  const w = makeWizard();
  w.handleInput({ type: 'yes' }); // setup -> choosing (cat 0)
  w.handleInput({ type: 'yes' }); // pick cat0.first -> cat 1
  assert.equal(w.getState().stepIndex, 1);
  w.handleInput({ type: 'back' });
  assert.equal(w.getState().stepIndex, 0);
  assert.equal(w.selections[CATEGORIES[0].id], undefined, 'undone pick is cleared');
});

test('back() out of the first question returns to setup', () => {
  const w = makeWizard();
  w.handleInput({ type: 'yes' }); // -> choosing
  w.handleInput({ type: 'back' });
  assert.equal(w.phase, 'setup');
});

test('reset() clears everything', () => {
  const w = makeWizard();
  walkToReview(w);
  w.handleInput({ type: 'reset' });
  assert.equal(w.phase, 'setup');
  assert.deepEqual(w.selections, {});
});

test('review: NO resets, YES generates', async () => {
  const w = makeWizard();
  walkToReview(w);
  w.handleInput({ type: 'no' });
  assert.equal(w.phase, 'setup', 'NO at review starts over');

  let called = null;
  const w2 = makeWizard(async (args) => { called = args; return { url: '/sites/site-ok/', id: 'site-ok' }; });
  walkToReview(w2);
  w2.handleInput({ type: 'yes' });
  assert.equal(w2.phase, 'generating');
  await waitFor(() => w2.phase === 'done');
  assert.ok(called, 'onGenerate was invoked');
  assert.equal(called.model, 'haiku');
  assert.equal(w2.getState().result.id, 'site-ok');
});

test('a failing generation lands in the error phase', async () => {
  const w = makeWizard(async () => { throw new Error('boom'); });
  walkToReview(w);
  w.handleInput({ type: 'yes' });
  await waitFor(() => w.phase === 'error');
  assert.match(w.getState().error, /boom/);
});

test('input is ignored while generating', () => {
  let resolve;
  const w = makeWizard(() => new Promise((r) => { resolve = r; }));
  walkToReview(w);
  w.handleInput({ type: 'yes' });
  assert.equal(w.phase, 'generating');
  w.handleInput({ type: 'reset' }); // must be a no-op mid-generation
  assert.equal(w.phase, 'generating');
  resolve({ url: '/x', id: 'x' });
});

test('getState clamps stepIndex and exposes totalSteps', () => {
  const w = makeWizard();
  walkToReview(w);
  const s = w.getState();
  assert.equal(s.totalSteps, CATEGORIES.length);
  assert.ok(s.stepIndex <= CATEGORIES.length - 1);
});
