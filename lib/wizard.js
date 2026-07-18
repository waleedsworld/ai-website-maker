// Server-authoritative wizard: a sequence of YES/NO questions.
//
// The wizard proposes one option at a time ("Make it a Portfolio?"). YES
// accepts it and moves to the next category; NO proposes the next option
// (wrapping around). Multi-select categories ask YES/NO once per option.
// The final question builds the site.
//
// THE choice-input abstraction: every input source (mouse/keyboard today,
// two hardware buttons later) sends the same events through handleInput():
//   { type: 'yes' } | { type: 'no' } | { type: 'back' } | { type: 'reset' }

const { CATEGORIES } = require('./schema');

// Speed/quality options, asked as a setup step before the website questions.
// The CLI model alias maps to `claude --model` / `codex --model`.
const MODELS = [
  { id: 'haiku', label: 'Fast', hint: 'Haiku — single pass, ~2-3 min' },
  { id: 'sonnet', label: 'Balanced', hint: 'Sonnet — full design pipeline, ~15 min' },
  { id: 'opus', label: 'Best', hint: 'Opus — full pipeline, slowest, sharpest' },
];
const DEFAULT_MODEL = 'haiku';

class Wizard {
  constructor({ onGenerate, onChange = () => {} }) {
    this.onGenerate = onGenerate; // async ({selections, model}) => { url, generator }
    this.onChange = onChange;     // called when state changes outside handleInput
    this.reset();
  }

  reset() {
    this.stepIndex = 0;   // category index
    this.optionIndex = 0; // proposed option within the category
    this.selections = {}; // categoryId -> optionId | optionId[]
    this.model = DEFAULT_MODEL;
    this.modelIndex = 0;  // proposed model during setup
    this.phase = 'setup'; // setup | choosing | review | generating | done | error
    this.trail = [];      // snapshots for back()
    this.result = null;
    this.error = null;
  }

  handleInput(event) {
    if (this.phase === 'generating') return;
    switch ((event || {}).type) {
      case 'yes': return this.answer(true);
      case 'no': return this.answer(false);
      case 'back': return this.back();
      case 'reset': return this.reset();
    }
  }

  answer(yes) {
    if (this.phase === 'setup') {
      if (yes) { this.model = MODELS[this.modelIndex].id; this.phase = 'choosing'; }
      else this.modelIndex = (this.modelIndex + 1) % MODELS.length;
      return;
    }
    if (this.phase === 'review') {
      return yes ? this.startGeneration() : this.reset();
    }
    if (this.phase === 'done' || this.phase === 'error') {
      if (yes) this.reset();
      return;
    }

    const cat = CATEGORIES[this.stepIndex];
    const opt = cat.options[this.optionIndex];
    this.trail.push({ stepIndex: this.stepIndex, optionIndex: this.optionIndex, selections: structuredClone(this.selections) });

    if (cat.multi) {
      if (yes) this.selections[cat.id] = [...(this.selections[cat.id] || []), opt.id];
      // multi asks each option exactly once, yes or no
      if (this.optionIndex + 1 < cat.options.length) this.optionIndex += 1;
      else this.nextCategory();
    } else if (yes) {
      this.selections[cat.id] = opt.id;
      this.nextCategory();
    } else {
      this.optionIndex = (this.optionIndex + 1) % cat.options.length;
    }
  }

  nextCategory() {
    this.stepIndex += 1;
    this.optionIndex = 0;
    if (this.stepIndex >= CATEGORIES.length) this.phase = 'review';
  }

  back() {
    if (this.phase === 'done' || this.phase === 'error') return this.reset();
    if (this.phase === 'setup') return;
    const prev = this.trail.pop();
    if (!prev) { this.phase = 'setup'; return; } // back out of the first question
    this.stepIndex = prev.stepIndex;
    this.optionIndex = prev.optionIndex;
    this.selections = prev.selections;
    this.phase = 'choosing';
  }

  startGeneration() {
    this.phase = 'generating';
    this.genStartedAt = Date.now();
    Promise.resolve(this.onGenerate({ selections: this.selections, model: this.model }))
      .then((result) => { this.result = result; this.phase = 'done'; })
      .catch((err) => { this.error = String(err.message || err); this.phase = 'error'; })
      .then(() => this.onChange());
  }

  // The current yes/no question plus everything a renderer needs.
  getState() {
    const base = {
      phase: this.phase,
      stepIndex: Math.min(this.stepIndex, CATEGORIES.length - 1),
      totalSteps: CATEGORIES.length,
      summary: this.summary(),
      model: this.model,
      genStartedAt: this.genStartedAt || null,
      result: this.result,
      error: this.error,
    };
    if (this.phase === 'setup') {
      const m = MODELS[this.modelIndex];
      return { ...base, category: 'Speed', option: m, question: `Generation speed — “${m.label}”?` };
    }
    if (this.phase === 'choosing') {
      const cat = CATEGORIES[this.stepIndex];
      const opt = cat.options[this.optionIndex];
      return {
        ...base,
        category: cat.title,
        option: opt,
        question: cat.multi ? `Include “${opt.label}”?` : `${cat.title} — “${opt.label}”?`,
      };
    }
    if (this.phase === 'review') return { ...base, question: 'Build your website now?' };
    if (this.phase === 'done') return { ...base, question: 'Make another site?' };
    if (this.phase === 'error') return { ...base, question: 'Start over?' };
    return base; // generating
  }

  summary() {
    return CATEGORIES.map((c) => ({
      title: c.title,
      picked: [].concat(this.selections[c.id] || []).map(
        (id) => (c.options.find((o) => o.id === id) || { label: id }).label
      ),
    }));
  }
}

module.exports = { Wizard, MODELS };
