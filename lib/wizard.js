// Server-authoritative wizard state machine.
//
// THE choice-input abstraction: every input source (mouse today, ESP32 later)
// sends the same small event vocabulary through handleInput(). Nothing else
// mutates wizard state.
//
// Event vocabulary:
//   { type: 'nav', dir: 'up' | 'down' }   move the highlight
//   { type: 'select' }                    pick highlighted (toggle on multi steps)
//   { type: 'choose', index: n }          highlight + select in one (mouse/touch)
//   { type: 'confirm' }                   advance a multi step / review step
//   { type: 'back' }                      previous step
//   { type: 'reset' }                     start over

const { CATEGORIES } = require('./schema');

const REVIEW_STEP = CATEGORIES.length; // virtual step after the last category

class Wizard {
  constructor({ onGenerate }) {
    this.onGenerate = onGenerate; // async ({selections}) => { url }
    this.reset();
  }

  reset() {
    this.stepIndex = 0;
    this.highlighted = 0;
    this.selections = {}; // categoryId -> optionId | optionId[]
    this.phase = 'choosing'; // choosing | review | generating | done | error
    this.result = null; // { url, generator } when done
    this.error = null;
  }

  get category() {
    return this.stepIndex < CATEGORIES.length ? CATEGORIES[this.stepIndex] : null;
  }

  optionCount() {
    if (this.phase === 'review') return 2; // [Generate, Start over]
    if (this.phase === 'done' || this.phase === 'error') return 1; // [Start over]
    const cat = this.category;
    return cat ? cat.options.length : 0;
  }

  handleInput(event) {
    switch (event.type) {
      case 'nav': return this.nav(event.dir);
      case 'choose': this.highlighted = clamp(event.index, this.optionCount()); return this.select();
      case 'select': return this.select();
      case 'confirm': return this.confirm();
      case 'back': return this.back();
      case 'reset': this.reset(); return;
      default: /* unknown events are ignored so firmware can be ahead of server */ return;
    }
  }

  nav(dir) {
    const n = this.optionCount();
    if (n === 0) return;
    const delta = dir === 'up' ? -1 : 1;
    this.highlighted = (this.highlighted + delta + n) % n;
  }

  select() {
    if (this.phase === 'generating') return;
    if (this.phase === 'review') return this.confirmReview(this.highlighted);
    if (this.phase === 'done' || this.phase === 'error') { this.reset(); return; }

    const cat = this.category;
    if (!cat) return;
    const opt = cat.options[this.highlighted];
    if (cat.multi) {
      const cur = new Set(this.selections[cat.id] || []);
      cur.has(opt.id) ? cur.delete(opt.id) : cur.add(opt.id);
      this.selections[cat.id] = [...cur];
    } else {
      this.selections[cat.id] = opt.id;
      this.advance();
    }
  }

  confirm() {
    if (this.phase === 'review') return this.confirmReview(this.highlighted);
    if (this.phase === 'done' || this.phase === 'error') { this.reset(); return; }
    const cat = this.category;
    if (cat && cat.multi) {
      if (!this.selections[cat.id]) this.selections[cat.id] = [];
      this.advance();
    }
  }

  confirmReview(index) {
    if (index === 1) { this.reset(); return; }
    this.startGeneration();
  }

  advance() {
    this.stepIndex += 1;
    this.highlighted = 0;
    if (this.stepIndex >= REVIEW_STEP) this.phase = 'review';
  }

  back() {
    if (this.phase === 'generating') return;
    if (this.phase === 'done' || this.phase === 'error') { this.reset(); return; }
    if (this.phase === 'review') {
      this.phase = 'choosing';
      this.stepIndex = REVIEW_STEP - 1;
    } else if (this.stepIndex > 0) {
      this.stepIndex -= 1;
    }
    this.highlighted = 0;
  }

  startGeneration() {
    this.phase = 'generating';
    this.error = null;
    Promise.resolve(this.onGenerate({ selections: this.selections }))
      .then((result) => {
        this.result = result;
        this.phase = 'done';
      })
      .catch((err) => {
        this.error = String(err.message || err);
        this.phase = 'error';
      });
  }

  // Everything a renderer (browser UI, or later an ESP32 display) needs.
  getState() {
    const cat = this.phase === 'choosing' ? this.category : null;
    return {
      phase: this.phase,
      stepIndex: this.stepIndex,
      totalSteps: CATEGORIES.length,
      highlighted: this.highlighted,
      category: cat,
      selections: this.selections,
      summary: CATEGORIES.map((c) => ({
        id: c.id,
        title: c.title,
        picked: [].concat(this.selections[c.id] || []).map(
          (id) => (c.options.find((o) => o.id === id) || { label: id }).label
        ),
      })),
      result: this.result,
      error: this.error,
    };
  }
}

function clamp(i, n) {
  return Math.max(0, Math.min(n - 1, Number(i) || 0));
}

module.exports = { Wizard };
