(() => {
  'use strict';

  const root = document.documentElement;
  const mq = window.matchMedia ? window.matchMedia.bind(window) : null;
  const isMobileOrCoarse = !!(mq && mq('(max-width: 768px), (hover: none), (pointer: coarse)').matches);

  // Mobile keeps the "page is moving" signal so phone scroll stays light.
  // Desktop skips root class toggling and keeps background canvases running.
  if (isMobileOrCoarse) {
    let idle;
    function markScrolling() {
      root.classList.add('is-scrolling');
      clearTimeout(idle);
      idle = setTimeout(() => root.classList.remove('is-scrolling'), 140);
    }
    window.addEventListener('scroll', markScrolling, { passive: true });
    return;
  }

  // Unified desktop RAF loop (Lenis temporarily disabled so desktop uses
  // pure native scrolling while keeping Flue, Grid, and Ruler in one tick).
  if (mq && mq('(prefers-reduced-motion: reduce)').matches) return;

  const frameCallbacks = new Set();
  window.__viyogaFrame = {
    add(fn) {
      if (typeof fn === 'function') frameCallbacks.add(fn);
    },
    remove(fn) {
      frameCallbacks.delete(fn);
    },
  };

  function frame(time) {
    frameCallbacks.forEach((fn) => fn(time));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
