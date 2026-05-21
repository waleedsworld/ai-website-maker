// Dumb renderer of server-side wizard state. Clicks and keyboard both send
// the same yes/no events over the WebSocket future hardware buttons will use.

const stage = document.getElementById('stage');
const connEl = document.getElementById('conn');

let ws;
let state = null;
let status = null;
let previewUrl = null;

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { connEl.textContent = '● live'; connEl.className = 'conn ok'; };
  ws.onclose = () => {
    connEl.textContent = '○ reconnecting…';
    connEl.className = 'conn';
    setTimeout(connect, 1000);
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.kind === 'state') { state = msg.state; status = msg.status; previewUrl = msg.previewUrl; render(); }
  };
}

function send(type) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type }));
}

document.addEventListener('keydown', (e) => {
  const map = { y: 'yes', ArrowRight: 'yes', Enter: 'yes', n: 'no', ArrowLeft: 'no', Escape: 'back' };
  if (map[e.key]) { e.preventDefault(); send(map[e.key]); }
});

function render() {
  if (!state) return;
  if (state.phase === 'setup' || state.phase === 'choosing') renderQuestion();
  else if (state.phase === 'review') renderReview();
  else if (state.phase === 'generating') renderGenerating();
  else if (state.phase === 'done') renderDone();
  else renderError();
  bind();
  // Optional landing A/B decorator (variant-b.js); no-op if absent or variant A.
  if (window.VariantB) window.VariantB.afterRender(state);
}

// The immersive split: question floats up top, the whole lower screen is two
// huge YES / NO halves.
function screen(inner, { yes = 'Yes', no = 'No', canUndo = true } = {}) {
  return `
    <section class="screen" aria-live="polite">
      <div class="prompt">${inner}</div>
      ${canUndo ? '<button type="button" class="undo" data-ev="back" aria-label="Undo last choice">↺ undo</button>' : ''}
      <div class="choice" role="group" aria-label="Answer">
        <button type="button" class="half no" data-ev="no" aria-label="${esc(no)}"><span class="glyph" aria-hidden="true">✕</span><span class="word">${no}</span></button>
        <button type="button" class="half yes" data-ev="yes" aria-label="${esc(yes)}"><span class="glyph" aria-hidden="true">✓</span><span class="word">${yes}</span></button>
      </div>
    </section>`;
}

// Strip HTML/quotes so server-provided labels are safe inside an attribute.
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function dots() {
  const done = state.stepIndex;
  return `<div class="dots" role="progressbar" aria-label="Progress"
      aria-valuemin="0" aria-valuemax="${state.totalSteps}" aria-valuenow="${done}"
      aria-valuetext="Step ${Math.min(done + 1, state.totalSteps)} of ${state.totalSteps}">${
    Array.from({ length: state.totalSteps }, (_, i) =>
      `<i aria-hidden="true" class="${i < state.stepIndex ? 'done' : i === state.stepIndex && state.phase === 'choosing' ? 'now' : ''}"></i>`).join('')}</div>`;
}

function renderQuestion() {
  const o = state.option;
  const inner = `
    ${state.phase === 'choosing' ? dots() : '<p class="eyebrow">Step 1 · Speed</p>'}
    <p class="category">${state.category}</p>
    <h1 class="question">${state.question}</h1>
    <div class="pick">
      ${o.swatch ? `<span class="swatch">${o.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span>` : ''}
      <span class="pick-label">${o.label}</span>
      ${o.hint ? `<span class="pick-hint">${o.hint}</span>` : ''}
    </div>`;
  stage.innerHTML = screen(inner, { yes: 'Yes', no: 'No, next' });
}

function renderReview() {
  const inner = `
    <p class="category">Review</p>
    <h1 class="question">${state.question}</h1>
    <ul class="summary">
      <li><span>Speed</span><strong>${state.model}</strong></li>
      ${state.summary.map((s) => `<li><span>${s.title}</span><strong>${s.picked.join(', ') || '—'}</strong></li>`).join('')}
    </ul>`;
  stage.innerHTML = screen(inner, { yes: 'Build it', no: 'Start over' });
}

let tick = null;

function fmtElapsed(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

let previewTick = null;

function renderGenerating() {
  // Update in place: rebuilding the DOM on every status broadcast would
  // reload the live preview iframe and kill the effect. But if the preview
  // URL arrived after the screen was first built, fall through and rebuild
  // once so the spinner upgrades to the live iframe.
  if (document.getElementById('gen-screen')) {
    const upgradeToFrame = previewUrl && !document.getElementById('preview-frame');
    if (!upgradeToFrame) {
      const s = document.getElementById('gen-status');
      if (s) s.textContent = status || 'Assembling your choices into a website…';
      return;
    }
  }

  stage.innerHTML = previewUrl ? `
    <section class="gen-screen" id="gen-screen">
      <iframe id="preview-frame" class="preview-frame" title="Live preview of your site being built" src="${previewUrl}"></iframe>
      <div class="gen-overlay">
        <div class="gen-pill" role="status" aria-live="polite">
          <div class="spinner small" aria-hidden="true"></div>
          <strong id="elapsed" class="gen-elapsed"></strong>
          <span id="gen-status" class="gen-status">${status || 'Building your site…'}</span>
        </div>
      </div>
    </section>` : `
    <section class="screen center" id="gen-screen">
      <div class="spinner" aria-hidden="true"></div>
      <h1 class="question">Building your site…</h1>
      <p class="elapsed" id="elapsed"></p>
      <p class="status" id="gen-status" role="status" aria-live="polite">${status || 'The AI is assembling your choices into a website.'}</p>
    </section>`;

  clearInterval(tick);
  tick = setInterval(() => {
    const el = document.getElementById('elapsed');
    if (!el || !state.genStartedAt) return clearInterval(tick);
    el.textContent = fmtElapsed(Date.now() - state.genStartedAt);
  }, 1000);

  clearInterval(previewTick);
  if (previewUrl) {
    const frame = document.getElementById('preview-frame');
    // follow the newest content: the page writes top-down, so the bottom is
    // where the site is visibly "forming"
    frame.addEventListener('load', () => {
      try {
        const w = frame.contentWindow;
        w.scrollTo({ top: w.document.documentElement.scrollHeight, behavior: 'smooth' });
      } catch { /* cross-origin safety */ }
    });
    previewTick = setInterval(() => {
      if (!document.getElementById('preview-frame')) return clearInterval(previewTick);
      frame.src = `${previewUrl}?t=${Date.now()}`;
    }, 3000);
  }
}

function renderDone() {
  clearInterval(tick);
  clearInterval(previewTick);
  const { url, generator, seconds, imagesPending } = state.result;
  const inner = `
    <p class="category">Done · ${generator}${seconds ? ` · built in ${fmtElapsed(seconds * 1000)}` : ''}</p>
    ${imagesPending ? '<p class="status">Images are still generating — watch them pop in right on your site, or skip them from the bar at the bottom of the page.</p>' : ''}
    <h1 class="question">Your site is ready 🎉</h1>
    <iframe class="preview" src="${url}" title="Generated site preview"></iframe>
    <a class="open" href="${url}" target="_blank">Open full size ↗</a>
    <p class="category">${state.question}</p>`;
  stage.innerHTML = screen(inner, { yes: 'New site', no: 'Keep viewing', canUndo: false });
}

function renderError() {
  const inner = `
    <p class="category">Error</p>
    <h1 class="question">Something went wrong</h1>
    <p class="status">${state.error || ''}</p>`;
  stage.innerHTML = screen(inner, { yes: 'Start over', no: 'Wait', canUndo: false });
}

function bind() {
  stage.querySelectorAll('[data-ev]').forEach((el) => {
    el.addEventListener('click', () => send(el.dataset.ev));
  });
}

connect();
