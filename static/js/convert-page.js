/* Convert page module — front desk for a ConvertX engine.
   Registered through ViyogaPage so Swup swaps /convert/ in instantly and every
   listener / in-flight request is torn down when navigating away.

   Wire protocol (all same-origin, the gateway rewrites cookies and paths):
     GET  {base}/healthcheck              engine liveness
     POST {base}/conversions              JSON {fileType,fileName} -> HTML format list
     GET  {base}/                         new job (sets auth + jobId cookies)
     POST {base}/upload                   multipart "file" per file
     POST {base}/convert                  convert_to=target,converter + file_names JSON -> 302 /results/:id
     POST {base}/progress/:id             HTML <progress> + result rows (polled)
     GET  {base}/download/...             converted file
     GET  {base}/archive/:id              tar of the whole job
*/
(function () {
  'use strict';

  var DEFAULT_BASE = '/engine/convertx';
  var POLL_MS = 450;
  var POLL_LIMIT_MS = 8 * 60 * 1000;
  var LOOKUP_TIMEOUT_MS = 15000;
  var COMMON_LIMIT = 14;

  var CONVERTER_LABELS = {
    imagemagick: 'ImageMagick', graphicsmagick: 'GraphicsMagick', ffmpeg: 'FFmpeg',
    libreoffice: 'LibreOffice', onlyoffice: 'OnlyOffice', oxidocs: 'Oxidocs',
    pandoc: 'Pandoc', calibre: 'Calibre', inkscape: 'Inkscape', vips: 'libvips',
    libjxl: 'libjxl', libheif: 'libheif', markitdown: 'MarkItDown', pdftops: 'pdftops',
    dvisvgm: 'dvisvgm', djvu: 'DjVu', resvg: 'resvg', vtracer: 'VTracer',
    assimp: 'Assimp', dasel: 'dasel'
  };
  var CONVERTER_RANK = [
    'libreoffice', 'pandoc', 'imagemagick', 'vips', 'ffmpeg', 'inkscape', 'calibre',
    'resvg', 'libjxl', 'libheif', 'graphicsmagick', 'onlyoffice', 'oxidocs',
    'markitdown', 'pdftops', 'dvisvgm', 'vtracer', 'assimp', 'dasel', 'djvu'
  ];
  var POPULAR = [
    'pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'docx', 'svg', 'heic', 'avif', 'tiff',
    'bmp', 'ico', 'mp4', 'mp3', 'webm', 'mov', 'wav', 'epub', 'mobi', 'azw3', 'flac',
    'ogg', 'm4a', 'txt', 'md', 'html', 'csv', 'xlsx', 'pptx', 'json', 'zip', 'pdfa'
  ];
  var KIND = {
    pdf: ['pdf', 'pdfa'],
    image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'heic', 'heif', 'avif', 'tiff', 'tif', 'bmp', 'ico', 'jxl', 'psd', 'raw', 'cr2', 'nef', 'dng'],
    audio: ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus', 'wma', 'aiff', 'alac', 'amr'],
    video: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'mpg', 'mpeg', 'flv', '3gp', 'ts'],
    ebook: ['epub', 'mobi', 'azw3', 'fb2', 'lit', 'lrf', 'kepub.epub', 'cbz', 'cbr'],
    archive: ['zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'zst'],
    doc: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'tex', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'html', 'htm', 'pages', 'numbers'],
    data: ['json', 'csv', 'tsv', 'xml', 'yaml', 'yml', 'toml', 'sql', 'dat', 'parquet']
  };
  var RECIPES = [
    { label: 'docx → pdf', to: 'pdf', accept: '.doc,.docx,.odt,.rtf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    { label: 'pdf → png', to: 'png', accept: '.pdf,application/pdf' },
    { label: 'png → webp', to: 'webp', accept: '.png,.jpg,.jpeg,.webp,.bmp,.tiff,image/*' },
    { label: 'heic → jpg', to: 'jpg', accept: '.heic,.heif,image/heic,image/heif' },
    { label: 'xlsx → csv', to: 'csv', accept: '.xlsx,.xls,.ods' },
    { label: 'mp4 → mp3', to: 'mp3', accept: '.mp4,.mov,.mkv,.webm,.avi,.m4v,video/*' },
    { label: 'mp4 → gif', to: 'gif', accept: '.mp4,.mov,.mkv,.webm,.avi,.m4v,video/*' },
    { label: 'epub → mobi', to: 'mobi', accept: '.epub,application/epub+zip' },
    { label: 'wav → mp3', to: 'mp3', accept: '.wav,.flac,.ogg,.m4a,.aac,audio/*' },
    { label: 'pptx → pdf', to: 'pdf', accept: '.ppt,.pptx,.odp' }
  ];

  /* Format lookups are pure functions of the extension, so the cache survives
     Swup navigations within the same page session. */
  var formatCache = {};

  function labelFor(conv) {
    return CONVERTER_LABELS[conv] || conv;
  }

  function extOf(name) {
    var base = String(name || '');
    var dot = base.lastIndexOf('.');
    if (dot <= 0 || dot === base.length - 1) return '';
    return base.slice(dot + 1).toLowerCase();
  }

  function kindOf(ext) {
    var e = String(ext || '').toLowerCase();
    for (var k in KIND) {
      if (KIND[k].indexOf(e) !== -1) return k;
    }
    return 'file';
  }

  function extBadge(ext) {
    var e = String(ext || '').replace(/[^a-z0-9+]/gi, '');
    return (e || 'file').slice(0, 4).toUpperCase();
  }

  function fmtBytes(n) {
    if (!isFinite(n) || n < 0) return '0 B';
    if (n < 1024) return n + ' B';
    var u = ['KB', 'MB', 'GB', 'TB'];
    var i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, '')) + ' ' + u[i];
  }

  function fmtElapsed(ms) {
    return ms < 1000 ? Math.max(1, Math.round(ms)) + 'ms' : (ms / 1000).toFixed(1) + 's';
  }

  function list(x) {
    return Array.prototype.slice.call(x || []);
  }

  function init() {
    var root = document.getElementById('cx-app');
    if (!root) return;
    var BASE = (root.getAttribute('data-engine-base') || DEFAULT_BASE).replace(/\/+$/, '');
    var reduceMotion = false;
    try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    var $ = function (id) { return document.getElementById(id); };
    var el = {
      app: root,
      engine: $('cx-engine'), engineState: $('cx-engine-state'),
      intake: $('cx-intake'), drop: $('cx-drop'), input: $('cx-input'),
      dropTitle: $('cx-drop-title'), dropHint: $('cx-drop-hint'),
      count: $('cx-count'), queue: $('cx-queue'), queueFoot: $('cx-queue-foot'), clear: $('cx-clear'),
      recipes: $('cx-recipes'), recipeGrid: $('cx-recipe-grid'),
      targetCount: $('cx-target-count'), selected: $('cx-selected'),
      targetName: $('cx-target-name'), selectedSub: $('cx-selected-sub'),
      search: $('cx-format-search'), formats: $('cx-formats'), converters: $('cx-converters'),
      run: $('cx-run'), runLabel: $('cx-run-label'), progress: $('cx-progress'),
      progressLabel: $('cx-progress-label'), progressVal: $('cx-progress-val'), bar: $('cx-bar'), barFill: $('cx-bar-fill'),
      status: $('cx-status'), results: $('cx-results'), runs: $('cx-runs'), resultsCount: $('cx-results-count')
    };

    var state = {
      alive: true,
      files: [],
      nextId: 1,
      online: null,          // null = checking, true / false
      loadingFormats: false,
      lookupError: null,
      lookupToken: 0,
      pairs: null,           // { converter: [targets] } valid for every queued file
      target: null,
      converter: null,
      pendingRecipe: null,
      query: '',
      busy: false,
      runs: 0,
      progressHideTimer: 0
    };
    var controllers = new Set();

    /* ── tiny DOM helpers ─────────────────────────────────────────── */
    function mk(tag, cls, text) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined && text !== null) node.textContent = text;
      return node;
    }
    function svgIcon(paths, size) {
      var ns = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', size || 16);
      svg.setAttribute('height', size || 16);
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.8');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      svg.innerHTML = paths;
      return svg;
    }
    var ICON_X = '<path d="M6 6l12 12M18 6L6 18"/>';
    var ICON_DL = '<path d="M12 4v11M7.5 11l4.5 4.5L16.5 11M5 19.5h14"/>';
    var ICON_OUT = '<path d="M9 5H5v14h14v-4M13 5h6v6M19 5l-8 8"/>';

    /* ── network ──────────────────────────────────────────────────── */
    function request(url, opts) {
      opts = opts || {};
      var ctrl = new AbortController();
      controllers.add(ctrl);
      var timer = 0;
      if (opts.timeout) {
        timer = setTimeout(function () { ctrl.abort(); }, opts.timeout);
      }
      var init = {
        method: opts.method || 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: ctrl.signal
      };
      if (opts.headers) init.headers = opts.headers;
      if (opts.body !== undefined) init.body = opts.body;
      if (opts.redirect) init.redirect = opts.redirect;
      return fetch(url, init).then(function (res) {
        clearTimeout(timer);
        controllers.delete(ctrl);
        return res;
      }, function (err) {
        clearTimeout(timer);
        controllers.delete(ctrl);
        throw err;
      });
    }

    function delay(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function readError(res) {
      return res.text().then(function (text) {
        var msg = '';
        try {
          var j = JSON.parse(text);
          msg = j.detail || j.message || j.error || j.title || '';
        } catch (e) {
          msg = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
        }
        throw new Error(msg || ('engine returned ' + res.status));
      });
    }

    function describeError(err) {
      var msg = (err && err.message) ? err.message : String(err || 'unknown error');
      if (err && err.name === 'AbortError') return 'the request timed out';
      if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'cannot reach the conversion engine';
      if (/engine returned 5\d\d/.test(msg)) return 'the conversion engine is not reachable';
      return msg;
    }

    function isNetworkError(err) {
      if (!err) return false;
      if (err.name === 'AbortError') return false;
      return err instanceof TypeError || /unreachable|engine returned 5\d\d|failed to fetch/i.test(err.message || '');
    }

    /* ── engine liveness ──────────────────────────────────────────── */
    function setEngine(ok) {
      state.online = ok;
      el.engine.dataset.state = ok === null ? 'checking' : ok ? 'online' : 'offline';
      el.engineState.textContent = ok === null ? 'checking' : ok ? 'online' : 'offline · retry';
      el.engine.setAttribute('aria-label', 'Engine ConvertX ' + (ok === null ? 'checking' : ok ? 'online' : 'offline, click to retry'));
    }

    function probeEngine() {
      setEngine(null);
      return request(BASE + '/healthcheck', { timeout: 5000 }).then(function (res) {
        if (!res.ok) throw new Error('status ' + res.status);
        return res.json();
      }).then(function (j) {
        var ok = !!(j && j.status === 'ok');
        setEngine(ok);
        afterEngineChange();
        return ok;
      }).catch(function () {
        if (!state.alive) return false;
        setEngine(false);
        afterEngineChange();
        return false;
      });
    }

    function afterEngineChange() {
      if (!state.alive) return;
      if (state.online && state.files.length && state.lookupError) refreshTargets();
      else { renderFormats(); updateRun(); }
    }

    /* ── format discovery ─────────────────────────────────────────── */
    function lookupExt(ext, sampleName) {
      var key = ext || '(none)';
      if (formatCache[key]) return formatCache[key];
      var p = request(BASE + '/conversions', {
        method: 'POST',
        timeout: LOOKUP_TIMEOUT_MS,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fileType: ext, fileName: sampleName })
      }).then(function (res) {
        if (!res.ok) return readError(res);
        return res.text();
      }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var select = doc.querySelector('select[name="convert_to"]');
        if (!select) throw new Error('the engine returned an unknown format list');
        var byConverter = {};
        var byTarget = {};
        list(select.querySelectorAll('option')).forEach(function (opt) {
          var val = opt.getAttribute('value') || '';
          var comma = val.lastIndexOf(',');
          if (comma < 1) return;
          var target = val.slice(0, comma);
          var conv = val.slice(comma + 1);
          if (!target || !conv) return;
          if (!byConverter[conv]) byConverter[conv] = [];
          if (byConverter[conv].indexOf(target) === -1) byConverter[conv].push(target);
          if (!byTarget[target]) byTarget[target] = [];
          if (byTarget[target].indexOf(conv) === -1) byTarget[target].push(conv);
        });
        return { byConverter: byConverter, byTarget: byTarget };
      }).catch(function (err) {
        delete formatCache[key];
        throw err;
      });
      formatCache[key] = p;
      return p;
    }

    function rankOf(arr, value, fallback) {
      var i = arr.indexOf(value);
      return i === -1 ? (fallback === undefined ? 999 : fallback) : i;
    }

    function compareTargets(a, b) {
      var ra = rankOf(POPULAR, a);
      var rb = rankOf(POPULAR, b);
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b);
    }

    function allTargets() {
      if (!state.pairs) return [];
      var seen = {};
      Object.keys(state.pairs).forEach(function (conv) {
        state.pairs[conv].forEach(function (t) { seen[t] = true; });
      });
      return Object.keys(seen).sort(compareTargets);
    }

    function convertersFor(target) {
      if (!state.pairs || !target) return [];
      return Object.keys(state.pairs).filter(function (conv) {
        return state.pairs[conv].indexOf(target) !== -1;
      }).sort(function (a, b) {
        return rankOf(CONVERTER_RANK, a) - rankOf(CONVERTER_RANK, b) || a.localeCompare(b);
      });
    }

    function preferredConverter(target, convs) {
      if (!convs || !convs.length) return null;
      return convs[0];
    }

    function defaultTarget(pairs) {
      var targets = allTargets();
      if (!targets.length) return null;
      var exts = state.files.map(function (f) { return f.ext; });
      var kinds = {};
      exts.forEach(function (e) { kinds[kindOf(e)] = true; });
      var wishes = [];
      if (kinds.image) wishes = wishes.concat(['webp', 'png', 'jpg', 'pdf', 'gif']);
      if (kinds.video) wishes = wishes.concat(['mp4', 'webm', 'gif', 'mp3']);
      if (kinds.audio) wishes = wishes.concat(['mp3', 'wav', 'flac', 'ogg', 'm4a']);
      if (kinds.doc) wishes = wishes.concat(['pdf', 'docx', 'txt', 'md', 'html']);
      if (kinds.pdf) wishes = wishes.concat(['png', 'jpg', 'txt', 'docx']);
      if (kinds.ebook) wishes = wishes.concat(['epub', 'mobi', 'azw3', 'pdf']);
      if (kinds.archive) wishes = wishes.concat(['zip']);
      if (kinds.data) wishes = wishes.concat(['csv', 'json', 'xlsx']);
      for (var i = 0; i < wishes.length; i++) {
        if (targets.indexOf(wishes[i]) !== -1) return wishes[i];
      }
      return targets[0];
    }

    function refreshTargets() {
      state.lookupToken++;
      var token = state.lookupToken;
      if (!state.files.length) {
        state.pairs = null; state.target = null; state.converter = null;
        state.lookupError = null; state.loadingFormats = false;
        state.pendingRecipe = null;
        renderTargetsState();
        return;
      }
      state.loadingFormats = true;
      state.lookupError = null;
      renderTargetsState();

      var jobs = state.files.map(function (f) { return lookupExt(f.ext, f.name); });
      Promise.allSettled(jobs).then(function (results) {
        if (!state.alive || token !== state.lookupToken) return;
        state.loadingFormats = false;
        var rejected = results.filter(function (r) { return r.status === 'rejected'; });
        if (rejected.length) {
          state.pairs = null;
          state.lookupError = describeError(rejected[0].reason);
          if (isNetworkError(rejected[0].reason)) setEngine(false);
          renderTargetsState();
          return;
        }
        var maps = results.map(function (r) { return r.value; });
        var pairs = {};
        Object.keys(maps[0].byConverter).forEach(function (conv) {
          var shared = maps[0].byConverter[conv].filter(function (t) {
            return maps.every(function (m) {
              return (m.byTarget[t] || []).indexOf(conv) !== -1;
            });
          });
          if (shared.length) pairs[conv] = shared;
        });
        state.pairs = Object.keys(pairs).length ? pairs : null;

        var available = allTargets();
        var wanted = null;
        if (state.pendingRecipe && available.indexOf(state.pendingRecipe) !== -1) {
          wanted = state.pendingRecipe;
        } else if (state.target && available.indexOf(state.target) !== -1) {
          wanted = state.target;
        }
        state.pendingRecipe = null;
        if (!wanted) wanted = defaultTarget();
        state.target = wanted || null;
        if (state.target) {
          var convs = convertersFor(state.target);
          if (!convs || convs.indexOf(state.converter) === -1) state.converter = preferredConverter(state.target, convs);
        } else {
          state.converter = null;
        }
        renderTargetsState();
      });
    }

    /* ── rendering: source ────────────────────────────────────────── */
    function renderQueue() {
      var n = state.files.length;
      var total = 0;
      state.files.forEach(function (f) { total += f.size; });
      el.intake.dataset.hasFiles = n ? '1' : '0';
      el.count.textContent = n ? (n + (n === 1 ? ' file' : ' files') + ' · ' + fmtBytes(total)) : 'no files';
      el.dropTitle.textContent = n ? 'add more files' : 'drop files here';
      el.dropHint.textContent = n ? 'drop, click or paste' : 'or click to browse · paste works too';
      el.queueFoot.hidden = !n;
      el.recipes.hidden = n > 0 || state.busy;

      el.queue.textContent = '';
      state.files.forEach(function (f) {
        var li = mk('li', 'cx-qrow');
        li.dataset.id = String(f.id);
        var kind = kindOf(f.ext);
        var badge = mk('span', 'cx-ext', extBadge(f.ext));
        badge.dataset.kind = kind;
        li.appendChild(badge);
        var main = mk('div', 'cx-qmain');
        var name = mk('span', 'cx-qname', f.name);
        name.title = f.name;
        var meta = mk('span', 'cx-qmeta', (f.ext ? f.ext + ' · ' : 'no extension · ') + fmtBytes(f.size));
        main.appendChild(name);
        main.appendChild(meta);
        li.appendChild(main);
        var rm = mk('button', 'cx-qremove');
        rm.type = 'button';
        rm.setAttribute('aria-label', 'Remove ' + f.name);
        rm.title = 'Remove';
        rm.appendChild(svgIcon(ICON_X, 14));
        rm.disabled = state.busy;
        rm.addEventListener('click', function () { removeFile(f.id); });
        li.appendChild(rm);
        el.queue.appendChild(li);
      });
    }

    function addFiles(fileList) {
      var incoming = list(fileList).filter(function (f) { return f && typeof f.name === 'string'; });
      if (!incoming.length) return;
      if (state.busy) { setStatus('wait for the current conversion to finish', 'warn'); return; }
      var added = 0;
      incoming.forEach(function (file) {
        var name = file.name;
        var existing = -1;
        for (var i = 0; i < state.files.length; i++) {
          if (state.files[i].name === name) { existing = i; break; }
        }
        if (existing !== -1) {
          var prev = state.files[existing];
          if (prev.size === file.size && prev.file.lastModified === file.lastModified) return; // same file, skip
          state.files.splice(existing, 1); // replace a different file with the same name
        }
        state.files.push({
          id: state.nextId++,
          file: file,
          name: name,
          size: file.size || 0,
          ext: extOf(name)
        });
        added++;
      });
      if (!added && !incoming.length) return;
      setStatus('');
      renderQueue();
      refreshTargets();
    }

    function removeFile(id) {
      if (state.busy) return;
      var idx = -1;
      for (var i = 0; i < state.files.length; i++) {
        if (state.files[i].id === id) { idx = i; break; }
      }
      if (idx === -1) return;
      state.files.splice(idx, 1);
      setStatus('');
      renderQueue();
      refreshTargets();
    }

    function clearQueue() {
      if (state.busy) return;
      state.files = [];
      state.query = '';
      el.search.value = '';
      setStatus('');
      renderQueue();
      refreshTargets();
    }

    function renderRecipes() {
      el.recipeGrid.textContent = '';
      RECIPES.forEach(function (recipe) {
        var b = mk('button', 'cx-recipe');
        b.type = 'button';
        var parts = recipe.label.split(' → ');
        b.appendChild(mk('span', 'cx-recipe-from', parts[0]));
        b.appendChild(mk('span', 'cx-recipe-arrow', ' → '));
        b.appendChild(mk('span', 'cx-recipe-to', parts[1]));
        b.title = 'Pick a ' + parts[0] + ' file to convert to ' + parts[1];
        b.addEventListener('click', function () { startRecipe(recipe); });
        el.recipeGrid.appendChild(b);
      });
    }

    function startRecipe(recipe) {
      if (state.busy) return;
      state.pendingRecipe = recipe.to;
      el.input.accept = recipe.accept;
      el.input.value = '';
      el.input.click();
      // if the picker is dismissed, the pending hint is simply ignored later
    }

    /* ── rendering: target ────────────────────────────────────────── */
    function renderTargetsCount() {
      var text = '';
      if (state.loadingFormats) text = 'reading formats…';
      else if (state.pairs) {
        var targets = allTargets();
        var commonCount = targets.filter(function (t) { return POPULAR.indexOf(t) !== -1; }).length;
        text = (commonCount ? commonCount + ' common · ' : '') + targets.length + (targets.length === 1 ? ' format' : ' formats');
      }
      el.targetCount.textContent = text;
    }

    function renderSelected() {
      el.targetName.textContent = state.target || '—';
      el.selected.dataset.empty = state.target ? '0' : '1';
      var sub;
      if (state.busy) sub = 'working…';
      else if (state.target) sub = 'via ' + labelFor(state.converter);
      else if (state.loadingFormats) sub = 'reading formats…';
      else if (state.lookupError) sub = 'format lookup failed';
      else if (state.files.length) sub = 'no shared format';
      else sub = 'waiting for a file';
      el.selectedSub.textContent = sub;
      el.runLabel.textContent = state.busy ? 'working…' : state.target ? 'convert to ' + state.target : 'convert';
    }

    function renderConverters() {
      el.converters.textContent = '';
      var convs = state.target ? convertersFor(state.target) : [];
      if (convs.length < 2) { el.converters.hidden = true; return; }
      el.converters.hidden = false;
      el.converters.appendChild(mk('span', 'cx-micro', 'converter'));
      var row = mk('div', 'cx-conv-row');
      convs.forEach(function (conv) {
        var b = mk('button', 'cx-conv', labelFor(conv));
        b.type = 'button';
        b.dataset.conv = conv;
        b.setAttribute('aria-pressed', conv === state.converter ? 'true' : 'false');
        if (conv === state.converter) b.classList.add('is-active');
        b.addEventListener('click', function () {
          if (state.busy || state.converter === conv) return;
          state.converter = conv;
          renderSelected();
          renderConverters();
          updateRun();
        });
        row.appendChild(b);
      });
      el.converters.appendChild(row);
    }

    function makeEmptyFormats() {
      var p = mk('p', 'cx-formats-note');
      return p;
    }

    function renderFormats() {
      el.formats.textContent = '';
      if (!state.files.length) {
        var p0 = makeEmptyFormats();
        p0.textContent = 'add a file to see every format it can become.';
        el.formats.appendChild(p0);
        return;
      }
      if (state.loadingFormats) {
        var ld = mk('div', 'cx-formats-loading');
        ld.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < 12; i++) ld.appendChild(mk('span'));
        el.formats.appendChild(ld);
        el.formats.appendChild(mk('p', 'cx-formats-caption', 'asking ConvertX what this file can become…'));
        return;
      }
      if (state.lookupError) {
        var box = mk('div', 'cx-formats-error');
        var p2 = mk('p', '', state.lookupError);
        box.appendChild(p2);
        if (state.online !== false) {
          var retry = mk('button', 'cx-link', 'try again');
          retry.type = 'button';
          retry.addEventListener('click', function () { refreshTargets(); });
          box.appendChild(retry);
        } else {
          box.appendChild(mk('p', 'cx-formats-sub', 'Start ConvertX (or point the gateway at it) and retry from the engine badge above.'));
        }
        el.formats.appendChild(box);
        return;
      }
      var targets = allTargets();
      if (!targets.length) {
        var p3 = makeEmptyFormats();
        p3.textContent = state.files.length > 1 && state.files.some(function (f) { return f.ext !== state.files[0].ext; })
          ? 'no single output format works for this mix. remove a file or convert them one type at a time.'
          : 'ConvertX has no converter for this file type.';
        el.formats.appendChild(p3);
        return;
      }

      var q = state.query.trim().toLowerCase();
      var common = targets.filter(function (t) { return POPULAR.indexOf(t) !== -1; });
      var rest = targets.filter(function (t) { return POPULAR.indexOf(t) === -1; });
      var shownCommon = common;
      var shownRest = rest;
      var searchMode = q !== '';
      if (searchMode) {
        shownCommon = common.filter(function (t) { return t.toLowerCase().indexOf(q) !== -1; });
        shownRest = rest.filter(function (t) { return t.toLowerCase().indexOf(q) !== -1; });
      } else {
        shownCommon = common.slice(0, COMMON_LIMIT);
      }
      if (!shownCommon.length && !shownRest.length) {
        var p4 = makeEmptyFormats();
        p4.textContent = 'no format matches “' + state.query.trim() + '”.';
        el.formats.appendChild(p4);
        return;
      }
      var wrap = mk('div', 'cx-format-list');
      wrap.setAttribute('role', 'listbox');
      wrap.setAttribute('aria-label', 'Output formats');

      function appendGroup(nodes) {
        var grid = mk('div', 'cx-chip-grid');
        nodes.forEach(function (t) {
          var b = mk('button', 'cx-chip' + (t === state.target ? ' is-selected' : ''), t);
          b.type = 'button';
          b.dataset.target = t;
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', t === state.target ? 'true' : 'false');
          var convs = convertersFor(t);
          b.title = convs.length > 1 ? 'via ' + convs.map(labelFor).join(', ') : 'via ' + labelFor(convs[0]);
          b.addEventListener('click', function () { chooseTarget(t); });
          grid.appendChild(b);
        });
        wrap.appendChild(grid);
      }
      appendGroup(shownCommon);
      if (!searchMode && shownRest.length) {
        if (shownCommon.length) {
          var div = mk('div', 'cx-formats-divider');
          div.appendChild(mk('span', '', 'all formats'));
          wrap.appendChild(div);
        }
        appendGroup(shownRest);
      } else if (searchMode) {
        appendGroup(shownRest);
      }
      el.formats.appendChild(wrap);
    }

    function chooseTarget(target) {
      if (state.busy || !state.pairs) return;
      if (target === state.target) return;
      var convs = convertersFor(target);
      if (!convs.length) return;
      state.target = target;
      if (convs.indexOf(state.converter) === -1) state.converter = preferredConverter(target, convs);
      renderTargetsState();
      var active = el.formats.querySelector('.cx-chip.is-selected');
      if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
    }

    function renderTargetsState() {
      renderSelected();
      renderConverters();
      renderFormats();
      renderTargetsCount();
      updateRun();
    }

    function updateRun() {
      var ready = !state.busy && state.alive && state.files.length > 0 && !!state.target && !!state.converter &&
        !state.loadingFormats && state.online !== false;
      el.run.disabled = !ready;
      el.run.setAttribute('aria-busy', state.busy ? 'true' : 'false');
      el.run.classList.toggle('is-ready', ready);
      el.runLabel.textContent = state.busy ? 'working…' : state.target ? 'convert to ' + state.target : 'convert';
    }

    /* ── status + progress ────────────────────────────────────────── */
    function setStatus(text, tone) {
      el.status.textContent = text || '';
      el.status.dataset.tone = tone || '';
    }

    function setProgress(value, max, label, ratio) {
      clearTimeout(state.progressHideTimer);
      el.progress.hidden = false;
      el.progressLabel.textContent = label || 'converting';
      if (value === null || value === undefined || ratio === null || ratio === undefined || !isFinite(ratio)) {
        el.bar.classList.add('is-indeterminate');
        el.bar.style.removeProperty('--cx-progress');
        el.bar.setAttribute('aria-valuenow', '0');
        el.bar.removeAttribute('aria-valuetext');
        el.progressVal.textContent = max ? '0 / ' + max : '…';
      } else {
        var pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
        el.bar.classList.remove('is-indeterminate');
        el.bar.style.setProperty('--cx-progress', pct + '%');
        el.bar.setAttribute('aria-valuenow', String(pct));
        el.bar.setAttribute('aria-valuetext', value + ' of ' + max + ' outputs ready');
        el.progressVal.textContent = value + ' / ' + max;
      }
    }

    function clearProgress() {
      clearTimeout(state.progressHideTimer);
      el.progress.hidden = true;
      el.bar.classList.remove('is-indeterminate', 'is-done');
      el.bar.style.removeProperty('--cx-progress');
    }

    function setBusy(busy) {
      state.busy = busy;
      el.app.classList.toggle('is-busy', busy);
      el.input.disabled = busy;
      list(el.queue.querySelectorAll('.cx-qremove')).forEach(function (b) { b.disabled = busy; });
      el.clear.disabled = busy;
      el.search.disabled = busy;
      el.recipes.hidden = busy || state.files.length > 0;
      updateRun();
    }

    /* ── running a conversion ─────────────────────────────────────── */
    function resolveHref(href) {
      if (!href) return '';
      if (/^https?:\/\//i.test(href)) return href;
      if (href.charAt(0) === '/') return BASE + href;
      return BASE + '/' + href;
    }

    function parseRow(tr) {
      var cells = tr.querySelectorAll('td');
      if (cells.length < 2) return null;
      var name = cells[0].textContent.trim();
      var status = cells[1].textContent.trim();
      if (!name) return null;
      var links = cells.length > 2 ? list(cells[2].querySelectorAll('a')) : [];
      var hrefs = links.map(function (a) { return a.getAttribute('href') || ''; }).filter(Boolean);
      var ok = /^done\b/i.test(status) && hrefs.length > 0;
      return {
        name: name,
        status: status,
        ok: ok,
        viewHref: ok ? resolveHref(hrefs[0]) : null,
        downloadHref: ok ? resolveHref(hrefs[hrefs.length - 1]) : null
      };
    }

    function parseProgress(html, expected) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var bar = doc.querySelector('progress');
      var rows = list(doc.querySelectorAll('tbody tr')).map(parseRow).filter(Boolean);
      var isComplete = !!(bar && bar.hasAttribute('value'));
      var max = bar ? Number(bar.getAttribute('max') || 0) : 0;
      if (!max) max = Math.max(expected || 0, rows.length);
      var value = isComplete ? Number(bar.getAttribute('value') || 0) : 0;
      return { complete: isComplete, value: value, max: max, rows: rows };
    }

    function pollJob(jobId, files, started) {
      var deadline = Date.now() + POLL_LIMIT_MS;
      function tick() {
        if (!state.alive || !state.busy) return Promise.resolve(null);
        if (Date.now() > deadline) return Promise.reject(new Error('the conversion is taking too long — check the ConvertX logs'));
        return request(BASE + '/progress/' + encodeURIComponent(jobId), { method: 'POST', timeout: 20000 }).then(function (res) {
          if (res.status === 404) throw new Error('the job vanished on the engine');
          if (!res.ok) return readError(res);
          return res.text();
        }).then(function (html) {
          if (html === undefined) return null;
          if (!state.alive || !state.busy) return null;
          var info = parseProgress(html, files.length);
          if (info.complete) {
            var ratio = info.max ? info.value / info.max : 1;
            setProgress(info.value, info.max, info.rows.length ? 'finishing' : 'finishing', ratio);
            return info;
          }
          var elapsed = Math.round((performance.now() - started) / 1000);
          if (info.value > 0) setProgress(info.value, info.max, 'converting', info.value / Math.max(1, info.max));
          else setProgress(null, info.max, 'converting · ' + elapsed + 's', null);
          return delay(POLL_MS).then(tick);
        });
      }
      return tick();
    }

    function archiveHref(jobId) {
      return BASE + '/archive/' + encodeURIComponent(jobId);
    }

    function buildRunArticle(ctx) {
      var art = mk('article', 'cx-job');
      art.dataset.target = ctx.target;
      var head = mk('header', 'cx-job-head');
      var title = mk('div', 'cx-job-title');
      title.appendChild(mk('span', 'cx-job-arrow', '→'));
      title.appendChild(mk('strong', 'cx-job-target', ctx.target));
      title.appendChild(mk('span', 'cx-job-via', 'via ' + labelFor(ctx.converter)));
      head.appendChild(title);
      head.appendChild(mk('span', 'cx-job-meta', 'job #' + ctx.jobId + ' · ' + fmtElapsed(ctx.elapsed)));
      art.appendChild(head);

      var okRows = ctx.rows.filter(function (r) { return r.ok; });
      var ul = mk('ul', 'cx-out-list');
      ctx.rows.forEach(function (row) {
        var li = mk('li', 'cx-out-row' + (row.ok ? '' : ' is-failed'));
        var ext = extOf(row.name);
        var badge = mk('span', 'cx-ext', extBadge(ext));
        badge.dataset.kind = kindOf(ext);
        li.appendChild(badge);
        var main = mk('div', 'cx-out-main');
        var nm = mk('span', 'cx-out-name', row.name);
        nm.title = row.name;
        main.appendChild(nm);
        main.appendChild(mk('span', 'cx-out-sub', row.ok ? 'converted' : (row.status || 'failed')));
        li.appendChild(main);
        var actions = mk('div', 'cx-out-actions');
        if (row.ok) {
          var open = mk('a', 'cx-out-btn');
          open.href = row.viewHref;
          open.target = '_blank';
          open.rel = 'noopener';
          open.title = 'Open in a new tab';
          open.appendChild(svgIcon(ICON_OUT, 14));
          open.appendChild(mk('span', '', 'open'));
          var save = mk('a', 'cx-out-btn cx-out-save');
          save.href = row.downloadHref;
          save.setAttribute('download', row.name);
          save.title = 'Download ' + row.name;
          save.appendChild(svgIcon(ICON_DL, 14));
          save.appendChild(mk('span', '', 'save'));
          actions.appendChild(open);
          actions.appendChild(save);
        } else {
          actions.appendChild(mk('span', 'cx-out-dead', 'unavailable'));
        }
        li.appendChild(actions);
        ul.appendChild(li);
      });
      art.appendChild(ul);

      var foot = mk('footer', 'cx-job-foot');
      var summary = okRows.length + ' of ' + ctx.rows.length + (ctx.rows.length === 1 ? ' file' : ' files') + ' ready';
      if (ctx.rows.length > 1 && okRows.length > 1) {
        var all = mk('a', 'cx-out-all');
        all.href = archiveHref(ctx.jobId);
        all.setAttribute('download', 'converted_files_' + ctx.jobId + '.tar');
        all.appendChild(svgIcon(ICON_DL, 14));
        all.appendChild(mk('span', '', 'download all'));
        all.appendChild(mk('span', 'cx-out-all-meta', okRows.length + ' files · .tar'));
        foot.appendChild(all);
        foot.appendChild(mk('span', 'cx-job-summary', summary));
      } else {
        foot.appendChild(mk('span', 'cx-job-summary', summary));
      }
      art.appendChild(foot);
      return { art: art, ok: okRows.length };
    }

    function finishRun(final, ctx) {
      if (!final) return;
      setBusy(false);
      var rows = final.rows || [];
      if (!rows.length) {
        clearProgress();
        setStatus('ConvertX finished without producing a file — check the server log', 'error');
        return;
      }
      ctx.rows = rows;
      var built = buildRunArticle(ctx);
      el.runs.insertBefore(built.art, el.runs.firstChild);
      state.runs++;
      el.results.hidden = false;
      el.resultsCount.textContent = state.runs + (state.runs === 1 ? ' run' : ' runs') + ' this session';
      clearProgress();
      setStatus('');
      var okCount = built.ok, total = rows.length;
      if (okCount === total) {
        setStatus('converted ' + total + (total === 1 ? ' file' : ' files') + ' in ' + fmtElapsed(ctx.elapsed), 'ok');
      } else if (okCount > 0) {
        setStatus(okCount + ' of ' + total + ' converted — ' + (total - okCount) + ' failed, see the output log', 'warn');
      } else {
        setStatus('conversion failed — ConvertX could not process this file', 'error');
      }
      // bring the fresh output into view if it landed below the fold
      var rect = el.results.getBoundingClientRect();
      if (rect.top > window.innerHeight - 120) {
        el.results.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
      }
    }

    function run() {
      if (state.busy || !state.alive) return;
      if (!state.files.length || !state.target || !state.converter) return;
      if (state.loadingFormats) return;
      if (state.online === false) {
        probeEngine().then(function (ok) { if (ok) run(); });
        return;
      }
      var files = state.files.slice();
      var target = state.target;
      var converter = state.converter;
      var started = performance.now();
      var jobId = null;
      setBusy(true);
      clearProgress();
      setStatus('');
      setProgress(null, null, 'queueing job…', null);

      request(BASE + '/', { timeout: 20000 }).then(function (res) {
        if (!res.ok) throw new Error('engine returned ' + res.status);
        return res.text();
      }).then(function () {
        if (!state.alive) return Promise.reject(new DOMException('aborted', 'AbortError'));
        var fd = new FormData();
        files.forEach(function (f) { fd.append('file', f.file, f.name); });
        setProgress(null, null, 'uploading ' + files.length + (files.length === 1 ? ' file' : ' files') + '…', null);
        return request(BASE + '/upload', { method: 'POST', body: fd, timeout: 15 * 60 * 1000 });
      }).then(function (res) {
        if (!res) return null;
        if (!res.ok) return readError(res);
        return res.json().catch(function () { return null; });
      }).then(function (up) {
        if (up === null && !state.alive) return null;
        if (up && up.message && /fail|error|not uploaded/i.test(up.message)) throw new Error(up.message);
        if (!state.alive) return Promise.reject(new DOMException('aborted', 'AbortError'));
        var body = new URLSearchParams();
        body.set('convert_to', target + ',' + converter);
        body.set('file_names', JSON.stringify(files.map(function (f) { return f.name; })));
        setProgress(null, null, 'starting ' + labelFor(converter) + '…', null);
        return request(BASE + '/convert', { method: 'POST', body: body, redirect: 'follow', timeout: 60000 });
      }).then(function (res) {
        if (!res) return null;
        if (!res.ok) return readError(res);
        var m = /\/results\/(\d+)\/?$/.exec(res.url || '');
        if (!m) {
          throw new Error('ConvertX did not accept the job — check that unauthenticated use is allowed on the engine');
        }
        jobId = m[1];
        // the redirect response body is the results page; it is already read/discarded here
        return pollJob(jobId, files, started);
      }).then(function (final) {
        if (!state.alive) return;
        if (!final) return;
        finishRun(final, { files: files, target: target, converter: converter, jobId: jobId, elapsed: performance.now() - started });
      }).catch(function (err) {
        if (!state.alive) return;
        setBusy(false);
        clearProgress();
        var msg = describeError(err);
        if (/aborted/i.test(msg)) msg = 'conversion cancelled';
        if (isNetworkError(err)) {
          setEngine(false);
          renderFormats();
        }
        setStatus(msg, 'error');
        updateRun();
      });
    }

    /* ── events ───────────────────────────────────────────────────── */
    function openPicker() {
      if (state.busy) return;
      el.input.accept = '';
      el.input.value = '';
      el.input.click();
    }

    function onDropClick(e) {
      if (e.target === el.input) return;
      openPicker();
    }
    function onDropKey(e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        openPicker();
      }
    }
    function onInputChange() {
      var files = el.input.files;
      el.input.accept = '';
      if (files && files.length) addFiles(files);
      el.input.value = '';
    }
    function isFileDrag(e) {
      var dt = e.dataTransfer;
      if (!dt) return false;
      if (dt.types) {
        for (var i = 0; i < dt.types.length; i++) {
          if (dt.types[i] === 'Files') return true;
        }
      }
      return false;
    }
    function onDragEnter(e) {
      if (!isFileDrag(e) || state.busy) return;
      el.drop.classList.add('is-drag');
    }
    function onDragOver(e) {
      if (!isFileDrag(e) || state.busy) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      el.drop.classList.add('is-drag');
    }
    function onDragLeave(e) {
      if (e.relatedTarget && el.intake.contains(e.relatedTarget)) return;
      el.drop.classList.remove('is-drag');
    }
    function onDrop(e) {
      el.drop.classList.remove('is-drag');
      if (!isFileDrag(e) || state.busy) return;
      e.preventDefault();
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) addFiles(files);
    }
    function onWindowDragOver(e) {
      if (isFileDrag(e) && state.alive) e.preventDefault();
    }
    function onWindowDrop(e) {
      // dropping outside the intake should never navigate away to the file
      if (isFileDrag(e)) e.preventDefault();
    }
    function onPaste(e) {
      if (state.busy || !state.alive) return;
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) {
        e.preventDefault();
        addFiles(files);
      }
    }
    function onClearClick() { clearQueue(); }
    function onRunClick() { run(); }
    function onEngineClick() {
      if (state.busy) return;
      if (state.online === null) return;
      probeEngine();
    }
    function onSearchInput() {
      state.query = el.search.value || '';
      renderFormats();
      el.formats.scrollTop = 0;
    }
    function onFormatsKeydown(e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var active = document.activeElement;
      if (!active || !active.classList || !active.classList.contains('cx-chip')) return;
      e.preventDefault();
      var chips = list(el.formats.querySelectorAll('.cx-chip'));
      var idx = chips.indexOf(active);
      var next = chips[idx + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) next.focus();
    }

    el.drop.addEventListener('click', onDropClick);
    el.drop.addEventListener('keydown', onDropKey);
    el.input.addEventListener('change', onInputChange);
    el.intake.addEventListener('dragenter', onDragEnter);
    el.intake.addEventListener('dragover', onDragOver);
    el.intake.addEventListener('dragleave', onDragLeave);
    el.intake.addEventListener('drop', onDrop);
    el.clear.addEventListener('click', onClearClick);
    el.run.addEventListener('click', onRunClick);
    el.engine.addEventListener('click', onEngineClick);
    el.search.addEventListener('input', onSearchInput);
    el.formats.addEventListener('keydown', onFormatsKeydown);
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('drop', onWindowDrop);
    window.addEventListener('paste', onPaste);

    renderRecipes();
    renderQueue();
    renderTargetsState();
    probeEngine();

    stop = function destroy() {
      state.alive = false;
      state.busy = false;
      clearTimeout(state.progressHideTimer);
      controllers.forEach(function (ctrl) { try { ctrl.abort(); } catch (e) {} });
      controllers.clear();
      el.drop.removeEventListener('click', onDropClick);
      el.drop.removeEventListener('keydown', onDropKey);
      el.input.removeEventListener('change', onInputChange);
      el.intake.removeEventListener('dragenter', onDragEnter);
      el.intake.removeEventListener('dragover', onDragOver);
      el.intake.removeEventListener('dragleave', onDragLeave);
      el.intake.removeEventListener('drop', onDrop);
      el.clear.removeEventListener('click', onClearClick);
      el.run.removeEventListener('click', onRunClick);
      el.engine.removeEventListener('click', onEngineClick);
      el.search.removeEventListener('input', onSearchInput);
      el.formats.removeEventListener('keydown', onFormatsKeydown);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('drop', onWindowDrop);
      window.removeEventListener('paste', onPaste);
    };
  }

  var stop = null;

  function destroy() {
    if (stop) {
      try { stop(); } catch (e) {}
      stop = null;
    }
  }

  function boot() {
    destroy();
    init();
  }

  if (window.ViyogaPage) {
    window.ViyogaPage.register('convert', { init: boot, destroy: destroy });
  } else {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  }
})();
