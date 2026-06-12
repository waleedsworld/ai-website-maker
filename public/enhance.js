// Progressive-enhancement layer. Adds micro-interactions without touching the
// app's render logic: app.js rebuilds #stage on every state broadcast, so we
// watch for that and re-decorate. Everything here is cosmetic and null-safe —
// if it throws, the core wizard is unaffected.

(function () {
  'use strict';

  // Keycap hints on the two big halves (theme.css renders attr(data-key)).
  function decorateHalves(root) {
    root.querySelectorAll('.half[data-ev] .word').forEach(function (word) {
      var ev = word.closest('.half').dataset.ev;
      word.dataset.key = ev === 'yes' ? 'Y' : 'N';
    });
  }

  // Lightweight click ripple on the halves for tactile feedback.
  function ripple(e) {
    var el = e.currentTarget;
    var r = document.createElement('span');
    var rect = el.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height);
    r.style.cssText =
      'position:absolute;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%) scale(0);' +
      'width:' + size + 'px;height:' + size + 'px;left:' + (e.clientX - rect.left) + 'px;top:' + (e.clientY - rect.top) + 'px;' +
      'background:radial-gradient(circle,rgba(255,255,255,.28),transparent 60%);' +
      'animation:awm-ripple .55s ease-out forwards;';
    el.appendChild(r);
    setTimeout(function () { r.remove(); }, 560);
  }

  function wireRipples(root) {
    root.querySelectorAll('.half[data-ev]').forEach(function (el) {
      if (el.dataset.rippleWired) return;
      el.dataset.rippleWired = '1';
      el.style.position = el.style.position || 'relative';
      el.addEventListener('click', ripple);
    });
  }

  function enhanceStage(root) {
    try { decorateHalves(root); wireRipples(root); } catch (_) {}
  }

  // Inject the ripple keyframes once.
  var kf = document.createElement('style');
  kf.textContent = '@keyframes awm-ripple{to{transform:translate(-50%,-50%) scale(2.4);opacity:0}}';
  document.head.appendChild(kf);

  // ── wizard page ──
  var stage = document.getElementById('stage');
  if (stage) {
    enhanceStage(stage);
    new MutationObserver(function () { enhanceStage(stage); }).observe(stage, { childList: true, subtree: true });
  }

  // ── gallery page: drop the shimmer skeleton once each preview loads ──
  function wireGallery() {
    document.querySelectorAll('.card .frame iframe').forEach(function (f) {
      var card = f.closest('.card');
      if (!card || card.dataset.wired) return;
      card.dataset.wired = '1';
      if (f.contentDocument && f.contentDocument.readyState === 'complete') card.classList.add('loaded');
      f.addEventListener('load', function () { card.classList.add('loaded'); });
      // safety net: reveal after a beat even if load never fires
      setTimeout(function () { card.classList.add('loaded'); }, 4000);
    });
  }
  var grid = document.getElementById('grid');
  if (grid) {
    wireGallery();
    new MutationObserver(wireGallery).observe(grid, { childList: true, subtree: true });
  }
})();
