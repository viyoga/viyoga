/* Typing test — clean-room engine (inspired by Monkeytype's behaviour,
   no code copied). Uses your glass theme tokens only.
   Features: time/words modes, punctuation, size, caret styles
   (line/block/underline/bar), smooth caret + line scrolling,
   live timer/WPM/accuracy, per-second samples, results graph. */
(function () {
  "use strict";

  var FALLBACK = ["the","be","to","of","and","a","in","that","have","i","it","for","not","on","with","he","as","you","do","at","this","but","his","by","from","they","we","say","her","she","or","an","will","my","one","all","would","there","their","what","so","up","out","if","about","who","get","which","go","me","when","make","can","like","time","no","just","him","know","take","people","into","year","your","good","some","could","them","see","other","than","then","now","look","only","come","its","over","think","also","back","after","use","two","how","our","work","first","well","way","even","new","want","because","any","these","give","day","most","us","great","between","need","large","often","hand","high","place","small","under","long","right","still","house","world","last","school","never","city","tree"];
  var PUNCT_SET = [".", ",", ";", "?", "!"];
  var CONTRACTIONS = {"dont":"don't","cant":"can't","wont":"won't","its":"it's","im":"i'm","youre":"you're","theyre":"they're","isnt":"isn't","doesnt":"doesn't","didnt":"didn't","wasnt":"wasn't","couldnt":"couldn't","wouldnt":"wouldn't","shouldnt":"shouldn't","ive":"i've","youve":"you've","weve":"we've","theyve":"they've","ill":"i'll","hes":"he's","shes":"she's","thats":"that's","whats":"what's"};

  var CARET_STYLES = ["line", "block", "underline", "bar"];

  var S = {
    mode: "time", dur: 30, count: 50, punct: false, size: "md", caret: "line",
    words: [], wi: 0, ci: 0,
    correct: 0, incorrect: 0, extra: 0, missed: 0, keys: 0,
    running: false, done: false, t0: null, timer: null, liveOn: true, meterStyle: "hair", keyHist: [],
    errors: new Set(), errSec: {}, samples: [], lastSec: 0
  };

  var D = {};
  var idleT = null, caretRaf = null, scrollRaf = null;
  var caretCur = { x: 0, y: 0, h: 0 }, caretTgt = { x: 0, y: 0, h: 0 };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function reduced() { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

  function init() {
    D.area = $("type-words"); D.view = $("type-words-viewport"); D.inner = $("type-words-inner");
    D.caret = $("type-caret"); D.mobile = $("type-mobile-input");
    D.liveTimer = $("live-timer"); D.liveLbl = $("live-timer-lbl"); D.liveBar = $("type-live-bar");
    D.liveWpm = $("live-wpm"); D.liveAcc = $("live-acc");
    D.mTimer = $("meter-timer-fill"); D.mSpeed = $("meter-speed-fill"); D.mAcc = $("meter-acc-fill");
    D.mSpeedBox = document.querySelector('[data-meter="speed"]');
    D.meterBar = $("type-live-bar");
    D.alt = {
      timerBlk: $("meter-timer-blk"), speedBlk: $("meter-speed-blk"), accBlk: $("meter-acc-blk"),
      timerTicks: $("meter-timer-ticks"), spark: $("meter-speed-spark"), strip: $("meter-acc-strip")
    };
    D.results = $("type-results"); D.hints = $("type-hints");
    D.rWpm = $("result-wpm"); D.rAcc = $("result-acc"); D.rRaw = $("result-raw");
    D.rChars = $("result-chars"); D.rMode = $("result-mode"); D.rTime = $("result-time");
    D.sassy = $("result-sassy"); D.graph = $("type-graph");
    D.errBox = $("type-error-review"); D.errWords = $("type-error-words");
    D.pop = $("type-settings-popup"); D.scrim = $("type-settings-scrim");
    D.gear = $("type-settings-btn");
    if (!D.area || !D.inner) return;

    var sz = load("typer_font_size"); if (["sm","md","lg"].indexOf(sz) >= 0) S.size = sz;
    if (load("typer_live") === "off") S.liveOn = false;
    var ms = load("typer_meterstyle"); if (["hair","mono","plumb"].indexOf(ms) >= 0) S.meterStyle = ms;
    var ca = load("typer_caret"); if (CARET_STYLES.indexOf(ca) >= 0) S.caret = ca;
    applySize(S.size, false); applyCaret(S.caret, false);
    setupToolbar();

    document.addEventListener("keydown", onKey);
    D.area.addEventListener("click", function () { D.area.focus(); if (D.mobile) D.mobile.focus(); });
    D.area.addEventListener("focus", function () { D.area.classList.add("is-focused"); });
    D.area.addEventListener("blur", function () { D.area.classList.remove("is-focused"); });
    var rb = $("btn-restart");
    if (rb) rb.addEventListener("click", restart);
    if (D.mobile) D.mobile.addEventListener("input", function () {
      var v = D.mobile.value; D.mobile.value = "";
      v.split("").forEach(function (ch) { if (ch === " ") space(); else typeChar(ch); });
    });
    window.addEventListener("resize", function () { placeCaret(true); scrollToLine(true); });
    reset();
  }

  /* ── Command palette (Monkeytype model: categories -> values,
     search filter, arrow keys, Enter to run, Esc back) ── */
  var PAL = {
    stack: [], active: 0, query: "", mouseMode: false
  };
  var CATS = [
    { id: "mode",     title: "Mode",            icon: "▦", values: [["time","time"],["words","words"]], get: function () { return S.mode; }, set: function (v) { S.mode = v; reset(); } },
    { id: "time",     title: "Time",            icon: "◷", when: function () { return S.mode === "time"; }, values: [["15","15 seconds"],["30","30 seconds"],["60","60 seconds"],["120","120 seconds"]], get: function () { return String(S.dur); }, set: function (v) { S.dur = parseInt(v, 10); reset(); } },
    { id: "count",    title: "Word count",      icon: "#", when: function () { return S.mode === "words"; }, values: [["10","10 words"],["25","25 words"],["50","50 words"],["100","100 words"]], get: function () { return String(S.count); }, set: function (v) { S.count = parseInt(v, 10); reset(); } },
    { id: "punct",    title: "Punctuation",     icon: "@", values: [["off","off"],["on","on"]], get: function () { return S.punct ? "on" : "off"; }, set: function (v) { S.punct = v === "on"; reset(); } },
    { id: "caret",    title: "Caret style",     icon: "I", values: [["line","line"],["block","block"],["underline","underline"]], get: function () { return S.caret; }, set: function (v) { applyCaret(v, true); refreshPalette(); } },
    { id: "size",     title: "Text size",       icon: "A", values: [["sm","small"],["md","medium"],["lg","large"]], get: function () { return S.size; }, set: function (v) { applySize(v, true); refreshPalette(); } },
    { id: "live",     title: "Live speed",      icon: "»", values: [["on","on"],["off","off"]], get: function () { return S.liveOn ? "on" : "off"; }, set: function (v) { S.liveOn = v === "on"; store("typer_live", v); updLiveVis(); refreshPalette(); } },
    { id: "meters",   title: "Progress style",  icon: "▬", values: [["hair","lines"],["mono","blocks"],["plumb","ticks"]], get: function () { return S.meterStyle; }, set: function (v) { S.meterStyle = v; store("typer_meterstyle", v); applyMeterStyle(); updMeters(0); refreshPalette(); } },
    { id: "restart",  title: "",                icon: "↻", values: [["go","restart test"]], get: function () { return ""; }, set: function () { setPop(false); restart(); } },
    { id: "home",     title: "",                icon: "⌂", values: [["go","home"]], get: function () { return ""; }, set: function () { location.href = "/"; } }
  ];

  function palRows() {
    var top = PAL.stack[PAL.stack.length - 1];
    if (top) {
      var cat = CATS.filter(function (c) { return c.id === top; })[0];
      return cat ? cat.values.map(function (v) {
        return { cat: cat, val: v[0], label: v[1], active: cat.get() === v[0] };
      }) : [];
    }
    var q = PAL.query.toLowerCase().trim();
    var rows = [];
    CATS.forEach(function (cat) {
      if (cat.when && !cat.when()) return;
      if (!q) {
        rows.push({ cat: cat, val: null, label: cat.title || cat.values[0][1], isCat: true });
      } else if ((cat.title + " " + cat.values.map(function (v) { return v[1]; }).join(" ")).toLowerCase().indexOf(q) >= 0) {
        cat.values.forEach(function (v) {
          if ((cat.title + " " + v[1]).toLowerCase().indexOf(q) >= 0)
            rows.push({ cat: cat, val: v[0], label: v[1], active: cat.get() === v[0], inSearch: true });
        });
      }
    });
    return rows;
  }

  function refreshPalette(keepFocus) {
    var listEl = $("tsp-list"); if (!listEl) return;
    var rows = palRows();
    if (PAL.active >= rows.length) PAL.active = Math.max(0, rows.length - 1);
    var firstActive = rows.findIndex(function (r) { return r.active; });
    if (!PAL.query && !PAL.stack.length && firstActive >= 0 && PAL.active === 0) PAL.active = firstActive;
    listEl.innerHTML = rows.map(function (r, i) {
      var on = i === PAL.active;
      var left = r.inSearch ? r.cat.title : (r.isCat ? r.cat.title : r.cat.title);
      var right = r.isCat ? '<span class="tsp-chev">›</span>' : (r.active ? '<span class="tsp-check">&#10003;</span>' : '<span class="tsp-check tsp-invis">&#10003;</span>');
      return '<div class="tsp-row-item' + (on ? " is-active" : "") + r.isCat ? "" : "" + '" role="option" aria-selected="' + on + '" data-idx="' + i + '">' +
        '<span class="tsp-cat"><span class="tsp-ico" aria-hidden="true">' + r.cat.icon + '</span>' + (r.cat.title ? esc(r.cat.title) + (r.inSearch || !r.isCat ? ' <span class="tsp-chev">›</span> ' : " ") : "") + '</span>' +
        '<span class="tsp-val">' + esc(r.label) + '</span>' + right + '</div>';
    }).join("");
    Array.prototype.forEach.call(listEl.children, function (el, i) {
      el.addEventListener("mousemove", function () { PAL.mouseMode = true; PAL.active = i; paintActive(); });
      el.addEventListener("click", function () { PAL.active = i; runPaletteRow(); });
    });
    paintActive();
    if (!keepFocus) { var inp = $("tsp-input"); if (inp && popOpen()) inp.focus(); }
  }
  function paintActive() {
    var listEl = $("tsp-list"); if (!listEl) return;
    Array.prototype.forEach.call(listEl.children, function (el, i) {
      var on = i === PAL.active;
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-selected", on ? "true" : "false");
      if (on && !PAL.mouseMode) {
        var c = listEl.getBoundingClientRect(), e = el.getBoundingClientRect();
        listEl.scrollTop += e.top - c.top - (c.height - e.height) / 2;
      }
    });
  }
  function runPaletteRow() {
    var rows = palRows(), r = rows[PAL.active];
    if (!r) return;
    if (r.isCat) {
      PAL.stack.push(r.cat.id); PAL.active = 0; PAL.query = "";
      var inp = $("tsp-input"); if (inp) inp.value = "";
      // start on active value inside category
      var sub = palRows(), ai = sub.findIndex(function (x) { return x.active; });
      if (ai >= 0) PAL.active = ai;
      refreshPalette();
      return;
    }
    if (PAL.stack.length) PAL.stack.pop();
    r.cat.set(r.val);
    if (!PAL.stack.length) setPop(false);
    else refreshPalette();
  }
  function palBack() {
    if (PAL.stack.length) { PAL.stack.pop(); PAL.query = ""; var inp = $("tsp-input"); if (inp) inp.value = ""; PAL.active = 0; refreshPalette(); return true; }
    return false;
  }
  function setupToolbar() {
    var inp = $("tsp-input");
    if (inp) {
      inp.addEventListener("input", function () {
        PAL.query = inp.value; PAL.active = 0; PAL.mouseMode = false;
        refreshPalette(true);
      });
      inp.addEventListener("keydown", function (e) {
        var rows = palRows();
        if (e.key === "ArrowDown" || (e.ctrlKey && (e.key === "j" || e.key === "n"))) {
          e.preventDefault(); PAL.mouseMode = false;
          PAL.active = rows.length ? (PAL.active + 1) % rows.length : 0; paintActive();
        } else if (e.key === "ArrowUp" || (e.ctrlKey && (e.key === "k" || e.key === "p"))) {
          e.preventDefault(); PAL.mouseMode = false;
          PAL.active = rows.length ? (PAL.active - 1 + rows.length) % rows.length : 0; paintActive();
        } else if (e.key === "Tab") {
          e.preventDefault(); PAL.mouseMode = false;
          PAL.active = rows.length ? (PAL.active + (e.shiftKey ? -1 : 1) + rows.length) % rows.length : 0; paintActive();
        } else if (e.key === "Enter") {
          e.preventDefault(); runPaletteRow();
        }
      });
    }
    if (D.gear) D.gear.addEventListener("click", function () { setPop(true); });
    if (D.scrim) D.scrim.addEventListener("click", function () { setPop(false); });
  }
  function qall(sel, fn) { document.querySelectorAll(sel).forEach(fn); }

  function applySize(size, save) {
    S.size = size;
    D.area.classList.remove("font-size-sm", "font-size-md", "font-size-lg");
    D.area.classList.add("font-size-" + size);
    if (popOpen()) refreshPalette(true);
    if (save) store("typer_font_size", size);
    requestAnimationFrame(function () { placeCaret(true); scrollToLine(true); });
  }
  function applyCaret(style, save) {
    S.caret = CARET_STYLES.indexOf(style) >= 0 ? style : "line";
    D.area.setAttribute("data-caret-style", S.caret);
    if (popOpen()) refreshPalette(true);
    if (save) store("typer_caret", S.caret);
    placeCaret(true);
  }

  function pool() {
    var L = window.TYPING_WORDLISTS;
    if (L && L.EASY && L.EASY.length) return L.EASY;
    if (L && L.HARD && L.HARD.length) return L.HARD;
    return FALLBACK;
  }
  function gen() {
    var p = pool().slice();
    for (var i = p.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = p[i]; p[i] = p[j]; p[j] = t; }
    var n = S.mode === "words" ? S.count : Math.max(240, Math.ceil(S.dur * 4));
    var out = [];
    for (var k = 0; k < n; k++) {
      var w = String(p[k % p.length]).toLowerCase();
      if (S.punct) {
        if (CONTRACTIONS[w] && Math.random() < 0.25) w = CONTRACTIONS[w];
        if (k === 0 || Math.random() < 0.18) w = w.charAt(0).toUpperCase() + w.slice(1);
        if (Math.random() < 0.2) w += PUNCT_SET[Math.floor(Math.random() * PUNCT_SET.length)];
      }
      out.push(w);
    }
    return out;
  }

  function render() {
    S.words = gen(); S.wi = 0; S.ci = 0;
    S.correct = S.incorrect = S.extra = S.missed = S.keys = 0;
    S.errors = new Set(); S.errSec = {}; S.samples = []; S.lastSec = 0; S.keyHist = [];
    var h = "";
    for (var i = 0; i < S.words.length; i++) {
      var w = S.words[i];
      h += '<div class="type-word' + (i === 0 ? " active-word" : "") + '" data-w="' + i + '">';
      for (var c = 0; c < w.length; c++) h += '<span class="tc" data-c="' + c + '">' + esc(w[c]) + "</span>";
      h += "</div>";
    }
    D.inner.innerHTML = h;
    D.view.scrollTop = 0;
    placeCaret(true); scrollToLine(true); wakeCaret();
  }

  /* ── Caret: smooth glide (Monkeytype-style), styles via data attr ── */
  function targetPos() {
    var els = D.inner.children;
    if (!els.length || S.wi >= els.length) return null;
    var wEl = els[S.wi], lets = wEl.children;
    var wordW = wEl.offsetWidth || 0;
    if (S.ci < lets.length) {
      var t = lets[S.ci];
      return { x: wEl.offsetLeft + t.offsetLeft, y: wEl.offsetTop + t.offsetTop, h: t.offsetHeight || 28, w: t.offsetWidth || 12, ww: wordW, wx: wEl.offsetLeft };
    }
    var last = lets[lets.length - 1];
    if (!last) return { x: wEl.offsetLeft, y: wEl.offsetTop, h: 28, w: 12 };
    return { x: wEl.offsetLeft + last.offsetLeft + last.offsetWidth + 1, y: wEl.offsetTop + last.offsetTop, h: last.offsetHeight || 28, w: 12, ww: wordW, wx: wEl.offsetLeft };
  }
  function placeCaret(snap) {
    var t = targetPos(); if (!t) return;
    caretTgt = t;
    if (snap || reduced()) {
      caretCur = { x: t.x, y: t.y, h: t.h };
      paintCaret();
      return;
    }
    if (caretRaf) return;
    (function step() {
      caretRaf = null;
      var k = 0.28;
      caretCur.x += (caretTgt.x - caretCur.x) * k;
      caretCur.y += (caretTgt.y - caretCur.y) * k;
      caretCur.h += (caretTgt.h - caretCur.h) * k;
      paintCaret();
      if (Math.abs(caretTgt.x - caretCur.x) > 0.5 || Math.abs(caretTgt.y - caretCur.y) > 0.5) caretRaf = requestAnimationFrame(step);
    })();
  }
  function paintCaret() {
    var x = caretCur.x, y = caretCur.y, h = caretCur.h;
    if (S.caret === "underline") {
      x = caretTgt.wx != null ? caretTgt.wx : caretCur.x;
      y = caretCur.y + Math.max(0, caretCur.h - 3);
      h = 3;
      var ww = caretTgt.ww || D.caret.offsetWidth || 0;
      D.caret.style.width = ww + "px";
    } else if (S.caret === "line" || S.caret === "block") {
      h = Math.round(caretCur.h * 0.72);
      y = caretCur.y + Math.round((caretCur.h - h) / 2);
      D.caret.style.width = S.caret === "block" ? (caretTgt.w || 12) + "px" : "";
    } else {
      D.caret.style.width = "";
    }
    D.caret.style.transform = "translate(" + x + "px," + y + "px)";
    D.caret.style.height = h + "px";
  }
  function wakeCaret() {
    D.caret.classList.remove("blink");
    clearTimeout(idleT);
    idleT = setTimeout(function () { D.caret.classList.add("blink"); }, 600);
  }

  /* ── Line scrolling: keep current line in upper third ── */
  function scrollToLine(snap) {
    var els = D.inner.children;
    if (!els.length || S.wi >= els.length) return;
    var cur = els[S.wi], first = els[0];
    var lh = first.offsetHeight || 38;
    var line = Math.round((cur.offsetTop - first.offsetTop) / lh);
    var ty = line >= 1 ? (line - 1) * lh : 0;
    if (snap || reduced()) { D.view.scrollTop = ty; return; }
    if (scrollRaf) return;
    (function step() {
      scrollRaf = null;
      var curY = D.view.scrollTop;
      var d = ty - curY;
      if (Math.abs(d) < 1) { D.view.scrollTop = ty; return; }
      D.view.scrollTop = curY + d * 0.25;
      scrollRaf = requestAnimationFrame(step);
    })();
  }

  function curEls() { return D.inner.children; }
  function elapsed() { return S.t0 ? (Date.now() - S.t0) / 1000 : 0; }
  function statsAt(el) {
    var m = Math.max(el, 0.01) / 60;
    var wpm = Math.round((S.correct / 5) / m) || 0;
    var tot = S.correct + S.incorrect;
    var acc = tot > 0 ? Math.round((S.correct / tot) * 100) : 100;
    return { wpm: Math.max(0, wpm), acc: Math.min(100, Math.max(0, acc)) };
  }

  function tick() {
    if (!S.running) return;
    var el = elapsed();
    var sec = Math.floor(el);
    if (sec > S.lastSec) {
      S.lastSec = sec;
      var st = statsAt(el);
      var raw = Math.round((S.keys / 5) / Math.max(el / 60, 0.01)) || 0;
      S.samples.push({ sec: sec, wpm: st.wpm, raw: Math.max(0, raw), errors: S.errSec[sec] || 0 });
    }
    updMeters(el);
    var st2 = statsAt(el);
    if (D.liveWpm) D.liveWpm.textContent = st2.wpm;
    if (D.liveAcc) D.liveAcc.textContent = st2.acc;
    if (D.mSpeed) D.mSpeed.style.width = Math.min(100, st2.wpm / 1.2) + "%";
    if (D.mAcc) { D.mAcc.style.width = Math.min(100, Math.max(0, st2.acc)) + "%"; D.mAcc.classList.toggle("is-warn", st2.acc < 95); }
    if (S.mode === "time") {
      var rem = Math.max(0, Math.ceil(S.dur - el));
      if (D.mTimer) D.mTimer.style.width = Math.max(0, (rem / S.dur) * 100) + "%";
      D.liveTimer.textContent = rem;
      D.liveTimer.classList.toggle("urgent", rem <= 5 && rem > 0);
      if (D.liveLbl) D.liveLbl.textContent = "seconds left";
      if (rem <= 0) finish();
    } else {
      D.liveTimer.textContent = Math.min(S.wi + 1, S.words.length) + "/" + S.count;
      if (D.mTimer) D.mTimer.style.width = Math.min(100, (S.wi / Math.max(1, S.count)) * 100) + "%";
      D.liveTimer.classList.remove("urgent");
      if (D.liveLbl) D.liveLbl.textContent = "words done";
    }
  }

  function start() {
    if (S.running || S.done) return;
    S.running = true; S.t0 = Date.now();
    document.body.classList.add("type-running"); updLiveVis();
    S.timer = setInterval(tick, 100);
  }

  function updMeters(el) {
    var st = statsAt(el || elapsed());
    var tFrac, sFrac = Math.min(1, st.wpm / 120), aFrac = Math.min(1, Math.max(0, (st.acc - 80) / 20));
    if (S.mode === "time") tFrac = Math.max(0, 1 - el / S.dur);
    else tFrac = Math.min(1, S.wi / Math.max(1, S.count));
    if (D.mTimer) D.mTimer.style.width = (tFrac * 100) + "%";
    if (D.mSpeed) D.mSpeed.style.width = (sFrac * 100) + "%";
    if (D.mAcc) { D.mAcc.style.width = Math.min(100, Math.max(0, st.acc)) + "%"; D.mAcc.classList.toggle("is-warn", st.acc < 95); }
    // mono blocks (16 cells)
    function blk(el, frac, warn) {
      if (!el) return;
      var n = 16, f = Math.round(Math.min(1, Math.max(0, frac)) * n), h = "";
      for (var i = 0; i < f; i++) h += '<u class="' + (warn ? "warn" : "") + '">\u2588</u>';
      for (var j = f; j < n; j++) h += "\u2591";
      el.innerHTML = h;
    }
    blk(D.alt.timerBlk, tFrac, false);
    blk(D.alt.speedBlk, sFrac, false);
    blk(D.alt.accBlk, S.mode === "time" ? tFrac : aFrac, st.acc < 95);
    // plumb: time ticks (one per second, up to 120 -> 60 ticks cap)
    if (D.alt.timerTicks) {
      var total = S.mode === "time" ? S.dur : S.count;
      var cap = Math.min(total, 60);
      var lit = Math.round(tFrac * cap);
      var th = "";
      for (var ti = 0; ti < cap; ti++) th += '<i class="' + (ti < lit ? "on" : "") + '"></i>';
      if (D.alt.timerTicks._n !== cap + ":" + lit) { D.alt.timerTicks.innerHTML = th; D.alt.timerTicks._n = cap + ":" + lit; }
    }
    // plumb: speed sparkline (last 40 samples)
    if (D.alt.spark && S.samples.length) {
      var pts = S.samples.slice(-40), ph = "";
      pts.forEach(function (sm, i) {
        var x = pts.length > 1 ? (i / (pts.length - 1)) * 100 : 0;
        var y = 22 - Math.min(1, Math.max(0, (sm.wpm - 40) / 80)) * 20;
        ph += x.toFixed(1) + "," + y.toFixed(1) + " ";
      });
      var pl = D.alt.spark.querySelector("polyline");
      if (pl) pl.setAttribute("points", ph.trim());
    }
    // plumb: keystroke strip (last 24 keys, 0/1 -> good/bad)
    if (D.alt.strip) {
      var kh = S.keyHist.slice(-24).map(function (k) { return '<i class="' + (k ? "" : "x") + '"></i>'; }).join("");
      if (D.alt.strip._h !== kh) { D.alt.strip.innerHTML = kh; D.alt.strip._h = kh; }
    }
    // alt value readouts
    document.querySelectorAll(".meter-alt-val").forEach(function (v) {
      var f = v.parentNode.getAttribute("data-for");
      if (f === "timer") v.textContent = S.mode === "time" ? Math.max(0, Math.ceil(S.dur - (el || elapsed()))) + "s" : S.wi + "/" + S.count;
      else if (f === "speed") v.textContent = st.wpm + " wpm";
      else if (f === "acc") v.textContent = st.acc + "%";
    });
  }

  function recordMistake() {
    S.errors.add(S.wi);
    var s = Math.floor(elapsed());
    S.errSec[s] = (S.errSec[s] || 0) + 1;
  }

  function onKey(e) {
    if (S.done) {
      if (e.key === "Tab") { e.preventDefault(); restart(); }
      if (e.key === "Escape") location.href = "/";
      return;
    }
    if (e.key === "Escape") {
      if (popOpen()) { if (!palBack()) setPop(false); }
      else setPop(true);
      return;
    }
    if (popOpen()) return;
    if (e.key === "Tab") { e.preventDefault(); restart(); return; }
    if (["Shift","Control","Alt","Meta","CapsLock"].indexOf(e.key) >= 0) return;
    if (!S.running && (e.key.length === 1 || e.key === "Backspace")) start();
    if (e.key === "Backspace" && (e.ctrlKey || e.altKey || e.metaKey)) { e.preventDefault(); wordBack(); return; }
    if (e.key === "Backspace") { e.preventDefault(); charBack(); return; }
    if (e.key === " ") { e.preventDefault(); space(); return; }
    if (e.key.length === 1) typeChar(e.key);
  }

  function wordEl() { return curEls()[S.wi]; }
  function typeChar(ch) {
    var wEl = wordEl(); if (!wEl) return;
    var target = S.words[S.wi];
    S.keys++;
    var lets = wEl.children;
    if (S.ci < target.length) {
      var sp = lets[S.ci];
      if (ch === target[S.ci]) { sp.classList.add("correct"); sp.classList.remove("incorrect","missed"); S.correct++; S.keyHist.push(1); }
      else { sp.classList.add("incorrect"); sp.classList.remove("correct","missed"); S.incorrect++; S.keyHist.push(0); recordMistake(); }
      S.ci++;
    } else if (S.ci - target.length < 12) {
      var ex = document.createElement("span");
      ex.className = "tc extra"; ex.textContent = ch;
      wEl.appendChild(ex); S.extra++; S.incorrect++; S.keyHist.push(0); recordMistake(); S.ci++;
    }
    placeCaret(); wakeCaret(); scrollToLine();
    var st = statsAt(elapsed());
    if (D.liveWpm) D.liveWpm.textContent = st.wpm;
    if (D.liveAcc) D.liveAcc.textContent = st.acc;
    updMeters(elapsed());
  }

  function space() {
    if (S.wi === 0 && S.ci === 0 && !S.running) return;
    var wEl = wordEl(); if (!wEl) return;
    var target = S.words[S.wi], lets = wEl.children;
    if (S.ci < target.length) {
      for (var i = S.ci; i < target.length; i++) {
        var sp = lets[i];
        if (!sp.classList.contains("correct") && !sp.classList.contains("incorrect")) { sp.classList.add("missed"); S.missed++; S.incorrect++; }
      }
      recordMistake();
    }
    if (wEl.querySelector(".incorrect,.extra,.missed")) wEl.classList.add("has-error");
    wEl.classList.remove("active-word");
    S.wi++; S.ci = 0;
    if (S.mode === "words" && S.wi >= S.words.length) { finish(); return; }
    var els = curEls();
    if (els[S.wi]) els[S.wi].classList.add("active-word");
    placeCaret(); wakeCaret(); scrollToLine();
  }

  function clearSpan(sp) {
    if (sp.classList.contains("correct")) S.correct--;
    if (sp.classList.contains("incorrect")) S.incorrect--;
    if (sp.classList.contains("missed")) { S.missed--; S.incorrect--; }
    sp.classList.remove("correct","incorrect","missed");
  }

  function charBack() {
    var wEl = wordEl(); if (!wEl) return;
    var target = S.words[S.wi];
    if (S.ci > 0) {
      S.ci--;
      var lets = wEl.children;
      if (S.ci >= target.length) {
        var ex = lets[S.ci];
        if (ex && ex.classList.contains("extra")) { wEl.removeChild(ex); S.extra--; S.incorrect--; S.keys--; }
      } else clearSpan(lets[S.ci]);
    } else if (S.wi > 0 && S.errors.has(S.wi - 1)) {
      var prev = curEls()[S.wi - 1];
      if (!prev) return;
      wEl.classList.remove("active-word");
      prev.classList.add("active-word"); prev.classList.remove("has-error");
      S.wi--; S.ci = prev.children.length;
    }
    placeCaret(); wakeCaret(); scrollToLine();
  }

  function wordBack() {
    var wEl = wordEl(); if (!wEl) return;
    if (S.ci > 0) {
      var target = S.words[S.wi];
      wEl.querySelectorAll(".extra").forEach(function (el) { wEl.removeChild(el); S.extra--; S.incorrect--; S.keys--; });
      var lets = wEl.children;
      for (var i = 0; i < lets.length; i++) clearSpan(lets[i]);
      S.ci = 0;
    } else if (S.wi > 0) charBack();
    placeCaret(); wakeCaret(); scrollToLine();
  }

  function countUp(el, target, dur) {
    if (!el) return;
    if (reduced()) { el.textContent = target; return; }
    var t0 = null;
    (function step(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step); else el.textContent = target;
    })(performance.now());
  }

  function sassy(wpm) {
    if (wpm < 30) return "you type like my grandma... and she's dead.";
    if (wpm < 50) return "are you using just your index fingers?";
    if (wpm < 70) return "not bad, but keep it off your resume.";
    if (wpm < 90) return "fast enough to look busy when the boss walks by.";
    if (wpm < 120) return "calm down turbo, leave some keys for the rest of us.";
    return "what kind of gaming chair do you have?!";
  }

  function graph(finalWpm, totalSecs) {
    if (!D.graph) return;
    var samples = S.samples.slice();
    if (!samples.length || samples[0].sec > 1) samples.unshift({ sec: 0, wpm: 0, raw: 0, errors: 0 });
    var lastSec = Math.max(1, Math.round(totalSecs));
    if (samples[samples.length - 1].sec < lastSec) samples.push({ sec: lastSec, wpm: finalWpm, raw: finalWpm, errors: 0 });

    var W = 720, H = 165, pL = 48, pR = 24, pT = 18, pB = 26;
    var cW = W - pL - pR, cH = H - pT - pB;
    var max = 40;
    samples.forEach(function (s) { max = Math.max(max, s.wpm, s.raw); });
    max = Math.ceil((max * 1.15) / 10) * 10; if (max < 40) max = 40;
    var maxT = Math.max(lastSec, 1);
    function X(s) { return pL + (s / maxT) * cW; }
    function Y(v) { return pT + cH - (v / max) * cH; }

    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" class="type-graph-svg">';
    svg += '<defs><linearGradient id="typeWpmGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity="0.30"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>';
    for (var d = 0; d <= 4; d++) {
      var v = Math.round((max / 4) * d), gy = Y(v);
      svg += '<line x1="' + pL + '" y1="' + gy + '" x2="' + (W - pR) + '" y2="' + gy + '" class="graph-grid-line"/>';
      svg += '<text x="' + (pL - 8) + '" y="' + (gy + 3) + '" class="graph-axis-text graph-y-text">' + v + "</text>";
    }
    var xi = maxT <= 15 ? 3 : (maxT <= 30 ? 5 : (maxT <= 60 ? 10 : 20));
    for (var t = 0; t <= maxT; t += xi) svg += '<text x="' + X(t) + '" y="' + (H - 6) + '" class="graph-axis-text graph-x-text">' + t + "s</text>";
    var area = "M " + X(samples[0].sec) + " " + (pT + cH);
    samples.forEach(function (s) { area += " L " + X(s.sec).toFixed(1) + " " + Y(s.wpm).toFixed(1); });
    area += " L " + X(samples[samples.length - 1].sec).toFixed(1) + " " + (pT + cH) + " Z";
    svg += '<path d="' + area + '" fill="url(#typeWpmGrad)"/>';
    var sum = 0; samples.forEach(function (sm) { sum += sm.wpm; });
    var avg = Math.round(sum / Math.max(1, samples.length));
    if (avg > 0) svg += '<line x1="' + pL + '" y1="' + Y(avg) + '" x2="' + (W - pR) + '" y2="' + Y(avg) + '" class="graph-avg-line"/>';
    var line = "M " + X(samples[0].sec).toFixed(1) + " " + Y(samples[0].wpm).toFixed(1);
    samples.forEach(function (s) { line += " L " + X(s.sec).toFixed(1) + " " + Y(s.wpm).toFixed(1); });
    svg += '<path d="' + line + '" class="graph-wpm-line"/>';
    samples.forEach(function (s) {
      if (s.errors > 0) svg += '<circle cx="' + X(s.sec).toFixed(1) + '" cy="' + Y(s.wpm).toFixed(1) + '" r="4" class="graph-err-dot"/>';
    });
    svg += "</svg>";
    D.graph.innerHTML = svg;
  }

  function finish() {
    if (S.done) return;
    S.done = true; S.running = false;
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    clearTimeout(idleT);
    if (D.caret) D.caret.classList.remove("blink");
    var el = Math.max(0.8, elapsed());
    var st = statsAt(el);
    var raw = Math.round((S.keys / 5) / (el / 60)) || 0;
    countUp(D.rWpm, st.wpm, 550);
    if (D.rAcc) D.rAcc.textContent = st.acc + "%";
    if (D.rRaw) D.rRaw.textContent = raw;
    if (D.rChars) D.rChars.textContent = S.correct + "/" + S.incorrect + "/" + S.extra;
    if (D.rMode) D.rMode.textContent = S.mode === "time" ? "time " + S.dur + "s" : "words " + S.count;
    if (D.rTime) D.rTime.textContent = Math.round(el) + "s";
    if (D.sassy) D.sassy.textContent = '"' + sassy(st.wpm) + '"';
    graph(st.wpm, el);
    if (D.errBox && D.errWords) {
      if (S.errors.size) {
        var ids = Array.from(S.errors).sort(function (a, b) { return a - b; });
        D.errWords.innerHTML = ids.map(function (i) {
          return S.words[i] ? '<span class="error-word-pill">' + esc(S.words[i]) + "</span>" : "";
        }).join("");
        D.errBox.style.display = "block";
      } else { D.errBox.style.display = "none"; D.errWords.innerHTML = ""; }
    }
    document.body.classList.remove("type-running");
    D.area.classList.add("test-done");
    D.results.style.display = "block";
    D.hints.style.display = "none";
    if (D.liveBar) D.liveBar.style.display = "none";
    // Flush final sample for graph tail
    tick();
  }

  function reset() {
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    clearTimeout(idleT);
    S.running = false; S.done = false; S.t0 = null;
    document.body.classList.remove("type-running"); updLiveVis();
    if (D.liveWpm) D.liveWpm.textContent = "0";
    if (D.liveAcc) D.liveAcc.textContent = "100";
    if (D.mSpeed) D.mSpeed.style.width = "0%";
    if (D.mAcc) { D.mAcc.style.width = "100%"; D.mAcc.classList.remove("is-warn"); }
    D.results.style.display = "none";
    D.hints.style.display = "flex";
    if (D.liveBar) D.liveBar.style.display = "";
    if (D.graph) D.graph.innerHTML = "";
    D.area.classList.remove("test-done");
    render();
    paintPopup(); updLiveVis();
    updTimer0();
    D.area.focus();
    wakeCaret();
  }
  function updLiveVis() {
    if (!D.liveBar) return;
    D.liveBar.classList.toggle("live-off", !S.liveOn);
    D.liveBar.classList.toggle("is-running", S.running);
    if (D.mSpeedBox) D.mSpeedBox.hidden = !S.liveOn;
    applyMeterStyle();
  }
  function applyMeterStyle() {
    if (D.meterBar) {
      D.meterBar.setAttribute("data-meterstyle", S.meterStyle);
      var base = document.body; // style lives on bar via CSS attr selector
    }
    if (popOpen()) refreshPalette(true);
  }
  function popOpen() { return D.pop && !D.pop.hidden; }
  function setPop(open) {
    if (!D.pop) return;
    D.pop.hidden = !open;
    if (D.scrim) D.scrim.hidden = !open;
    if (D.gear) D.gear.setAttribute("aria-expanded", open ? "true" : "false");
    document.documentElement.classList.toggle("tsp-locked", !!open);
    if (open && window.__lenis) window.__lenis.stop();
    if (!open && window.__lenis) window.__lenis.start();
    if (open) {
      PAL.stack = []; PAL.query = "";
      var inp2 = $("tsp-input"); if (inp2) inp2.value = "";
      var rows0 = palRows(), ai0 = rows0.findIndex(function (r) { return r.active; });
      PAL.active = ai0 >= 0 ? ai0 : 0;
      refreshPalette(true);
      if (inp2) inp2.focus();
    }
    else if (D.area) D.area.focus({ preventScroll: true });
  }
  function paintPopup() { applyMeterStyle(); if (popOpen()) refreshPalette(true); }
  function updTimer0() {
    if (!D.liveTimer) return;
    D.liveTimer.textContent = S.mode === "time" ? S.dur : "0/" + S.count;
    D.liveTimer.classList.remove("urgent");
    if (D.liveLbl) D.liveLbl.textContent = S.mode === "time" ? "seconds left" : "words done";
    if (D.mTimer) D.mTimer.style.width = S.mode === "time" ? "100%" : "0%";
  }
  function restart() { reset(); }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
