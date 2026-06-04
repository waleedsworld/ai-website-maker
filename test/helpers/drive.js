// Shared test helpers.
'use strict';

const { CATEGORIES } = require('../../lib/schema');

// Drive a fresh Wizard from `setup` all the way to `review` by making a
// concrete pick in every category, without depending on option ordering.
// Returns { picks } — the option id chosen per single-select category.
function walkToReview(wizard, { model = 'haiku' } = {}) {
  // setup: accept the first offered model unless a specific one is requested.
  while (wizard.phase === 'setup') {
    if (wizard.getState().option.id === model) wizard.handleInput({ type: 'yes' });
    else wizard.handleInput({ type: 'no' });
  }

  const picks = {};
  let guard = 0;
  while (wizard.phase === 'choosing') {
    if (guard++ > 500) throw new Error('walkToReview did not converge');
    const cat = CATEGORIES[wizard.getState().stepIndex];
    if (cat.multi) {
      // say YES to the first option of a multi-select, NO to the rest.
      const first = wizard.getState().option.id === cat.options[0].id;
      wizard.handleInput({ type: first ? 'yes' : 'no' });
    } else {
      picks[cat.id] = wizard.getState().option.id;
      wizard.handleInput({ type: 'yes' });
    }
  }
  return { picks };
}

// Poll `fn` until it returns truthy or the deadline passes.
async function waitFor(fn, { timeout = 10000, interval = 50 } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, interval));
  }
}

module.exports = { walkToReview, waitFor };
