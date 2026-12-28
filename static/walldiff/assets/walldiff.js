// walldiff v2 — multi-image wallpaper recolours with gowall's exact engine.
// UI: hero/dropzone/sticky toolbar/cards (Claude redesign, integrated).
// Engine: faithful browser port of gowall v0.2.4 (Hald CLUT level 8,
// Gaussian RBF interpolation, sigma 50) — see LUT section below.
// Schemes include every gowall v0.2.4 theme plus everforest-material.

var GOWALL_THEMES = {
  "caelus": ["#ef934d", "#0f0f0f", "#7ec97e", "#7ec9a3", "#f16e65", "#f4decd", "#1e1e1e", "#bfaf9e", "#353535", "#000000", "#292929", "#efbf71", "#71b4d6", "#e28dc6"],
  "autumn": ["#e8a33d", "#3d2a0c", "#4a3418", "#fbd9a0", "#b54a32", "#f5efe6", "#3d2018", "#f0c9bc", "#7fa0b8", "#12242e", "#24333d", "#cfe1eb", "#e2604a", "#3d0f08", "#4a1c12", "#f5cfc2", "#15130f", "#f3e9d8", "#1f1a13", "#c9b99a", "#7a6849", "#3d3323", "#2a2318", "#8a5a1d", "#000000"],
  "cyberpunk": ["#c4a82e", "#0e1015", "#d14358", "#00a66c", "#b32d2d", "#0a0d14", "#5c8ac4", "#11151d", "#9b6bc1", "#45a0d6", "#090d13", "#d8e0ff", "#0c0e14", "#e64572", "#89d36a", "#d7a23a", "#4f8fff", "#9d6dff", "#43c9ff", "#b7c4f2", "#2b314a"],
  "dusky": ["#d85d7b", "#13111a", "#9b74b8", "#629cb8", "#e05a5a", "#e2deea", "#1f1b29", "#9c96aa", "#40394f", "#0c0a12", "#2d273a", "#d89d6a", "#5b8fac", "#9b6db8"],
  "everforest": ["#a7c080", "#272e33", "#7fbbb3", "#d699b6", "#e67e80", "#d3c6aa", "#374145", "#9da9a0", "#495156", "#1f262a", "#e69875", "#dbbc7f", "#83c092"],
  "everforest-material": ["#a7c080", "#161616", "#202020", "#292825", "#d3c6aa", "#dbbc7f", "#7fbbb3", "#83c092", "#e67e80", "#e69875", "#d699b6", "#414b50"],
  "evergreen": ["#4a9a68", "#080d0a", "#6aae52", "#52987a", "#c87a5c", "#101913", "#a1af9c", "#28302b", "#798375", "#4a684a", "#c4a64e", "#8a7856", "#d89268", "#82c45a", "#d4ba60", "#5aae7a", "#a08e66", "#48aa82", "#b9c3b5"],
  "gruvbox": ["#d79921", "#282828", "#8ec07c", "#458588", "#cc241d", "#fbf1c7", "#ebdbb2", "#3c3836", "#a89984", "#504945", "#1d2021", "#689d6a", "#d3869b", "#83a598"],
  "gruvbox-material": ["#a9b665", "#282828", "#d8a657", "#7daea3", "#ea6962", "#ddc7a1", "#32302f", "#a89984", "#45403d", "#1b1b1b", "#e78a4e", "#d3869b", "#89b482", "#928374", "#d4be98"],
  "pink-crimson": ["#e02030", "#e8aeb6", "#f08bb0", "#1a1214", "#e86a9a", "#2c1f22", "#8a6e78", "#b8c0c8", "#3a2428", "#5fbf4a", "#4a3a3e", "#ff4a58", "#7ad964", "#f8c0d4", "#ffc2cc"],
  "catppuccin-mocha-mauve": ["#cba6f7", "#1e1e2e", "#b4befe", "#89dceb", "#f38ba8", "#cdd6f4", "#313244", "#a6adc8", "#6c7086", "#11111b", "#45475a", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#bac2de", "#585b70", "#f5e0dc"],
  "garnet": ["#990000", "#f5eeee", "#c8962a", "#1a1414", "#7a0000", "#f0e8e8", "#d64545", "#121212", "#e8e0e0", "#181616", "#c4bcbc", "#2a2424", "#000000", "#b30000", "#5a9e5a", "#c9a227", "#4a7fb5", "#a85a7a", "#4aa3a3", "#3a3a3a", "#7fc77f", "#e6c14d", "#6fa3d4", "#c97fa0", "#6fcaca", "#f5efef"],
  "kanagawa-kasumi": ["#d9a78b", "#1a2026", "#7794a6", "#8ba37a", "#d96c6c", "#d9d1ba", "#20272e", "#313c47", "#0a0c10", "#b87a8e", "#77a3a0", "#e67e7e", "#9fba8c", "#f2bea0", "#8ab2c9", "#d195a8", "#8cbeba", "#ebe4cc"],
  "kemuri-koke": ["#8ba37e", "#242120", "#a69680", "#cb9168", "#c6685d", "#e5dec9", "#36312f", "#665c58", "#000000", "#67808a", "#a27886", "#769f93", "#db8177", "#9cb793", "#e2aa82", "#809ba6", "#bc919f", "#92b9ad", "#f4eedc"],
  "lilac-amoled": ["#b58fff", "#000000", "#c79aff", "#d8b4ff", "#ff6f9b", "#e8d8ff", "#110d1a", "#4c3a70", "#a8e6cf", "#e0c1ff", "#ff8cb3", "#b8f0d8", "#e6d1ff", "#c9a8ff", "#d4b8ff", "#f0e0ff", "#f5f0ff"],
  "matecito": ["#8da383", "#1e2320", "#cb9b7c", "#7f9193", "#c27979", "#d3cdc3", "#272e2a", "#9da49a", "#4a534d", "#000000", "#728a96", "#a48fa1", "#7a998d", "#47524b", "#d48f8f", "#a1b598", "#dbb095", "#8da3b0", "#baa9b8", "#93ad1a", "#e4dfd5"],
  "mizuki-akiyama": ["#e6a6c8", "#2b1422", "#afa2d8", "#1d1830", "#7fb6d6", "#071f2d", "#f08a9b", "#2d0b14", "#10111b", "#eee7f0", "#1d1a2a", "#c8b9ca", "#4d465c", "#05060a", "#3b304e", "#f6eaf3", "#8fd0b8", "#d9b874", "#d8a2cb", "#7cced9", "#ff9caf", "#a7dec9", "#efd08d", "#9dcee7", "#e6b6d5", "#9adde4", "#ffffff"],
  "murata": ["#db6d6d", "#1a1b1c", "#d1b394", "#8faeb1", "#cdc5bd", "#252627", "#a69d96", "#5a5b5c", "#000000", "#91ad83", "#b892b1", "#8fb8a7", "#3e4042", "#e58e8e", "#b0cc9d", "#e6ccb1", "#acc6c9", "#d1b1cc", "#acc9bc", "#e5dfd9"],
  "noctalia-legacy": ["#c7a1d8", "#1a151f", "#a984c4", "#f3edf7", "#e0b7c9", "#20161f", "#e9899d", "#1e1418", "#1c1822", "#e9e4f0", "#262130", "#a79ab0", "#3e364e", "#120f18", "#ffffff"],
  "osaka-jade": ["#1e9177", "#b8c8c4", "#167a63", "#26a589", "#933636", "#081512", "#a6b5b1", "#0f251f", "#99a8a4", "#1b6352", "#040a09", "#141b1e", "#dadada", "#232a2d", "#e57474", "#8ccf7e", "#e5c76b", "#67b0e8", "#c47fd5", "#6cbfbf", "#b3b9b8", "#464e50", "#ef7e7e", "#96d988", "#f4d67a", "#71baf2", "#ce89df", "#67cbe7", "#bdc3c2"],
  "shien": ["#9b8bc1", "#15131b", "#7866a3", "#5d507c", "#ffffff", "#b87a87", "#bfb3db", "#24202c", "#463d5c", "#000000", "#7aa89f", "#c4b794", "#cf939f", "#91bfb6", "#ded4b6", "#efeef1"],
  "shinonome": ["#d5aca9", "#1a1d20", "#b38d97", "#c5baaf", "#ebcfb2", "#2d3339", "#424b54", "#000000", "#97a7b5", "#c9a2ab", "#e2c3c1", "#f3dfca", "#b0c2d4", "#dcd5ce", "#fdfbf7"],
  "tokyo-night-moon": ["#7a88cf", "#1f2335", "#d7729f", "#9cd58a", "#f7768e", "#a9b1d6", "#2c314a", "#c0caf5", "#4b517a", "#181b2a", "#e6c384", "#7bb0c0", "#8289a6", "#545c7e"],
  "nord": ["#b48ead", "#2e3440", "#a3be8c", "#ebcb8b", "#bf616a", "#eceff4", "#3b4252", "#e5e9f0", "#434c5e", "#4c566a", "#d8dee9", "#c6d0f5", "#5e81ac", "#f4b8e4", "#8fbcbb"],
  "rose-pine": ["#ea9a97", "#232136", "#9ccfd8", "#3e8fb0", "#e0def4", "#eb6f92", "#393552", "#908caa", "#44415a", "#56526e", "#f6c177", "#c4a7e7", "#6e6a86"],
};

(function () {
  'use strict';

  var MAX_DIM = 2560; // working/download cap per image (batch-friendly)
  var EF_PALETTE = ["#161616", "#202020", "#292825", "#D3C6AA", "#A7C080", "#DBBC7F", "#7FBBB3", "#83C092", "#E67E80", "#E69875", "#D699B6", "#414B50"];

  var grid = document.getElementById('grid');
  var empty = document.getElementById('empty');
  var fileInput = document.getElementById('file');
  var menu = document.getElementById('theme-select');
  var invertToggle = document.getElementById('invert');
  var convertAllBtn = document.getElementById('all');
  var clearBtn = document.getElementById('clear');
  var progress = document.getElementById('progress');
  var meter = document.getElementById('meter');
  var overlay = document.getElementById('overlay');

  var items = [];
  var uid = 0;
  var themeName = null;
  var batchBusy = false;

  /* ---------- scheme menu (same order/behaviour as v1) ---------- */
  var themeKeys = Object.keys(GOWALL_THEMES).sort();
  themeKeys.forEach(function (k) {
    var opt = document.createElement('option');
    opt.value = k;
    opt.textContent = k;
    menu.appendChild(opt);
  });
  menu.value = 'everforest-material';
  themeName = menu.value;

  function scrollTheme(scrollDirection) {
    var idx = themeKeys.indexOf(menu.value);
    var nv = scrollDirection > 0 ? idx + 1 : idx - 1;
    if (nv < 0) nv = themeKeys.length - 1;
    else if (nv >= themeKeys.length) nv = 0;
    menu.value = themeKeys[nv];
    onSchemeChange();
  }
  document.getElementById('opt-up').addEventListener('click', function () { scrollTheme(-1); });
  document.getElementById('opt-down').addEventListener('click', function () { scrollTheme(1); });
  menu.addEventListener('wheel', function (event) {
    event.preventDefault();
    scrollTheme(event.deltaY);
  }, { passive: false });
  menu.addEventListener('change', onSchemeChange);

  function onSchemeChange() {
    themeName = menu.value;
    // re-apply to already-converted cards so the preview matches the scheme
    items.forEach(function (it) {
      if (it.converted && !it.busy) { rebuild(it); applyLut(it, function () { syncCard(it); }); }
      syncCard(it);
    });
    update();
  }

  /* ---------- gowall LUT engine (verbatim core) ---------- */
function hexToRgb(hex) {
  var h = hex.replace(/^#/, "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16)
  ];
}

// ── gowall v0.2.4 engine (hald CLUT level 8 + gaussian RBF, sigma 50) ──

var LUT_LEVEL = 8;
var LUT_CUBE = LUT_LEVEL * LUT_LEVEL; // 64
var LUT_SIZE = LUT_CUBE * LUT_CUBE * LUT_CUBE; // 262144

var lutCache = {};

function buildLut(name) {
  var palette = GOWALL_THEMES[name].map(hexToRgb);
  var n = palette.length;
  var twoSigmaSq = 2 * 50 * 50;

  var lut = new Uint8Array(LUT_SIZE * 3);
  var pos = 0;

  for (var b = 0; b < LUT_CUBE; b++) {
    var bv = Math.floor((b * 255) / (LUT_CUBE - 1)); // uint8(b * 255 / 63)
    for (var g = 0; g < LUT_CUBE; g++) {
      var gv = Math.floor((g * 255) / (LUT_CUBE - 1));
      for (var r = 0; r < LUT_CUBE; r++) {
        var rv = Math.floor((r * 255) / (LUT_CUBE - 1));

        var numR = 0, numG = 0, numB = 0, den = 0;
        for (var i = 0; i < n; i++) {
          var p = palette[i];
          var dr = rv - p[0], dg = gv - p[1], db = bv - p[2];
          var d2 = dr * dr + dg * dg + db * db;
          var w = Math.exp(-d2 / twoSigmaSq);
          numR += p[0] * w;
          numG += p[1] * w;
          numB += p[2] * w;
          den += w;
        }

        lut[pos++] = Math.floor(numR / den);
        lut[pos++] = Math.floor(numG / den);
        lut[pos++] = Math.floor(numB / den);
      }
    }
  }
  return lut;
}

function getLut(name) {
  if (!lutCache[name]) lutCache[name] = buildLut(name);
  return lutCache[name];
}


  function applyLut(item, done) {
    var canvas = item.canvas, ctx = item.ctx;
    var w = canvas.width, h = canvas.height;
    var imageData = ctx.getImageData(0, 0, w, h);
    var pixels = imageData.data;
    var lut = getLut(themeName);
    var y = 0;
    var batchSizeRows = window.innerWidth > 800
      ? Math.max(1, Math.floor(h / 16))
      : Math.max(1, Math.floor(h / 10));
    function processBatch() {
      var maxY = Math.min(y + batchSizeRows, h);
      for (; y < maxY; y++) {
        var rowOff = y * w * 4;
        for (var x = 0; x < w; x++) {
          var idx = rowOff + x * 4;
          var rq = (pixels[idx] * 63 / 255) | 0;
          var gq = (pixels[idx + 1] * 63 / 255) | 0;
          var bq = (pixels[idx + 2] * 63 / 255) | 0;
          var lo = ((bq << 12) | (gq << 6) | rq) * 3;
          pixels[idx] = lut[lo];
          pixels[idx + 1] = lut[lo + 1];
          pixels[idx + 2] = lut[lo + 2];
        }
      }
      ctx.putImageData(imageData, 0, 0);
      if (y < h) setTimeout(processBatch, 0);
      else if (done) done();
    }
    processBatch();
  }

  /* ---------- render pipeline per item (v1 semantics) ---------- */
  function rebuild(item) {
    var canvas = item.canvas, ctx = item.ctx;
    var imageData = new ImageData(new Uint8ClampedArray(item.baseData.data), canvas.width, canvas.height);
    if (invertToggle.checked) {
      var px = imageData.data;
      for (var i = 0; i < px.length; i += 4) {
        px[i] = 255 - px[i];
        px[i + 1] = 255 - px[i + 1];
        px[i + 2] = 255 - px[i + 2];
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }
  function convertItem(item, done) {
    if (item.busy) { if (done) done(); return; }
    item.busy = true;
    syncCard(item);
    setTimeout(function () {
      try {
        item.converted = true;
        rebuild(item);
        applyLut(item, function () {
          item.busy = false;
          syncCard(item);
          update();
          if (done) done();
        });
      } catch (err) {
        console.error(err);
        item.busy = false;
        item.converted = false;
        syncCard(item);
        update();
        if (done) done();
      }
    }, 0);
  }
  function resetItem(item) {
    if (item.busy) return;
    item.converted = false;
    rebuild(item);
    syncCard(item);
    update();
  }
  function downloadItem(item, done) {
    var base = item.file.name.replace(/\.[^.]+$/, '') || 'image';
    var ext = 'png';
    if (item.file.name.indexOf('.') > -1) ext = item.file.name.split('.').pop().toLowerCase();
    var mime = ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
    item.canvas.toBlob(function (blob) {
      if (!blob) { if (done) done(); return; }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = base + '-' + themeName + '.' + ext;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); if (done) done(); }, 350);
    }, mime);
  }

  /* ---------- cards ---------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function syncCard(item) {
    if (item.metaEl) {
      item.metaEl.textContent = item.label + ' · scheme "' + themeName + '"' + (item.converted ? ' · converted' : '');
    }
    if (item.dlBtn) item.dlBtn.disabled = !item.converted || item.busy;
    if (item.cvBtn) {
      item.cvBtn.disabled = item.busy;
      item.cvBtn.textContent = item.busy ? 'Converting…' : (item.converted ? 'Re-convert' : 'Convert');
    }
    if (item.rsBtn) item.rsBtn.disabled = !item.converted || item.busy;
  }
  function buildCard(item) {
    var card = el('article', 'wd-card');
    item.canvas.className = 'walldiff-canvas';
    card.appendChild(item.canvas);
    card.appendChild(el('p', 'wd-name', item.file.name));
    item.metaEl = el('p', 'wd-meta', item.label);
    card.appendChild(item.metaEl);

    var acts = el('div', 'walldiff-buttons');
    item.cvBtn = el('button', 'walldiff-btn walldiff-convert', 'Convert');
    item.cvBtn.type = 'button';
    item.cvBtn.addEventListener('click', function () { convertItem(item); });
    item.dlBtn = el('button', 'walldiff-btn', 'Download');
    item.dlBtn.type = 'button';
    item.dlBtn.disabled = true;
    item.dlBtn.addEventListener('click', function () { downloadItem(item); });
    item.rsBtn = el('button', 'walldiff-btn', 'Reset');
    item.rsBtn.type = 'button';
    item.rsBtn.disabled = true;
    item.rsBtn.addEventListener('click', function () { resetItem(item); });
    var rmBtn = el('button', 'walldiff-btn', 'Remove');
    rmBtn.type = 'button';
    rmBtn.addEventListener('click', function () {
      items = items.filter(function (it) { return it !== item; });
      card.remove();
      update();
    });
    acts.append(item.cvBtn, item.dlBtn, item.rsBtn, rmBtn);
    card.appendChild(acts);
    return card;
  }

  /* ---------- stats / toolbar state ---------- */
  function update() {
    var n = items.length;
    var ready = items.filter(function (it) { return it.converted; }).length;
    document.getElementById('sQueue').textContent = String(n);
    document.getElementById('sReady').textContent = String(ready);
    document.getElementById('sScheme').textContent = themeName;
    empty.hidden = !!n;
    clearBtn.disabled = !n || batchBusy;
    convertAllBtn.disabled = !n || batchBusy;
    convertAllBtn.textContent = 'Convert all (' + n + ')';
    if (!batchBusy) {
      progress.textContent = n ? (ready + '/' + n + ' converted') : '';
      meter.style.transform = 'scaleX(' + (n ? ready / n : 0) + ')';
    }
  }

  /* ---------- loading (multiple at once) ---------- */
  function loadOne(file) {
    return new Promise(function (resolve) {
      if (!file || file.type.indexOf('image/') !== 0) return resolve(null);
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.max(1, Math.round(img.naturalWidth * scale));
        var h = Math.max(1, Math.round(img.naturalHeight * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve({
          canvas: canvas, ctx: ctx,
          baseData: ctx.getImageData(0, 0, w, h),
          label: img.naturalWidth + '×' + img.naturalHeight + (scale < 1 ? ' (resized to ' + w + '×' + h + ')' : '')
        });
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }
  function addFiles(list) {
    var files = Array.prototype.filter.call(list || [], function (f) { return f && f.type.indexOf('image/') === 0; });
    if (!files.length) return;
    var chain = Promise.resolve();
    files.forEach(function (file) {
      chain = chain.then(function () {
        return loadOne(file).then(function (loaded) {
          if (!loaded) return;
          var item = {
            id: ++uid, file: file,
            canvas: loaded.canvas, ctx: loaded.ctx, baseData: loaded.baseData,
            label: loaded.label, converted: false, busy: false
          };
          items.push(item);
          grid.appendChild(buildCard(item));
          if (invertToggle.checked) rebuild(item);
          syncCard(item);
          update();
        });
      });
    });
    return chain;
  }
  fileInput.addEventListener('change', function () {
    addFiles(fileInput.files);
    fileInput.value = '';
  });
  window.addEventListener('paste', function (e) {
    if (e.clipboardData && e.clipboardData.files.length) {
      e.preventDefault();
      addFiles(e.clipboardData.files);
    }
  });

  /* full-window drag overlay */
  var dragDepth = 0;
  function hasFiles(e) {
    return !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0);
  }
  window.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    overlay.hidden = false;
  });
  window.addEventListener('dragover', function (e) {
    if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  });
  window.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) overlay.hidden = true;
  });
  window.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    overlay.hidden = true;
    addFiles(e.dataTransfer.files);
  });

  /* invert: live re-render (v1 behaviour) */
  invertToggle.addEventListener('change', function () {
    items.forEach(function (it) {
      if (it.busy) return;
      rebuild(it);
      if (it.converted) applyLut(it, function () { syncCard(it); });
    });
  });

  /* ---------- batch convert + download ---------- */
  convertAllBtn.addEventListener('click', function () {
    if (batchBusy || !items.length) return;
    batchBusy = true;
    update();
    var queue = items.slice();
    var doneCount = 0;
    function next() {
      if (!queue.length) {
        // download phase, sequential with a small gap between saves
        var dl = items.filter(function (it) { return it.converted; });
        var di = 0;
        progress.textContent = 'Saving ' + dl.length + ' image' + (dl.length === 1 ? '' : 's') + '…';
        (function saveNext() {
          if (di >= dl.length) {
            batchBusy = false;
            progress.textContent = '';
            update();
            return;
          }
          downloadItem(dl[di++], function () { setTimeout(saveNext, 250); });
        })();
        return;
      }
      var item = queue.shift();
      progress.textContent = 'Converting ' + (doneCount + 1) + '/' + items.length + '…';
      meter.style.transform = 'scaleX(' + (doneCount / items.length) + ')';
      convertItem(item, function () {
        doneCount++;
        meter.style.transform = 'scaleX(' + (doneCount / items.length) + ')';
        next();
      });
    }
    next();
  });
  clearBtn.addEventListener('click', function () {
    if (batchBusy) return;
    items = [];
    grid.innerHTML = '';
    update();
  });

  /* ---------- everforest-material preset section ---------- */
  var presetSw = document.getElementById('presetSw');
  EF_PALETTE.forEach(function (hexVal) {
    var b = el('button', 'wd-chip', hexVal.toLowerCase());
    b.type = 'button';
    b.style.setProperty('--c', hexVal);
    b.setAttribute('aria-label', 'Copy ' + hexVal);
    b.addEventListener('click', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(hexVal.toUpperCase());
      b.dataset.note = 'Copied';
      setTimeout(function () { delete b.dataset.note; }, 1200);
    });
    presetSw.appendChild(b);
  });
  var applyBtn = document.getElementById('applyPreset');
  var previousTheme = '';
  function syncPresetBtn() {
    var on = document.documentElement.dataset.theme === 'everforest-material';
    applyBtn.textContent = on ? 'Revert scheme' : 'Apply scheme';
    applyBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  applyBtn.addEventListener('click', function () {
    var next;
    if (document.documentElement.dataset.theme === 'everforest-material') {
      next = previousTheme;
    } else {
      previousTheme = document.documentElement.dataset.theme || '';
      next = 'everforest-material';
    }
    if (next) document.documentElement.dataset.theme = next;
    else delete document.documentElement.dataset.theme;
    try {
      if (next) localStorage.setItem('theme', next);
      else localStorage.removeItem('theme');
      if (sessionStorage.getItem('theme-session') !== null) sessionStorage.setItem('theme-session', next);
    } catch (e) {}
  });
  new MutationObserver(syncPresetBtn).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  syncPresetBtn();

  update();
})();
