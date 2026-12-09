(() => {
  'use strict';

  // viyoga serves this as static/js/grid.js behind a #grid-canvas element
  // (the extension uses #bg-canvas) — accept either.
  const c = document.getElementById('grid-canvas') || document.getElementById('bg-canvas');
  if (!c) return;

  // Phones use the flue smoke only; skip the grid RAF loop entirely.
  if (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) return;

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn && (conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g')) {
    return;
  }

  const ctx = c.getContext('2d');
  // When the Flue layer is present the grid canvas is edge-masked in CSS
  // instead of being filled with an opaque theme-colour band — otherwise the
  // band would paint over the smoke.
  const flue = !!document.getElementById('flue-canvas');
  let mx = -9999, my = -9999, lmx = -9999, lmy = -9999;
  let pts = [];
  const SPACING = 55;
  const RADIUS = 180;
  const STRENGTH = 0.22;
  const DAMP = 0.88;
  const SPRING = 0.04;

  // viyoga defines both --canvas-* and --grid-* vars (same values);
  // prefer --canvas-* to match the extension, fall back to --grid-*.
  function getColors() {
    const cs = getComputedStyle(document.documentElement);
    const pick = (a, b, fb) => cs.getPropertyValue(a).trim() || cs.getPropertyValue(b).trim() || fb;
    return {
      fade: pick('--canvas-fade', '--grid-fade', '#0A0A0C'),
      line: pick('--canvas-line', '--grid-line', 'rgba(255, 255, 255, 0.09)'),
      dot: pick('--canvas-dot', '--grid-dot', 'rgba(190, 205, 230, 0.22)'),
    };
  }
  function parseRgba(str) {
    const m = str.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s]+([\d.]+))?/);
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] != null ? +m[4] : 0.20 };
    if (str.startsWith('#')) {
      const r = parseInt(str.slice(1, 3), 16), g = parseInt(str.slice(3, 5), 16), b = parseInt(str.slice(5, 7), 16);
      return { r, g, b, a: 0.20 };
    }
    return { r: 150, g: 170, b: 220, a: 0.20 };
  }
  let cols = 0, rows_n = 0;
  let clr = getColors();
  let dotRgba = parseRgba(clr.dot);
  // Amber theme sets --grid-fade: transparent so the wallpaper shows through.
  // (custom props keep the keyword as-is: 'transparent', not rgba.)
  let fadeSolid = !isTransparent(clr.fade);
  let live = false;

  // Pre-rendered radial glow sprite so draw() never allocates gradients per frame.
  const GLOW_SIZE = 64;
  const glowSprite = document.createElement('canvas');
  glowSprite.width = GLOW_SIZE;
  glowSprite.height = GLOW_SIZE;
  const glowCtx = glowSprite.getContext('2d');
  function buildGlowSprite() {
    const half = GLOW_SIZE * 0.5;
    glowCtx.clearRect(0, 0, GLOW_SIZE, GLOW_SIZE);
    const grad = glowCtx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${dotRgba.r},${dotRgba.g},${dotRgba.b},1)`);
    grad.addColorStop(0.35, `rgba(${dotRgba.r},${dotRgba.g},${dotRgba.b},0.35)`);
    grad.addColorStop(1, `rgba(${dotRgba.r},${dotRgba.g},${dotRgba.b},0)`);
    glowCtx.fillStyle = grad;
    glowCtx.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  }
  buildGlowSprite();

  // viyoga's theme switcher dispatches this; re-read vars when it fires.
  document.addEventListener('themechange', () => {
    clr = getColors();
    dotRgba = parseRgba(clr.dot);
    fadeSolid = !isTransparent(clr.fade);
    buildGlowSprite();
  });

  function resize() {
    // The canvas is 100vh, not the window: using innerHeight made the URL bar
    // collapsing on a phone resize (and rebuild) the whole grid mid-scroll.
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    if (c.width === w && c.height === h) return;
    c.width = w;
    c.height = h;
    build();
  }

  function build() {
    pts = [];
    cols = Math.ceil(c.width / SPACING) + 2;
    rows_n = Math.ceil(c.height / SPACING) + 2;
    for (let r = 0; r < rows_n; r++) {
      for (let col = 0; col < cols; col++) {
        pts.push({
          ox: col * SPACING,
          oy: r * SPACING,
          x: col * SPACING,
          y: r * SPACING,
          vx: 0, vy: 0,
          phase: Math.random() * Math.PI * 2,
          flick: 0.003 + Math.random() * 0.007,
        });
      }
    }
  }

  function isTransparent(v) {
    const s = v.trim().toLowerCase();
    return s === 'transparent' || s.replace(/\s+/g, '') === 'rgba(0,0,0,0)';
  }
  function hexAlpha(hex, a) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  function draw(now = performance.now()) {
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);

    // Amber skips this fill (transparent --grid-fade) so the wallpaper shows.
    if (fadeSolid && !flue) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, clr.fade);
      grad.addColorStop(0.12, hexAlpha(clr.fade, 0));
      grad.addColorStop(0.88, hexAlpha(clr.fade, 0));
      grad.addColorStop(1, clr.fade);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    const len = pts.length;
    ctx.strokeStyle = clr.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let col = 0; col < cols; col++) {
      for (let r = 0; r < rows_n; r++) {
        const idx = r * cols + col;
        if (idx >= len) break;
        const p = pts[idx];
        if (r === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
    }
    for (let r = 0; r < rows_n; r++) {
      for (let col = 0; col < cols; col++) {
        const idx = r * cols + col;
        if (idx >= len) break;
        const p = pts[idx];
        if (col === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();

    // Batch all resting dots into one path, and collect glowing hover dots.
    const glowList = [];
    const radiusSq = RADIUS * RADIUS;
    ctx.fillStyle = clr.dot;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      const p = pts[i];
      const dx = p.x - mx, dy = p.y - my;
      const distSq = dx * dx + dy * dy;
      if (distSq < radiusSq) {
        const t = 1 - Math.sqrt(distSq) / RADIUS;
        const glow = t * t * 0.85;
        if (glow > 0.02) {
          glowList.push(p, glow);
          continue;
        }
      }
      ctx.moveTo(p.x + 1.5, p.y);
      ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
    }
    ctx.fill();

    // Draw hover halos using pre-baked sprite in a single lighter pass, then cores.
    if (glowList.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let j = 0; j < glowList.length; j += 2) {
        const p = glowList[j];
        const glow = glowList[j + 1];
        const blink = 0.90 + 0.10 * Math.sin(now * p.flick + p.phase);
        const outer = 7 + glow * 10;
        ctx.globalAlpha = (0.09 + glow * 0.22) * blink;
        ctx.drawImage(glowSprite, p.x - outer, p.y - outer, outer * 2, outer * 2);
      }
      ctx.restore();

      for (let j = 0; j < glowList.length; j += 2) {
        const p = glowList[j];
        const glow = glowList[j + 1];
        const blink = 0.90 + 0.10 * Math.sin(now * p.flick + p.phase);
        ctx.fillStyle = `rgba(${dotRgba.r},${dotRgba.g},${dotRgba.b},${dotRgba.a + glow * 0.35 * blink})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.5 + glow * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const RADIUS_SQ = RADIUS * RADIUS;
  function pushAt(cx, cy) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const dx = p.ox - cx;
      const dy = p.oy - cy;
      const distSq = dx * dx + dy * dy;

      if (distSq < RADIUS_SQ && distSq > 1) {
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / RADIUS) * STRENGTH / dist;
        p.vx += dx * force;
        p.vy += dy * force;
      }
    }
  }

  const useSharedFrame = !!window.__viyogaFrame;
  let clock = 0;
  let lastFrame = performance.now();
  function tick() {
    if (!useSharedFrame) requestAnimationFrame(tick);
    const now = performance.now();
    const elapsed = Math.min(now - lastFrame, 50);
    lastFrame = now;
    if (document.hidden || document.documentElement.classList.contains('is-typing')) return;
    clock += elapsed;
    const t0 = clock * 0.001;
    const t1 = clock * 0.0012;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const dx = p.ox - mx;
      const dy = p.oy - my;
      const distSq = dx * dx + dy * dy;
      if (distSq < RADIUS_SQ && distSq > 1) {
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / RADIUS) * 0.12 / dist;
        p.vx += dx * force;
        p.vy += dy * force;
      }
      const ax = p.ox + Math.sin(t0 + p.ox * 0.02) * 7;
      const ay = p.oy + Math.cos(t1 + p.oy * 0.02) * 7;
      p.vx += (ax - p.x) * SPRING;
      p.vy += (ay - p.y) * SPRING;
      p.vx *= DAMP;
      p.vy *= DAMP;
      p.x += p.vx;
      p.y += p.vy;
    }

    draw(clock);
    if (!live) {
      live = true;
      // First live frame drawn — fade out the static CSS underlay.
      document.documentElement.classList.add('grid-live');
    }
  }

  // Cursor bloom + dot push follow a fine pointer only. On touch there is no
  // cursor to track; a tap would otherwise leave a glow parked where the
  // finger landed. The grid keeps its idle animation either way.
  const finePointer = !(window.matchMedia &&
    window.matchMedia('(hover: none), (pointer: coarse)').matches);
  if (finePointer) document.addEventListener('mousemove', (e) => {
    const nx = e.clientX, ny = e.clientY;
    const dx = nx - lmx;
    const dy = ny - lmy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 16 && lmx > -9000) {
      const steps = Math.min(4, Math.ceil(d / 16));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        pushAt(lmx + dx * t, lmy + dy * t);
      }
    } else {
      pushAt(nx, ny);
    }
    lmx = mx = nx;
    lmy = my = ny;
  }, { passive: true });

  window.addEventListener('resize', resize, { passive: true });
  resize();
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    draw();
    document.documentElement.classList.add('grid-live');
    return;
  }
  if (useSharedFrame) {
    window.__viyogaFrame.add(tick);
  } else {
    tick();
  }
})();
