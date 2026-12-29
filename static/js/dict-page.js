/* Dictionary page module.
   Registered through ViyogaPage so Swup swaps /dictionary/ in like a novel
   page (no reload, theme preserved), and all listeners/timers are torn down
   when navigating away. Lookups go through DTDict (precompiled dt WordNet
   shards). The default entry is baked into the HTML at build time, so the
   first paint never waits on JS or a fetch. */
(function () {
  'use strict';

  var FETCH_TIMEOUT_MS = 8000;
  var SKELETON_DELAY_MS = 140;
  var DEBOUNCE_MS = 320;
  var MAX_DEFS_PER_POS = 3;
  var MAX_SYNS = 6;
  var CACHE_KEY = 'viyoga_dt_cache';

  var jabs = [
    'nice try. did you mean to spell that correctly?',
    'that\'s not a word. try again, genius.',
    'spell check is free, you know.',
    'did you hit the keyboard with your face?',
    'not in the dictionary. shocking.',
    'maybe try English next time.',
    'i looked it up. it doesn\'t exist. just like— nevermind.',
    'you call that a word?',
    'are you sure you know how to read?',
    'that word is as real as your plans.',
    'congratulations. you invented a word nobody uses.',
    'error 404: word not found. skill issue.',
    'did you have a stroke while typing?',
    'the dictionary said "lol no".',
    'that\'s not a word. try harder.',
    'are you typing with your elbows?',
    'even autocorrect gave up on that one.',
    'i googled it. nothing. embarrassing.',
  ];

  var kaomoji = [
    '(◍•ᴗ•◍)♡ ✧*。', '(つ◉益◉)つ', '(╯°□°）╯︵ ┻━┻',
    '(⊙_⊙)', '(¬_¬)', '(￣ヘ￣)', 'ಠ_ಠ', '(；一_一)',
    '(▀̿̿Ĺ̯̿̿▀̿ ̿)', '( ͡° ͜ʖ ͡°)', '(ʘ‿ʘ)', 'ʕ•ᴥ•ʔ',
    '(ノಠ益ಠ)ノ', '︵ヽ(`Д´)ﾉ︵', '┐(\'～`;)┌',
    '(◔_◔)', '(-_-;)', '(＃￣ω￣)', '＜（－︿－）＞',
    '(◕‿◕)', '(ᗒᗨᗕ)', 'ヽ(´ー｀)ノ', '＼(◎o◎)／',
    '(＾▽＾)', 'ᕙ(▀̿̿Ĺ̯̿̿▀̿ ̿)ᕗ', '┬─┬ノ( º _ ºノ)',
    '(ಥ_ಥ)', '(◞‸◟)', '〳◔Ĺ̯◔〵', '(;´Д`)',
    '(´-ω-`)', '〜(꒪꒳꒪)〜', '(˘̩̩̩̩̩̩̩̩˘)', '(个_个)',
    'ヽ(￣д￣;)ノ', '(￣□￣;)', '∑(O_O;)', '(╯▽╰)',
  ];

  var EMPTY_ART =
    '<svg class="dict-empty-art" viewBox="0 0 220 132" aria-hidden="true">'
    + '<defs><linearGradient id="dd-empty-sky" x1="0" y1="0" x2="0" y2="1">'
    + '<stop offset="0" stop-color="currentColor" stop-opacity=".16"/>'
    + '<stop offset="1" stop-color="currentColor" stop-opacity=".02"/>'
    + '</linearGradient></defs>'
    + '<rect x="20" y="10" width="180" height="112" fill="url(#dd-empty-sky)" stroke="currentColor" stroke-opacity=".35"/>'
    + '<rect x="30" y="20" width="160" height="92" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-dasharray="4 6"/>'
    + '<rect x="66" y="30" width="72" height="66" fill="currentColor" fill-opacity=".06" stroke="currentColor" stroke-opacity=".45"/>'
    + '<path d="M78 45h48M78 55h48M78 65h30" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.5"/>'
    + '<circle cx="140" cy="82" r="13" fill="none" stroke="var(--accent)" stroke-opacity=".85" stroke-width="1.8"/>'
    + '<path d="M149 91l9 9" fill="none" stroke="var(--accent)" stroke-opacity=".85" stroke-width="1.8" stroke-linecap="round"/>'
    + '<path d="M20 10h14M20 10v14M200 10h-14M200 10v14M20 122h14M20 122v-14M200 122h-14M200 122v-14" stroke="var(--accent)" stroke-opacity=".65" stroke-width="1.5"/>'
    + '</svg>';

  var teardown = null;

  function destroy() {
    if (!teardown) return;
    var fn = teardown;
    teardown = null;
    fn();
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function cacheKey(word) {
    return String(word || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function init() {
    destroy();

    var form = document.getElementById('dict-form');
    var input = document.getElementById('dict-input');
    var output = document.getElementById('dict-output');
    if (!form || !input || !output) return;

    var alive = true;
    var requestSeq = 0;
    var debounceTimer = null;
    var skeletonTimer = null;
    var fetchTimer = null;
    var speaking = false;
    var suggestionsWarmed = false;

    var dictCache = {};
    try {
      var saved = sessionStorage.getItem(CACHE_KEY);
      if (saved) dictCache = JSON.parse(saved) || {};
    } catch (e) {}

    function saveCache(key, entry) {
      try {
        dictCache[key] = entry;
        var keys = Object.keys(dictCache);
        if (keys.length > 80) delete dictCache[keys[0]];
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(dictCache));
      } catch (e) {}
    }

    // Seed the cache with the entry baked into the HTML (instant first paint).
    var seedEl = document.getElementById('dict-seed');
    if (seedEl) {
      try {
        var seed = JSON.parse(seedEl.textContent || '');
        if (seed && seed.word && seed.entry) {
          var seedKey = cacheKey(seed.word);
          if (!dictCache[seedKey]) dictCache[seedKey] = seed.entry;
        }
      } catch (e) {}
    }

    function setState(state) {
      output.dataset.state = state;
    }

    function renderEmpty() {
      setState('empty');
      output.innerHTML = '<div class="dict-empty">' + EMPTY_ART
        + '<p class="dict-empty-title">look up a word</p>'
        + '<p class="dict-empty-hint">type above · click a synonym to follow it</p>'
        + '</div>';
    }

    function renderSkeleton() {
      setState('loading');
      output.innerHTML = '<div class="dict-skeleton" aria-hidden="true">'
        + '<div class="skeleton-line skeleton-title"></div>'
        + '<div class="skeleton-line skeleton-subtitle"></div>'
        + '<div class="skeleton-line skeleton-text"></div>'
        + '<div class="skeleton-line skeleton-text-short"></div>'
        + '</div>';
    }

    function attachAudioButton(word) {
      if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
      var row = output.querySelector('.dict-word-row');
      if (!row || row.querySelector('.dict-audio')) return;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dict-audio';
      btn.setAttribute('aria-label', 'play pronunciation of ' + word);
      btn.innerHTML = '&#9658;';
      row.appendChild(btn);
    }

    function renderResult(entry) {
      var html = '<div class="dict-result" data-word="' + escapeHTML(entry.word) + '">';
      html += '<div class="dict-word-row">';
      html += '<span class="dict-word">' + escapeHTML(entry.word) + '</span>';
      if (entry.phonetic) html += '<span class="dict-phonetic">' + escapeHTML(entry.phonetic) + '</span>';
      html += '</div>';

      for (var m = 0; m < entry.meanings.length; m++) {
        var meaning = entry.meanings[m];
        html += '<div class="dict-meaning">';
        html += '<span class="dict-pos">' + escapeHTML(meaning.partOfSpeech || '') + '</span>';

        var defs = meaning.definitions || [];
        for (var d = 0; d < Math.min(defs.length, MAX_DEFS_PER_POS); d++) {
          var def = defs[d];
          html += '<p class="dict-def">' + escapeHTML(def.definition) + '</p>';
          if (def.example) {
            html += '<p class="dict-example">“' + escapeHTML(def.example) + '”</p>';
          }
          if (def.translation) {
            html += '<p class="dict-example dict-trans">→ ' + escapeHTML(def.translation) + '</p>';
          }
        }

        if (meaning.synonyms && meaning.synonyms.length) {
          html += '<div class="dict-syns"><span class="dict-syn-lbl">SYN:</span>';
          for (var s = 0; s < Math.min(MAX_SYNS, meaning.synonyms.length); s++) {
            var syn = meaning.synonyms[s];
            html += '<button type="button" class="dict-syn-tag" data-word="' + escapeHTML(syn) + '">' + escapeHTML(syn) + '</button>';
          }
          html += '</div>';
        }

        if (meaning.antonyms && meaning.antonyms.length) {
          html += '<div class="dict-syns"><span class="dict-syn-lbl">ANT:</span>';
          for (var a = 0; a < Math.min(MAX_SYNS, meaning.antonyms.length); a++) {
            html += '<span class="dict-ant-tag">' + escapeHTML(meaning.antonyms[a]) + '</span>';
          }
          html += '</div>';
        }

        html += '</div>';
      }

      if (entry.source) {
        html += '<div class="dict-source-badge">(' + escapeHTML(entry.source) + ')</div>';
      }

      html += '</div>';
      setState('result');
      output.innerHTML = html;
      attachAudioButton(entry.word);
    }

    function mockMarkup(jab, kao, extra) {
      return '<div class="dict-mock">'
        + '<p class="dict-jab">' + escapeHTML(jab) + '</p>'
        + '<p class="dict-kao">' + escapeHTML(kao) + '</p>'
        + (extra || '')
        + '<button type="button" class="dict-retry">try again ↵</button>'
        + '</div>';
    }

    function renderNotFound() {
      var jab = jabs[Math.floor(Math.random() * jabs.length)];
      var kao = kaomoji[Math.floor(Math.random() * kaomoji.length)];
      setState('notfound');
      output.innerHTML = mockMarkup(jab, kao);
    }

    function renderError(jab, kao) {
      setState('error');
      output.innerHTML = mockMarkup(jab, kao);
    }

    function renderNotFoundWithSuggestions(word, seq) {
      if (!window.DTDict) {
        renderNotFound();
        return;
      }
      DTDict.suggest(word).then(function (fuzzy) {
        if (!alive || seq !== requestSeq) return;

        if (fuzzy && fuzzy.autoMatch) {
          input.value = fuzzy.autoMatch;
          doLookup(fuzzy.autoMatch, {
            statusHTML: '<p class="dict-status"><span class="live-dot"></span> did you mean “'
              + escapeHTML(fuzzy.autoMatch) + '”? looking that up…</p>'
          });
          return;
        }

        if (fuzzy && fuzzy.alternatives && fuzzy.alternatives.length) {
          var html = '<div class="dict-mock dict-suggest">'
            + '<p class="dict-jab">not found. did you mean:</p>'
            + '<p class="dict-chips">';
          for (var i = 0; i < fuzzy.alternatives.length; i++) {
            var alt = fuzzy.alternatives[i];
            html += '<button type="button" class="dict-chip" data-word="' + escapeHTML(alt) + '">'
              + escapeHTML(alt) + '</button>';
          }
          html += '</p><button type="button" class="dict-retry">try again ↵</button></div>';
          setState('notfound');
          output.innerHTML = html;
          return;
        }

        renderNotFound();
      }).catch(function () {
        if (!alive || seq !== requestSeq) return;
        renderNotFound();
      });
    }

    function doLookup(word, opts) {
      opts = opts || {};
      var query = String(word || '').trim().replace(/\s+/g, ' ');
      var seq = ++requestSeq;

      clearTimeout(debounceTimer);
      clearTimeout(skeletonTimer);
      clearTimeout(fetchTimer);
      debounceTimer = skeletonTimer = fetchTimer = null;

      if (!query) {
        output.removeAttribute('aria-busy');
        renderEmpty();
        return;
      }

      output.setAttribute('aria-busy', 'true');
      if (opts.statusHTML) {
        setState('loading');
        output.innerHTML = opts.statusHTML;
      } else {
        // Only flash a skeleton if the lookup isn't instant (cached shards
        // resolve in a microtask and never show it).
        skeletonTimer = setTimeout(function () {
          if (!alive || seq !== requestSeq) return;
          renderSkeleton();
        }, SKELETON_DELAY_MS);
      }

      var done = false;
      fetchTimer = setTimeout(function () {
        if (done || !alive || seq !== requestSeq) return;
        done = true;
        clearTimeout(skeletonTimer);
        renderError('that took too long. try again?', '(-_-;)');
        output.removeAttribute('aria-busy');
      }, FETCH_TIMEOUT_MS);

      var key = cacheKey(query);
      var pending;
      if (dictCache[key]) {
        pending = Promise.resolve(dictCache[key]);
      } else if (window.DTDict) {
        pending = DTDict.lookup(query).then(function (entry) {
          saveCache(key, entry);
          return entry;
        });
      } else {
        done = true;
        clearTimeout(skeletonTimer);
        clearTimeout(fetchTimer);
        renderError('dictionary\'s not answering right now. not your fault.', '(￣ヘ￣)');
        output.removeAttribute('aria-busy');
        return;
      }

      pending.then(function (entry) {
        if (done || !alive || seq !== requestSeq) return;
        done = true;
        clearTimeout(skeletonTimer);
        clearTimeout(fetchTimer);
        renderResult(entry);
      }).catch(function (err) {
        if (done || !alive || seq !== requestSeq) return;
        done = true;
        clearTimeout(skeletonTimer);
        clearTimeout(fetchTimer);
        if (err && err.notFound) {
          renderNotFoundWithSuggestions(query, seq);
        } else {
          renderError('dictionary\'s not answering right now. not your fault.', '(￣ヘ￣)');
        }
      }).then(function () {
        if (!alive || seq !== requestSeq) return;
        output.removeAttribute('aria-busy');
      });
    }

    function speakWord() {
      if (speaking) return;
      if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
      var res = output.querySelector('.dict-result');
      var btn = output.querySelector('.dict-audio');
      var word = res ? res.getAttribute('data-word') : '';
      if (!word || !btn) return;

      speaking = true;
      btn.innerHTML = '…';
      function finish() {
        speaking = false;
        btn.innerHTML = '&#9658;';
      }
      try {
        window.speechSynthesis.cancel();
        var utter = new SpeechSynthesisUtterance(word);
        utter.lang = 'en-US';
        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.speak(utter);
      } catch (e) {
        finish();
      }
    }

    function onOutputClick(e) {
      var t = e.target;
      if (!t || !t.closest) return;

      if (t.closest('.dict-audio')) {
        speakWord();
        return;
      }

      var follow = t.closest('.dict-syn-tag, .dict-chip');
      if (follow) {
        var w = follow.getAttribute('data-word');
        if (w) {
          input.value = w;
          clearTimeout(debounceTimer);
          doLookup(w);
        }
        return;
      }

      if (t.closest('.dict-retry')) {
        clearTimeout(debounceTimer);
        clearTimeout(skeletonTimer);
        clearTimeout(fetchTimer);
        requestSeq++;
        output.removeAttribute('aria-busy');
        input.value = '';
        renderEmpty();
        input.focus();
      }
    }

    function warmSuggestions() {
      if (suggestionsWarmed) return;
      suggestionsWarmed = true;
      if (window.DTDict && DTDict.prefetchSuggestions) DTDict.prefetchSuggestions();
    }

    function onInput() {
      clearTimeout(debounceTimer);
      clearTimeout(skeletonTimer);
      debounceTimer = skeletonTimer = null;
      var word = input.value.trim();

      if (!word) {
        requestSeq++;
        clearTimeout(fetchTimer);
        output.removeAttribute('aria-busy');
        renderEmpty();
        return;
      }

      warmSuggestions();
      if (window.DTDict && DTDict.prefetch) DTDict.prefetch(word);

      if (word.length < 2) {
        requestSeq++;
        clearTimeout(fetchTimer);
        output.removeAttribute('aria-busy');
        renderEmpty();
        return;
      }

      debounceTimer = setTimeout(function () {
        doLookup(word);
      }, DEBOUNCE_MS);
    }

    function onFocus() {
      warmSuggestions();
    }

    function onSubmit(e) {
      e.preventDefault();
      clearTimeout(debounceTimer);
      var word = input.value.trim();
      if (!word) {
        output.removeAttribute('aria-busy');
        renderEmpty();
        input.focus();
        return;
      }
      warmSuggestions();
      doLookup(word);
    }

    output.addEventListener('click', onOutputClick);
    form.addEventListener('submit', onSubmit);
    input.addEventListener('input', onInput);
    input.addEventListener('focus', onFocus);

    // The HTML arrives pre-rendered (seed entry), so the first paint needs no
    // JS work beyond attaching the audio control. Cached Swup visits keep the
    // last result/empty state as-is.
    var state = output.dataset.state || '';
    var current = input.value.trim();
    if (state === 'result' && output.querySelector('.dict-result')) {
      var resEl = output.querySelector('.dict-result');
      attachAudioButton(resEl.getAttribute('data-word') || current);
    } else if (state === 'empty' || state === 'notfound' || state === 'error') {
      // Restored DOM state is already complete; nothing to redraw.
    } else {
      // No state, or a snapshot caught mid-load: resolve the current input.
      if (current) doLookup(current);
      else renderEmpty();
    }

    teardown = function () {
      alive = false;
      requestSeq++;
      clearTimeout(debounceTimer);
      clearTimeout(skeletonTimer);
      clearTimeout(fetchTimer);
      output.removeEventListener('click', onOutputClick);
      form.removeEventListener('submit', onSubmit);
      input.removeEventListener('input', onInput);
      input.removeEventListener('focus', onFocus);
      if (speaking && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (e) {}
      }
      speaking = false;
    };
  }

  if (window.ViyogaPage) {
    window.ViyogaPage.register('dict-page', { init: init, destroy: destroy });
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
