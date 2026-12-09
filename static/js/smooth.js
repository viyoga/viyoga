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

  // Lenis turns the wheel into an eased target instead of discrete jumps:
  // continuous motion at display refresh is what reads as "buttery" on 60/120Hz.
  if (!window.Lenis) return;
  if (mq && mq('(prefers-reduced-motion: reduce)').matches) return;

  const lenis = new window.Lenis({
    lerp: 0.12,        // crisp, continuous easing matching desktop target feel
    wheelMultiplier: 1,
    smoothWheel: true,
    syncTouch: false,  // keep native momentum scrolling on touch devices
    anchors: true,
  });

  // Single unified desktop RAF loop: drive Lenis first, then background effects
  // in the same vsync tick so scroll and canvases never contend across separate RAFs.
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
    lenis.raf(time);
    frameCallbacks.forEach((fn) => fn(time));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Handy for debugging and for anything that needs to drive the scroller.
  window.__lenis = lenis;
})();
