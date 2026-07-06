// Landing A/B toggle — Variant B.
//
// The app renders every phase from server state (see app.js). This module is a
// thin, opt-in decorator: when the page is loaded with ?variant=b it rewrites
// ONLY the landing screen (the setup/speed step — the first thing a visitor
// sees) into a distinct editorial hero with its own headline, layout and CTA
// copy. All other phases, and Variant A, are left completely untouched.
//
// app.js calls window.VariantB.afterRender(state) at the end of every render()
// (a single guarded line). If this file is absent the app is unaffected.

(function () {
  const params = new URLSearchParams(location.search);
  const variant = params.get('variant') === 'b' ? 'b' : 'a';
  const isB = variant === 'b';

  if (isB) document.body.classList.add('variant-b');

  // Discoverable toggle so the experiment is easy to flip (and to QA).
  function mountSwitch() {
    if (document.querySelector('.variant-switch')) return;
    const other = isB ? 'a' : 'b';
    const url = new URL(location.href);
    if (other === 'a') url.searchParams.delete('variant');
    else url.searchParams.set('variant', 'b');
    const a = document.createElement('a');
    a.className = 'variant-switch';
    a.href = url.pathname + url.search;
    a.innerHTML = `landing · <b>${variant.toUpperCase()}</b> → ${other.toUpperCase()}`;
    document.body.appendChild(a);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSwitch);
  } else {
    mountSwitch();
  }

  // Keep ?variant=b on internal nav links so the experiment persists.
  function decorateLinks() {
    if (!isB) return;
    document.querySelectorAll('a[href^="/"], a[href^="./"]').forEach((a) => {
      if (a.classList.contains('variant-switch')) return;
      try {
        const u = new URL(a.getAttribute('href'), location.origin);
        if (!u.searchParams.has('variant')) {
          u.searchParams.set('variant', 'b');
          a.setAttribute('href', u.pathname + u.search);
        }
      } catch { /* leave odd hrefs alone */ }
    });
  }

  // The distinct Variant-B hero, injected over the default setup screen.
  function decorateLanding(state) {
    const screen = document.querySelector('#stage .screen');
    const prompt = screen && screen.querySelector('.prompt');
    if (!prompt) return;
    screen.classList.add('is-landing-b');

    // Speed the visitor is currently being offered (option flips on "No").
    const speed = (state.option && state.option.label) || 'Fast';
    const speedHint = (state.option && state.option.hint) || '';

    // Rebuild the prompt as an editorial hero. The pick card is preserved so
    // the underlying yes/no flow keeps working; only presentation changes.
    prompt.innerHTML = `
      <span class="vb-kicker">No typing · press yes or no</span>
      <h1 class="vb-headline">A dog is about to build you a <span class="grad">real website</span>.</h1>
      <p class="vb-sub">Answer a handful of yes/no questions and the AI designs, writes,
        illustrates and polishes a complete single-page site — live, in minutes. First:
        how hard should it think?</p>
      <div class="pick">
        <span class="pick-label">${speed}</span>
        ${speedHint ? `<span class="pick-hint">${speedHint}</span>` : ''}
      </div>`;

    // Distinct CTA copy for Variant B.
    const yes = screen.querySelector('.half.yes .word');
    const no = screen.querySelector('.half.no .word');
    if (yes) yes.textContent = `Start at ${speed}`;
    if (no) no.textContent = 'Try another speed';
  }

  window.VariantB = {
    variant,
    afterRender(state) {
      decorateLinks();
      if (isB && state && state.phase === 'setup') decorateLanding(state);
    },
  };
})();
