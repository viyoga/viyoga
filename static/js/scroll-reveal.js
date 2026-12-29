/* Scroll reveal: targets slide in from alternating sides as they enter the
   viewport (44px offset, 580ms ease-out transform, 480ms opacity, 60ms
   stagger). Registered through ViyogaPage so it re-arms after every Swup
   swap; the matching hidden/revealed states live in style.css (.rv / .rv-in
   / .rv-done, html.reveal-armed / reveal-ready). */
(function () {
  'use strict';

  var root = document.documentElement;

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  var STAGGER = 60;
  var DURATION = 580;
  var OFFSET = 44;
  var TRIGGER_MARGIN = '0px 0px -12% 0px';

  var TARGETS = [
    '.back-link a',
    '#hero .terminal',
    '.novel-hero .novel-hero-terminal',
    '.chapter-bar',
    '#notes .section-header',
    { sel: '#notes .novel-card', grid: true },
    '#stack .section-header',
    { sel: '#stack .stack-card', grid: true },
    '#dictionary .section-header',
    '#dictionary .terminal',
    '#stats .section-header',
    { sel: '#stats .stat-card', grid: true },
    '.chapter-list .section-header',
    { sel: '.chapter-list .chapter-card', grid: true },
    '.terminal-walldiff',
    '.terminal-dict',
    '.chapter-body > .chapter-name',
    '.chapter-body > .chapter-divider',
    /* target the glass links themselves (not their wrappers): an ancestor
       animating opacity would become a backdrop root and strip their blur */
    { sel: '.page-nav a', grid: true }
  ];

  var io = null;
  var timers = [];
  var items = [];
  var itemByEl = null;
  var firstBatchDone = false;
  var active = false;
  var armFallback = 0;
  var bottomHandler = null;
  var focusHandler = null;

  function collect(swup) {
    var list = [];
    var seen = [];
    var order = 0;
    for (var t = 0; t < TARGETS.length; t++) {
      var rule = TARGETS[t];
      var sel = typeof rule === 'string' ? rule : rule.sel;
      var grid = typeof rule === 'object' && rule.grid;
      var els;
      try { els = swup.querySelectorAll(sel); } catch (e) { els = []; }
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (seen.indexOf(el) !== -1) continue;
        seen.push(el);
        var side = grid ? (i % 2 === 0 ? -1 : 1) : (order % 2 === 0 ? -1 : 1);
        list.push({ el: el, order: order++, dx: side * OFFSET });
      }
    }
    return list;
  }

  function finishReveal(el) {
    if (!el) return;
    el.classList.remove('rv');
    el.classList.remove('rv-in');
    el.classList.add('rv-done');
    el.style.removeProperty('--rv-delay');
    el.style.removeProperty('--rv-dx');
    el.__rvRevealed = false;
  }

  function applyReveal(it, delay) {
    var el = it.el;
    if (!el || el.__rvRevealed) return;
    el.__rvRevealed = true;
    delay = Math.max(0, delay || 0);
    el.style.setProperty('--rv-delay', Math.round(delay) + 'ms');
    el.classList.add('rv-in');
    var timer = setTimeout(function () { finishReveal(el); }, DURATION + delay + 160);
    timers.push(timer);
  }

  function revealBatch(batch) {
    if (!batch.length) return;
    batch.sort(function (a, b) { return a.order - b.order; });
    var isFirst = !firstBatchDone;
    firstBatchDone = true;
    var max = isFirst ? 6 : 5;
    for (var i = 0; i < batch.length; i++) {
      applyReveal(batch[i], Math.min(i, max) * STAGGER);
    }
  }

  function destroy() {
    active = false;
    if (io) { try { io.disconnect(); } catch (e) {} io = null; }
    if (bottomHandler) {
      window.removeEventListener('scroll', bottomHandler);
      window.removeEventListener('resize', bottomHandler);
      bottomHandler = null;
    }
    if (focusHandler) {
      document.removeEventListener('focusin', focusHandler, true);
      focusHandler = null;
    }
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
    if (armFallback) { clearTimeout(armFallback); armFallback = 0; }
    if (itemByEl) {
      itemByEl.forEach(function (it) {
        /* finish first so old content stays visible for the leaving slide */
        if (it && it.el) finishReveal(it.el);
      });
    }
    items = [];
    itemByEl = null;
    /* Swup is about to swap #swup: drop reveal-ready so the pre-hide rule
       holds the new content hidden until page:view runs init again. */
    if (root.classList.contains('reveal-ready')) {
      root.classList.remove('reveal-ready');
      armFallback = setTimeout(function () {
        if (!root.classList.contains('reveal-ready')) root.classList.remove('reveal-armed');
      }, 2600);
    }
  }

  function init() {
    /* If the head fallback already gave up arming the page (slow load that
       beat this script), don't hide content now just to reveal it again. */
    if (!root.classList.contains('reveal-armed')) return;
    destroy();
    if (reduced) { root.classList.remove('reveal-armed'); return; }
    var swup = document.getElementById('swup');
    if (!swup) { root.classList.remove('reveal-armed'); return; }

    items = collect(swup);
    if (!items.length) { root.classList.remove('reveal-armed'); return; }
    itemByEl = new Map();
    if (armFallback) { clearTimeout(armFallback); armFallback = 0; }

    items.forEach(function (it) {
      it.el.classList.remove('rv-done');
      it.el.classList.add('rv');
      it.el.style.setProperty('--rv-dx', it.dx + 'px');
      it.el.__rvRevealed = false;
      itemByEl.set(it.el, it);
    });
    root.classList.add('reveal-armed');
    root.classList.add('reveal-ready');

    /* flush the hidden state before the observer can start the transition */
    void swup.offsetWidth;

    firstBatchDone = false;
    active = true;
    io = new IntersectionObserver(function (entries) {
      if (!active) return;
      var batch = [];
      for (var i = 0; i < entries.length; i++) {
        var en = entries[i];
        if (!en.isIntersecting) continue;
        io.unobserve(en.target);
        var it = itemByEl && itemByEl.get(en.target);
        if (it) batch.push(it);
      }
      if (!batch.length) return;
      requestAnimationFrame(function () {
        if (!active) return;
        revealBatch(batch);
      });
    }, { root: null, rootMargin: TRIGGER_MARGIN, threshold: 0 });

    items.forEach(function (it) { io.observe(it.el); });

    /* Keyboard users can tab into a still-hidden target below the observer's
       -12% line; reveal it at once so focus is never on invisible content. */
    focusHandler = function (e) {
      if (!active || !e.target || !e.target.closest) return;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.el.__rvRevealed) continue;
        if (it.el === e.target || it.el.contains(e.target)) {
          if (io) { try { io.unobserve(it.el); } catch (err) {} }
          revealBatch([it]);
        }
      }
    };
    document.addEventListener('focusin', focusHandler, true);

    /* Anything resting in the bottom 12% of the viewport can never cross the
       observer threshold when the page is already at max scroll (e.g. the
       reading page's bottom .page-nav). When the bottom is reached, reveal
       any still-pending target that is on screen. */
    var bottomQueued = false;
    bottomHandler = function () {
      if (!active || bottomQueued) return;
      bottomQueued = true;
      requestAnimationFrame(function () {
        bottomQueued = false;
        if (!active) return;
        var doc = document.documentElement;
        var vh = window.innerHeight || doc.clientHeight;
        var atBottom = (window.scrollY || window.pageYOffset || 0) + vh >= doc.scrollHeight - 2;
        if (!atBottom) return;
        var batch = [];
        items.forEach(function (it) {
          if (it.el.__rvRevealed || !it.el.classList.contains('rv')) return;
          var r = it.el.getBoundingClientRect();
          if (r.height > 0 && r.top < vh && r.bottom > 0) {
            if (io) io.unobserve(it.el);
            batch.push(it);
          }
        });
        if (batch.length) revealBatch(batch);
      });
    };
    window.addEventListener('scroll', bottomHandler, { passive: true });
    window.addEventListener('resize', bottomHandler, { passive: true });
    bottomHandler();
  }

  var module = { name: 'scroll-reveal', init: init, destroy: destroy };
  if (window.ViyogaPage && typeof window.ViyogaPage.register === 'function') {
    window.ViyogaPage.register('scroll-reveal', module);
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
  window.__revealBoot = true;
})();
