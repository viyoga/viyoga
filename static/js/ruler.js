(() => {
  'use strict';

  const mq = window.matchMedia ? window.matchMedia.bind(window) : null;
  const isTouchUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const CFG = {
    edgePad: 12,
    railW: 60,
    minorPct: 1,
    labelPct: 5,
    thresholdPct: 12,
    topPad: 20,
    currentGap: 16,
    queueSlot: 18,
    queuePad: 28,
    textPad: 2,
    flipZone: 180,
    detachZone: 220,
    stagger: 0.14,
    arc: 28,
    jumpDur: 1.1,
    velRadius: 180,
    velMax: 0.6,
    zoomInDelay: 150,
    zoomOutDelay: 150,
    zoomLerp: 10,
    dragLerp: 0.18,
    minorAlpha: 0.4,
    majorAlpha: 0.8,
    labelAlpha: 0.5,
    minorLen: 10,
    majorLen: 20,
    ghostAlpha: 1,
    ghostThick: 3,
    queueAlpha: 0.35,
    yieldPad: 24,
    needleFadePct: 1.5,
    mapAlpha: 0.85,
    poolAlpha: 1,
    poolPad: 64,
    idleFadeMs: 2600,
    idleFadeTau: 0.35
  };

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutExpo(t) {
    return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function rulerMap(vh, navH, edgePad) {
    const base = navH + edgePad;
    const span = Math.max(1, vh - navH - 2 * edgePad);
    return {
      base,
      span,
      drift: (f) => base - f * (navH + 2 * edgePad)
    };
  }

  function isDesktopEligible() {
    if (isTouchUA || !mq) return false;
    if (!mq('(min-width: 1024px) and (hover: hover) and (pointer: fine)').matches) return false;
    if (!mq('(prefers-reduced-motion: no-preference)').matches) return false;
    return true;
  }

  function collectSections() {
    const defs = [
      { id: 'hero', label: 'VIYOGA', isHero: true },
      { id: 'notes', label: 'NOVELS', isHero: false },
      { id: 'stack', label: 'STACK', isHero: false },
      { id: 'dictionary', label: 'DICTIONARY', isHero: false },
      { id: 'stats', label: 'STATS', isHero: false }
    ];
    const out = [];
    const scrollY = window.scrollY || window.pageYOffset || 0;

    for (let i = 0; i < defs.length; i++) {
      const el = document.getElementById(defs[i].id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      out.push({
        id: defs[i].id,
        el,
        label: defs[i].label,
        index: out.length,
        anchor: r.top + scrollY,
        bottom: r.bottom + scrollY,
        isHero: defs[i].isHero
      });
    }

    if (out.length) return out;

    // Fallback landmarks for novel index & chapter pages
    const candidates = [
      { sel: '.novel-hero', label: null, isHero: true },
      { sel: '.chapter-list', label: 'CHAPTERS', isHero: false },
      { sel: '.page-header', label: 'CHAPTER', isHero: true },
      { sel: '.chapter-body', label: 'PROSE', isHero: false },
      { sel: '.footnotes', label: 'NOTES', isHero: false }
    ];
    for (let i = 0; i < candidates.length; i++) {
      const el = document.querySelector(candidates[i].sel);
      if (!el) continue;
      let lbl = candidates[i].label;
      if (!lbl && candidates[i].sel === '.novel-hero') {
        const t = el.querySelector('.novel-hero-title');
        const raw = t ? t.textContent.trim().toUpperCase() : 'NOVEL';
        lbl = raw.length > 16 ? raw.slice(0, 15).trim() + '…' : raw;
      }
      const r = el.getBoundingClientRect();
      out.push({
        id: el.id || '',
        el,
        label: lbl || 'TOP',
        index: out.length,
        anchor: r.top + scrollY,
        bottom: r.bottom + scrollY,
        isHero: candidates[i].isHero
      });
    }
    return out;
  }

  function measureLabels(labels) {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:pre;font-family:var(--font-mono);font-weight:700;font-size:100px;line-height:1;';
    document.body.appendChild(box);
    const out = {};
    for (let i = 0; i < labels.length; i++) {
      const label = labels[i];
      if (out[label]) continue;
      box.textContent = '';
      const chars = Array.from(label);
      const adv = [];
      const cum = [];
      let total = 0;
      const spans = [];
      for (let j = 0; j < chars.length; j++) {
        const sp = document.createElement('span');
        sp.textContent = chars[j];
        box.appendChild(sp);
        spans.push(sp);
      }
      for (let j = 0; j < spans.length; j++) {
        const w = spans[j].getBoundingClientRect().width / 100 || 0.6;
        adv.push(w);
        cum.push(total);
        total += w;
      }
      out[label] = { chars, adv, cum, total };
    }
    box.remove();
    return out;
  }

  let cleanup = null;

  function mount() {
    if (!isDesktopEligible()) return null;

    const docEl = document.documentElement;
    const ac = new AbortController();
    const signal = ac.signal;

    let geom = {
      docH: docEl.scrollHeight,
      vh: window.innerHeight,
      vw: window.innerWidth,
      navH: 43
    };

    function measureNav() {
      const nav = document.querySelector('nav.top');
      if (!nav) return 43;
      const cs = getComputedStyle(nav);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      return Math.round(nav.getBoundingClientRect().height) || 43;
    }

    function readGeom() {
      geom.docH = docEl.scrollHeight;
      geom.vh = window.innerHeight;
      geom.vw = window.innerWidth;
      geom.navH = measureNav();
    }

    readGeom();
    if (geom.docH <= geom.vh + 4) return null;

    docEl.dataset.ruler = 'on';
    docEl.dataset.rulerSide = 'right';
    docEl.style.setProperty('--ruler-rail', CFG.railW + 'px');

    // ── Build DOM ──
    const rail = document.createElement('div');
    rail.className = 'viyoga-ruler';
    rail.setAttribute('role', 'scrollbar');
    rail.setAttribute('aria-orientation', 'vertical');
    rail.setAttribute('aria-valuemin', '0');
    rail.setAttribute('aria-valuemax', '100');
    rail.setAttribute('aria-valuenow', '0');
    rail.setAttribute('aria-label', 'Page position');

    const frost = document.createElement('div');
    frost.className = 'viyoga-ruler-frost';
    frost.setAttribute('aria-hidden', 'true');
    rail.appendChild(frost);

    const track = document.createElement('div');
    track.className = 'viyoga-ruler-track';
    track.setAttribute('aria-hidden', 'true');
    rail.appendChild(track);

    const bracket = document.createElement('div');
    bracket.className = 'viyoga-ruler-bracket';
    bracket.setAttribute('aria-hidden', 'true');
    const bracketFill = document.createElement('div');
    bracketFill.className = 'viyoga-ruler-bracket-fill';
    const bracketTop = document.createElement('span');
    bracketTop.className = 'viyoga-ruler-bracket-line viyoga-ruler-bracket-line--top';
    const bracketBot = document.createElement('span');
    bracketBot.className = 'viyoga-ruler-bracket-line viyoga-ruler-bracket-line--bot';
    bracket.appendChild(bracketFill);
    bracket.appendChild(bracketTop);
    bracket.appendChild(bracketBot);
    rail.appendChild(bracket);

    const needle = document.createElement('div');
    needle.className = 'viyoga-ruler-needle';
    needle.setAttribute('aria-hidden', 'true');
    const needleLine = document.createElement('span');
    needleLine.className = 'viyoga-ruler-needle-line';
    const readout = document.createElement('span');
    readout.className = 'viyoga-ruler-readout';
    const digitsWrap = document.createElement('span');
    digitsWrap.className = 'ruler-digits';
    const digitCols = [];
    for (let d = 0; d < 3; d++) {
      const col = document.createElement('span');
      col.className = 'ruler-digit-col';
      for (let n = 0; n < 10; n++) {
        const s = document.createElement('span');
        s.textContent = String(n);
        col.appendChild(s);
      }
      digitsWrap.appendChild(col);
      digitCols.push(col);
    }
    const pctSym = document.createElement('span');
    pctSym.className = 'viyoga-ruler-pct-sym';
    pctSym.textContent = '%';
    readout.appendChild(digitsWrap);
    readout.appendChild(pctSym);
    needle.appendChild(needleLine);
    needle.appendChild(readout);
    rail.appendChild(needle);

    const ghost = document.createElement('div');
    ghost.className = 'viyoga-ruler-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    const ghostBar = document.createElement('div');
    ghostBar.className = 'viyoga-ruler-ghost-bar';
    ghost.appendChild(ghostBar);

    const pools = document.createElement('div');
    pools.className = 'viyoga-ruler-pools';
    pools.setAttribute('aria-hidden', 'true');
    const poolTop = document.createElement('div');
    poolTop.className = 'viyoga-ruler-pool viyoga-ruler-pool--top';
    const poolBot = document.createElement('div');
    poolBot.className = 'viyoga-ruler-pool viyoga-ruler-pool--bot';
    pools.appendChild(poolTop);
    pools.appendChild(poolBot);

    const sectionsLayer = document.createElement('div');
    sectionsLayer.className = 'viyoga-ruler-sections';

    document.body.appendChild(pools);
    document.body.appendChild(rail);
    document.body.appendChild(ghost);
    document.body.appendChild(sectionsLayer);

    // ── Ticks & Sections state ──
    let ticks = [];
    let sections = [];
    let metrics = null;
    let sectionNodes = [];
    let hoverArr = [];
    let pulseArr = [];
    let hoveredIdx = -1;
    let firstPaint = true;

    function buildTicks() {
      firstPaint = true;
      track.textContent = '';
      track.style.height = geom.docH + 'px';
      ticks = [];
      for (let pct = 0; pct <= 100 + 1e-6; pct += CFG.minorPct) {
        const rounded = Math.round(pct * 100) / 100;
        const major = Math.abs(rounded % CFG.labelPct) < 1e-6;
        const alpha = major ? CFG.majorAlpha : CFG.minorAlpha;
        const docY = (rounded / 100) * geom.docH;

        const row = document.createElement('div');
        row.className = 'viyoga-ruler-tick-row';
        row.style.top = docY + 'px';

        const tickEl = document.createElement('span');
        tickEl.className = 'viyoga-ruler-tick';
        tickEl.style.width = (major ? CFG.majorLen : CFG.minorLen) + 'px';
        tickEl.style.opacity = String(alpha);
        row.appendChild(tickEl);

        let pctEl = null;
        if (major) {
          pctEl = document.createElement('span');
          pctEl.className = 'viyoga-ruler-pct';
          pctEl.style.opacity = String(CFG.labelAlpha);
          pctEl.textContent = String(rounded);
          row.appendChild(pctEl);
        }

        track.appendChild(row);
        ticks.push({ pct: rounded, docY, major, alpha, row, tickEl, pctEl });
      }
    }

    function buildSections() {
      firstPaint = true;
      sectionsLayer.textContent = '';
      sections = collectSections();
      metrics = sections.length ? measureLabels(sections.map((s) => s.label)) : null;
      sectionNodes = [];
      hoverArr = new Array(sections.length).fill(0);
      pulseArr = new Array(sections.length).fill(0);
      hoveredIdx = -1;

      const headingPx = geom.vw >= 1280 ? 24 : 20;
      let maxW = 220;
      if (metrics) {
        for (let i = 0; i < sections.length; i++) {
          const m = metrics[sections[i].label];
          if (m) maxW = Math.max(maxW, m.total * headingPx);
        }
      }
      const poolW = maxW + CFG.railW + CFG.textPad + CFG.poolPad;
      const poolTopH = geom.navH + CFG.topPad + Math.max(0, sections.length - 1) * CFG.queueSlot + CFG.currentGap + headingPx + CFG.poolPad;
      const poolBotH = CFG.queuePad + sections.length * CFG.queueSlot + CFG.poolPad;
      poolTop.style.width = poolW + 'px';
      poolTop.style.height = poolTopH + 'px';
      poolBot.style.width = poolW + 'px';
      poolBot.style.height = poolBotH + 'px';

      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const hit = document.createElement('a');
        hit.className = 'viyoga-ruler-hit';
        hit.href = sec.id ? '#' + sec.id : '#';
        hit.setAttribute('aria-label', 'Jump to ' + sec.label);

        hit.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          pulseArr[i] = performance.now() + 350;
          const r = sec.el ? sec.el.getBoundingClientRect() : null;
          const curY = window.scrollY || window.pageYOffset || 0;
          const target = sec.isHero ? 0 : (r ? r.top + curY - geom.navH : sec.anchor - geom.navH);
          const clamped = Math.max(0, Math.min(Math.max(0, geom.docH - geom.vh), target));
          if (window.__lenis) {
            window.__lenis.scrollTo(clamped, {
              duration: CFG.jumpDur,
              easing: easeOutExpo
            });
          } else {
            window.scrollTo({ top: clamped, behavior: 'smooth' });
          }
        }, { signal });

        hit.addEventListener('pointerenter', () => { hoveredIdx = i; }, { signal });
        hit.addEventListener('pointerleave', () => { if (hoveredIdx === i) hoveredIdx = -1; }, { signal });

        sectionsLayer.appendChild(hit);

        const chars = metrics && metrics[sec.label] ? metrics[sec.label].chars : Array.from(sec.label);
        const letters = [];
        for (let c = 0; c < chars.length; c++) {
          const sp = document.createElement('span');
          sp.className = 'viyoga-ruler-letter';
          sp.setAttribute('aria-hidden', 'true');
          sp.style.fontSize = headingPx + 'px';
          sp.textContent = chars[c];
          sectionsLayer.appendChild(sp);
          letters.push(sp);
        }
        sectionNodes.push({ hit, letters });
      }
    }

    buildTicks();
    buildSections();

    // ── Interaction state ──
    const state = {
      vel: 0,
      lastY: window.scrollY || window.pageYOffset || 0,
      lastTime: performance.now(),
      prevDigits: [-1, -1, -1],
      prevPct: -1,
      readoutAbove: false,
      zoomIntent: false,
      zoomTimer: 0,
      zoomP: 0,
      zoomWrote: false,
      dragging: false,
      dragStartY: 0,
      dragMoved: 0,
      ghostActive: false,
      ghostY: 0,
      ghostFlash: 0,
      lastActive: performance.now(),
      textAlpha: 1
    };

    function setZoomIntent(on) {
      window.clearTimeout(state.zoomTimer);
      state.zoomTimer = window.setTimeout(() => {
        state.zoomIntent = on;
      }, on ? CFG.zoomInDelay : CFG.zoomOutDelay);
    }

    function scrollToClientY(clientY, immediateLerp) {
      const m = rulerMap(geom.vh, geom.navH, CFG.edgePad);
      const frac = clamp01((clientY - m.base) / m.span);
      const maxScroll = Math.max(1, geom.docH - geom.vh);
      const target = frac * maxScroll;
      if (window.__lenis) {
        if (immediateLerp) {
          window.__lenis.scrollTo(target, { lerp: CFG.dragLerp });
        } else {
          const dist = Math.abs(target - (window.scrollY || 0));
          const dur = CFG.jumpDur * (0.4 + 0.6 * Math.min(1, dist / (2.5 * geom.vh)));
          window.__lenis.scrollTo(target, { duration: dur, easing: easeOutExpo });
        }
      } else {
        window.scrollTo({ top: target, behavior: immediateLerp ? 'instant' : 'smooth' });
      }
    }

    rail.addEventListener('pointerenter', () => setZoomIntent(true), { signal });
    rail.addEventListener('pointerleave', () => {
      state.ghostActive = false;
      if (!state.dragging) setZoomIntent(false);
    }, { signal });

    rail.addEventListener('pointermove', (e) => {
      const m = rulerMap(geom.vh, geom.navH, CFG.edgePad);
      const y = Math.max(m.base, Math.min(m.base + m.span, e.clientY));
      state.ghostActive = true;
      state.ghostY = y;
      if (state.dragging) {
        state.dragMoved = Math.max(state.dragMoved, Math.abs(e.clientY - state.dragStartY));
        scrollToClientY(y, true);
      }
    }, { signal });

    rail.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.dragStartY = e.clientY;
      state.dragMoved = 0;
      state.dragging = true;
      rail.setPointerCapture(e.pointerId);
    }, { signal });

    function endDrag(e) {
      if (!state.dragging) return;
      state.dragging = false;
      const r = rail.getBoundingClientRect();
      if (!(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) {
        state.ghostActive = false;
        setZoomIntent(false);
      }
    }
    rail.addEventListener('pointerup', endDrag, { signal });
    rail.addEventListener('pointercancel', endDrag, { signal });

    rail.addEventListener('click', (e) => {
      if (state.dragMoved > 4) return;
      scrollToClientY(e.clientY, false);
      state.ghostFlash = performance.now() + 450;
    }, { signal });

    // ── Resize & Font Observers ──
    let resizeTimer = 0;
    function refreshLayout() {
      const oldDocH = geom.docH;
      const oldVw = geom.vw;
      readGeom();
      if (geom.docH <= geom.vh + 4) {
        rail.style.display = 'none';
        ghost.style.display = 'none';
        pools.style.display = 'none';
        sectionsLayer.style.display = 'none';
        delete docEl.dataset.ruler;
        return;
      }
      rail.style.display = '';
      ghost.style.display = '';
      pools.style.display = '';
      sectionsLayer.style.display = '';
      docEl.dataset.ruler = 'on';

      if (Math.abs(geom.docH - oldDocH) > 2) buildTicks();
      if (Math.abs(geom.docH - oldDocH) > 2 || Math.abs(geom.vw - oldVw) > 2) {
        buildSections();
      } else {
        const scrollY = window.scrollY || window.pageYOffset || 0;
        for (let i = 0; i < sections.length; i++) {
          const r = sections[i].el.getBoundingClientRect();
          sections[i].anchor = r.top + scrollY;
          sections[i].bottom = r.bottom + scrollY;
        }
      }
    }

    const ro = window.ResizeObserver ? new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(refreshLayout, 80);
    }) : null;
    if (ro) ro.observe(document.body);

    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(refreshLayout, 80);
    }, { passive: true, signal });

    document.addEventListener('fontchange', () => {
      setTimeout(buildSections, 30);
    }, { signal });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!signal.aborted) buildSections();
      }).catch(() => {});
    }

    // ── Per-frame update ──
    const spans = [];
    const useSharedFrame = !!window.__viyogaFrame;
    let rafId = 0;
    let prevRenderedS = -1;
    let prevRenderedL = -1;

    function tick(now) {
      if (!useSharedFrame) rafId = requestAnimationFrame(tick);
      if (document.hidden || geom.docH <= geom.vh + 4) return;

      const dt = Math.min(0.1, Math.max(0.001, (now - state.lastTime) / 1000)) || 0.016;
      state.lastTime = now;

      const s = window.__lenis ? window.__lenis.animatedScroll : (window.scrollY || window.pageYOffset || 0);
      const docH = geom.docH;
      const vh = geom.vh;
      const vw = geom.vw;
      const maxScroll = Math.max(1, docH - vh);
      const f = clamp01(s / maxScroll);

      const instVel = (s - state.lastY) / dt;
      state.lastY = s;
      if (Math.abs(instVel) > 1 || state.dragging || state.zoomIntent || state.ghostActive || hoveredIdx >= 0) {
        state.lastActive = now;
      }
      const idleTarget = (!state.dragging && !state.zoomIntent && hoveredIdx < 0 && (now - state.lastActive) > CFG.idleFadeMs) ? 0 : 1;
      state.textAlpha += (idleTarget - state.textAlpha) * (1 - Math.exp(-dt / CFG.idleFadeTau));
      if (Math.abs(state.textAlpha - idleTarget) < 0.002) state.textAlpha = idleTarget;
      state.vel += (instVel - state.vel) * (1 - Math.exp(-6 * dt));
      if (Math.abs(state.vel) < 0.25) state.vel = 0;

      const zoomTarget = (state.zoomIntent || state.dragging) ? 1 : 0;
      state.zoomP += (zoomTarget - state.zoomP) * (1 - Math.exp(-CFG.zoomLerp * dt));
      if (zoomTarget === 0 && state.zoomP < 5e-4) state.zoomP = 0;
      if (zoomTarget === 1 && state.zoomP > 0.9995) state.zoomP = 1;
      const L = state.zoomP;

      let activeHoverOrPulse = hoveredIdx >= 0 || state.ghostActive || state.ghostFlash > now;
      if (!activeHoverOrPulse) {
        for (let i = 0; i < hoverArr.length; i++) {
          if (hoverArr[i] > 0.002 || pulseArr[i] > now) {
            activeHoverOrPulse = true;
            break;
          }
        }
      }

      if (!firstPaint &&
          Math.abs(s - prevRenderedS) < 0.05 &&
          state.vel === 0 &&
          Math.abs(L - prevRenderedL) < 1e-4 &&
          !state.zoomWrote &&
          !activeHoverOrPulse &&
          Math.abs(state.textAlpha - idleTarget) <= 0.002) {
        return;
      }
      const isStatic = Math.abs(s - prevRenderedS) < 0.05 && state.vel === 0 && Math.abs(L - prevRenderedL) < 1e-4 && !state.zoomWrote && !activeHoverOrPulse;
      firstPaint = false;
      prevRenderedS = s;
      prevRenderedL = L;

      const m = rulerMap(vh, geom.navH, CFG.edgePad);
      const drift = m.drift(f);

      if (!isStatic) {
        const _tr = `translate3d(0, ${(-s + drift).toFixed(2)}px, 0)`;
        if (track.__tr !== _tr) { track.style.transform = _tr; track.__tr = _tr; }
      }

      const needleY = m.base + f * m.span;
      if (!isStatic) {
        const _ntr = `translate3d(0, ${needleY.toFixed(2)}px, 0)`;
        if (needle.__tr !== _ntr) { needle.style.transform = _ntr; needle.__tr = _ntr; }
        const _nop = String(clamp01(f / Math.max(0.001, CFG.needleFadePct / 100)));
        if (needle.__op !== _nop) { needle.style.opacity = _nop; needle.__op = _nop; }
      }

      const above = needleY > vh - 26;
      if (above !== state.readoutAbove) {
        state.readoutAbove = above;
        readout.style.top = above ? '-14px' : '4px';
      }
      { const _rop = state.textAlpha.toFixed(2); if (readout.__op !== _rop) { readout.style.opacity = _rop; readout.__op = _rop; } }

      const pctInt = Math.round(100 * f);
      if (pctInt !== state.prevPct) {
        state.prevPct = pctInt;
        rail.setAttribute('aria-valuenow', String(pctInt));
        const str = String(pctInt).padStart(3, '0');
        for (let d = 0; d < 3; d++) {
          const digit = str.charCodeAt(d) - 48;
          if (digit !== state.prevDigits[d]) {
            state.prevDigits[d] = digit;
            digitCols[d].style.transform = `translateY(${-digit}em)`;
          }
        }
      }

      if (!isStatic) {
        const _btr = `translate3d(0, ${(m.base + (s / docH) * m.span).toFixed(2)}px, 0)`;
        if (bracket.__tr !== _btr) { bracket.style.transform = _btr; bracket.__tr = _btr; }
        const _bh = ((vh / docH) * m.span).toFixed(2) + 'px';
        if (bracket.__h !== _bh) { bracket.style.height = _bh; bracket.__h = _bh; }
        const _bop = L.toFixed(3);
        if (bracket.__op !== _bop) { bracket.style.opacity = _bop; bracket.__op = _bop; }
      }

      if (state.ghostActive || state.ghostFlash > now) {
        const flashBoost = state.ghostFlash > now ? (state.ghostFlash - now) / 450 : 0;
        const _gtr = `translate3d(0, ${state.ghostY.toFixed(2)}px, 0)`;
        if (ghost.__tr !== _gtr) { ghost.style.transform = _gtr; ghost.__tr = _gtr; }
        ghost.style.opacity = String(Math.max(CFG.ghostAlpha * (0.2 + 0.8 * L), flashBoost)); ghost.__op = '1';
      } else if (ghost.__op !== '0') {
        ghost.style.opacity = '0'; ghost.__op = '0';
      }

      // ── Update Section Letters (queue -> vertical ride -> top stack / zoomed map) ──
      spans.length = 0;
      if (sections.length && metrics) {
        const headingPx = vw >= 1280 ? 24 : 20;
        const ridingPx = vw >= 1280 ? 15 : 13;
        const queuePx = vw >= 1280 ? 13 : 11;
        const rideRatio = ridingPx / headingPx;
        const queueRatio = queuePx / headingPx;
        const thresholdY = (CFG.thresholdPct / 100) * vh;
        const topBase = geom.navH + CFG.topPad;
        const botBase = vh - CFG.queuePad;
        const railCenterX = vw - CFG.railW / 2;
        const H = easeInOutCubic(L);

        const secStates = [];
        for (let i = 0; i < sections.length; i++) {
          const sec = sections[i];
          const met = metrics[sec.label];
          const rideLen = (met ? met.total : 0) * headingPx * rideRatio;
          const v = sec.anchor - s + drift;
          let flipP = 0;
          let detachP = 0;

          if (i === 0 || sec.isHero) {
            flipP = 1;
            detachP = 1;
          } else {
            flipP = clamp01((thresholdY + CFG.flipZone - v) / CFG.flipZone);
            if (sec.anchor - maxScroll > thresholdY) {
              const tailStart = Math.min(sec.bottom - vh, maxScroll - 24);
              const tailDist = Math.max(24, maxScroll - tailStart);
              flipP = Math.max(flipP, clamp01((s - tailStart) / tailDist));
            }
          }
          secStates.push({ v, rideLen, flipP, detachP, yq: botBase });
        }

        let qIdx = 0;
        for (let i = sections.length - 1; i >= 0; i--) {
          if (i === 0 || sections[i].isHero) continue;
          const st = secStates[i];
          st.yq = botBase - CFG.queueSlot * qIdx;
          st.detachP = clamp01((st.yq + CFG.detachZone - (st.v + st.rideLen)) / CFG.detachZone);
          qIdx += 1 - st.detachP;
        }

        let topCount = 0;
        let partialFlip = 0;
        let maxFlip = 0;
        let maxQueue = 0;
        for (let i = 0; i < secStates.length; i++) {
          if (secStates[i].flipP >= 1) topCount++;
          else if (secStates[i].flipP > 0) partialFlip += secStates[i].flipP;
          if (secStates[i].flipP > maxFlip) maxFlip = secStates[i].flipP;
          if (i > 0 && !sections[i].isHero) {
            const qv = 1 - secStates[i].detachP;
            if (qv > maxQueue) maxQueue = qv;
          }
        }
        // Thin pages: the last section can never reach flipP=1, so its label
        // hangs mid-flight (letters scattered). Snap near-complete flips and
        // force the final section home once the page bottom is reached.
        if (sections.length > 1) {
          const thin = docH <= vh * 1.6;
          for (let i = 0; i < secStates.length; i++) {
            if (thin && secStates[i].flipP > 0.35) secStates[i].flipP = 1;
          }
          const last = secStates[secStates.length - 1];
          if (s >= maxScroll - 2) last.flipP = 1;
          else if (last.flipP > 0.85) last.flipP = 1;
          // recompute counts with snapping applied
          topCount = 0; partialFlip = 0; maxFlip = 0;
          for (let i = 0; i < secStates.length; i++) {
            if (secStates[i].flipP >= 1) topCount++;
            else if (secStates[i].flipP > 0) partialFlip += secStates[i].flipP;
            if (secStates[i].flipP > maxFlip) maxFlip = secStates[i].flipP;
          }
        }
        { const _pt = (CFG.poolAlpha * maxFlip * state.textAlpha).toFixed(3); if (poolTop.__op !== _pt) { poolTop.style.opacity = _pt; poolTop.__op = _pt; } }
        { const _pb = (CFG.poolAlpha * maxQueue * state.textAlpha).toFixed(3); if (poolBot.__op !== _pb) { poolBot.style.opacity = _pb; poolBot.__op = _pb; } }

        const posH = (met, charIdx, y, scale, alpha) => {
          const cx = (met.cum[charIdx] + met.adv[charIdx] / 2) * headingPx * scale;
          const fromRight = CFG.railW + CFG.textPad + (met.total * headingPx * scale - cx);
          return { x: vw - fromRight, y, rot: 0, scale, alpha };
        };
        const posV = (met, charIdx, yTop) => ({
          x: railCenterX,
          y: yTop + (met.total - met.cum[charIdx] - met.adv[charIdx] / 2) * headingPx * rideRatio,
          rot: -90,
          scale: rideRatio,
          alpha: CFG.queueAlpha
        });

        for (let i = 0; i < sections.length; i++) {
          const sec = sections[i];
          const met = metrics[sec.label];
          const node = sectionNodes[i];
          if (!met || !node) continue;

          const st = secStates[i];
          const N = met.adv.length;
          let t = 1;
          let reverseOrder = false;
          let fromFn, toFn;

          if (st.flipP > 0) {
            t = st.flipP;
            reverseOrder = true;
            fromFn = (idx) => posV(met, idx, st.v);
            if (st.flipP >= 1) {
              const shrink = i === topCount - 1 ? partialFlip : 1;
              const ty = topBase + i * CFG.queueSlot + CFG.currentGap * (1 - shrink);
              const ts = 1 - (1 - queueRatio) * shrink;
              const ta = 1 - (1 - CFG.queueAlpha) * shrink;
              toFn = (idx) => posH(met, idx, ty, ts, ta);
            } else {
              const ty = topBase + i * CFG.queueSlot + CFG.currentGap;
              toFn = (idx) => posH(met, idx, ty, 1, 1);
            }
          } else if (st.detachP < 1) {
            t = st.detachP;
            reverseOrder = true;
            const targetY = st.yq - st.rideLen;
            fromFn = (idx) => posH(met, idx, st.yq, queueRatio, CFG.queueAlpha);
            toFn = (idx) => posV(met, idx, targetY);
          } else {
            t = 1;
            fromFn = toFn = (idx) => posV(met, idx, st.v);
          }

          const spanDur = 1 + (N - 1) * CFG.stagger;
          const mapY = m.base + ((sec.isHero ? 0 : sec.anchor) / docH) * m.span;
          const hoverBoost = hoverArr[i] += ((hoveredIdx === i ? 1 : 0) - hoverArr[i]) * (1 - Math.exp(-dt / 0.08));
          const clickPulse = clamp01((pulseArr[i] - now) / 350);

          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxAlpha = 0;

          for (let c = 0; c < N; c++) {
            const el = node.letters[c];
            if (!el) continue;
            const order = reverseOrder ? N - 1 - c : c;
            const ct = clamp01(t * spanDur - order * CFG.stagger);
            const e = easeInOutCubic(ct);
            const a = fromFn(c);
            const b = toFn(c);
            const midX = (a.x + b.x) / 2 - CFG.arc;
            const midY = (a.y + b.y) / 2;
            const inv = 1 - e;

            let x = inv * inv * a.x + 2 * inv * e * midX + e * e * b.x;
            let y = inv * inv * a.y + 2 * inv * e * midY + e * e * b.y;
            let rot = a.rot + (b.rot - a.rot) * e;
            let scale = a.scale + (b.scale - a.scale) * e;
            let alpha = a.alpha + (b.alpha - a.alpha) * e;

            if (H > 0) {
              const mp = posH(met, c, mapY, queueRatio, CFG.mapAlpha);
              x += (mp.x - x) * H;
              y += (mp.y - y) * H;
              rot *= 1 - H;
              scale += (mp.scale - scale) * H;
              alpha += (mp.alpha - alpha) * H;
            }

            { const _ltr = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
              if (el.__tr !== _ltr) { el.style.transform = _ltr; el.__tr = _ltr; } }
            { const _lop = state.textAlpha.toFixed(2); if (el.__op !== _lop) { el.style.opacity = _lop; el.__op = _lop; } }

            const finalAlpha = clamp01(alpha + (1 - alpha) * hoverBoost);
            const baseCol = finalAlpha >= 0.995
              ? 'var(--fg)'
              : `color-mix(in srgb, var(--fg) ${(finalAlpha * 100).toFixed(1)}%, var(--bg))`;
            { const _col = clickPulse > 0.01
                ? `color-mix(in srgb, var(--accent-bright, var(--accent)) ${(70 * clickPulse).toFixed(0)}%, ${baseCol})`
                : baseCol;
              if (el.__col !== _col) { el.style.color = _col; el.__col = _col; } }

            if (alpha > maxAlpha) maxAlpha = alpha;

            const hw = (met.adv[c] * headingPx * scale) / 2 + 2;
            const hh = (headingPx * scale) / 2 + 2;
            const isVert = Math.abs(rot) > 45;
            const rx = isVert ? hh : hw;
            const ry = isVert ? hw : hh;
            if (x - rx < minX) minX = x - rx;
            if (x + rx > maxX) maxX = x + rx;
            if (y - ry < minY) minY = y - ry;
            if (y + ry > maxY) maxY = y + ry;
          }

          const occ = (i === 0 || sec.isHero) ? 0 : st.detachP * (1 - st.flipP);
          if (occ > 0.02) {
            spans.push({ top: st.v, bottom: st.v + st.rideLen, k: occ });
          }

          if (node.hit && Number.isFinite(minX)) {
            { const _hk = [(minX - 2).toFixed(1), (minY - 2).toFixed(1), (maxX - minX + 4).toFixed(1), (maxY - minY + 4).toFixed(1), maxAlpha > 0.05 ? 'a' : 'n'].join('|');
              if (node.__hk !== _hk) {
                node.__hk = _hk;
                node.hit.style.left = (minX - 2).toFixed(1) + 'px';
                node.hit.style.top = (minY - 2).toFixed(1) + 'px';
                node.hit.style.width = (maxX - minX + 4).toFixed(1) + 'px';
                node.hit.style.height = (maxY - minY + 4).toFixed(1) + 'px';
                node.hit.style.pointerEvents = maxAlpha > 0.05 ? 'auto' : 'none';
              } }
          }
        }
      }

      // ── Update ticks (scroll drift, zoom compression, proximity yield, velocity stretch) ──
      const needleDocY = f * docH;
      const velNorm = clamp01(Math.abs(state.vel) / 3000);
      const needZoomTransform = L > 0 || state.zoomWrote;

      for (let i = 0; i < ticks.length; i++) {
        const tk = ticks[i];
        const yScroll = tk.docY - s + drift;
        const yZoom = m.base + (tk.pct / 100) * m.span;

        if (needZoomTransform && !isStatic) {
          const _rt = L > 0 ? `translate3d(0, ${(L * (yZoom - yScroll)).toFixed(2)}px, 0)` : '';
          if (tk.__rt !== _rt) { tk.row.style.transform = _rt; tk.__rt = _rt; }
        }

        if (tk.pctEl) {
          const yVis = yScroll + L * (yZoom - yScroll);
          let yieldFactor = 1;
          if (CFG.yieldPad > 0 && L < 1) {
            for (let j = 0; j < spans.length; j++) {
              const sp = spans[j];
              const d = yVis < sp.top ? sp.top - yVis : yVis > sp.bottom ? yVis - sp.bottom : 0;
              if (d < CFG.yieldPad) {
                const candidate = 1 - sp.k * (1 - d / CFG.yieldPad);
                if (candidate < yieldFactor) yieldFactor = candidate;
              }
            }
          }
          { const _po = (CFG.labelAlpha * (1 - (1 - yieldFactor) * (1 - L)) * state.textAlpha).toFixed(3);
            if (tk.__po !== _po) { tk.pctEl.style.opacity = _po; tk.__po = _po; } }
        }

        if (isStatic) continue;
        const dist = Math.abs(tk.docY - needleDocY);
        if (dist < CFG.velRadius && CFG.velRadius > 0) {
          const k = 1 - dist / CFG.velRadius;
          const r = velNorm * k * k;
          { const _tf = `scaleX(${(1 + CFG.velMax * r).toFixed(3)})`;
            if (tk.__tf !== _tf) { tk.tickEl.style.transform = _tf; tk.__tf = _tf; } }
          { const _to = Math.min(1, tk.alpha + 0.6 * r).toFixed(3);
            if (tk.__to !== _to) { tk.tickEl.style.opacity = _to; tk.__to = _to; } }
        } else {
          if (tk.__tf !== 'scaleX(1)') { tk.tickEl.style.transform = 'scaleX(1)'; tk.__tf = 'scaleX(1)'; }
          { const _to = String(tk.alpha);
            if (tk.__to !== _to) { tk.tickEl.style.opacity = _to; tk.__to = _to; } }
        }
      }
      { const _lpe = state.textAlpha > 0.05 ? '' : 'none';
        if (sectionsLayer.__pe !== _lpe) { sectionsLayer.style.pointerEvents = _lpe; sectionsLayer.__pe = _lpe; } }
      state.zoomWrote = L > 0;
    }

    if (useSharedFrame) {
      window.__viyogaFrame.add(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return function destroy() {
      if (useSharedFrame) {
        window.__viyogaFrame.remove(tick);
      } else if (rafId) {
        cancelAnimationFrame(rafId);
      }
      clearTimeout(resizeTimer);
      window.clearTimeout(state.zoomTimer);
      if (ro) ro.disconnect();
      ac.abort();
      rail.remove();
      ghost.remove();
      pools.remove();
      sectionsLayer.remove();
      delete docEl.dataset.ruler;
      delete docEl.dataset.rulerSide;
      docEl.style.removeProperty('--ruler-rail');
    };
  }

  function start() {
    stop();
    cleanup = mount();
  }

  function stop() {
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
  }

  if (mq) {
    const mSize = mq('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
    const mMotion = mq('(prefers-reduced-motion: no-preference)');
    const onChange = () => start();
    if (mSize.addEventListener) {
      mSize.addEventListener('change', onChange);
      mMotion.addEventListener('change', onChange);
    }
  }

  if (window.ViyogaPage) {
    window.ViyogaPage.register('ruler', { init: start, destroy: stop });
  } else {
    start();
  }
})();
