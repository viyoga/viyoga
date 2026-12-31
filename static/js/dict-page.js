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
  var VOICE_PREF_KEY = 'viyoga_dict_voice';
  var HUMAN_AUDIO_CACHE_KEY = 'viyoga_dict_human_audio';
  var WIKTIONARY_API = 'https://en.wiktionary.org/w/api.php?action=parse&format=json&origin=*&prop=text&redirects=1&page=';
  var WIKTIONARY_TIMEOUT_MS = 3000;

  /* Voices that sound robotic/glitchy (Apple's legacy Eloquence voices) or are
     novelty effects. Never offered, never picked automatically. */
  var BAD_VOICE = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Eddy|Flo|Fred|Good News|Grandma|Grandpa|Jester|Junior|Kathy|Organ|Ralph|Reed|Rocko|Sandy|Shelley|Superstar|Trinoids|Whisper|Wobble|Zarvox)(\s*\(|$)/;
  var PREFERRED_VOICES = [
    'Google US English', 'Samantha', 'Google UK English Female', 'Daniel',
    'Karen', 'Moira', 'Tessa', 'Rishi', 'Google UK English Male'
  ];
  var LANG_BONUS = {
    'en-us': 60, 'en-gb': 50, 'en-ca': 45, 'en-au': 40,
    'en-ie': 38, 'en-nz': 36, 'en-za': 30, 'en-in': 28
  };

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

  function voiceScore(v) {
    var name = v.name || '';
    var score = 0;
    /* Higher-quality downloaded voices ("Samantha (Enhanced)", Premium, Siri). */
    if (/\(Enhanced\)|\(Premium\)|Neural|Siri/i.test(name)) score += 1000;
    var idx = -1;
    for (var i = 0; i < PREFERRED_VOICES.length; i++) {
      if (name === PREFERRED_VOICES[i]) { idx = i; break; }
    }
    if (idx >= 0) score += 900 - idx * 10;
    var lang = String(v.lang || '').toLowerCase();
    score += LANG_BONUS[lang] || (lang.indexOf('en') === 0 ? 10 : 0);
    return score;
  }

  /* Pull English pronunciation recordings from a parsed Wiktionary page.
     Prefers US then UK then Lingua Libre English clips, in mp3 form. */
  function parseWiktionaryAudio(html) {
    if (!html) return '';
    var doc;
    try {
      doc = new DOMParser().parseFromString(html, 'text/html');
    } catch (e) {
      return '';
    }
    var nodes = doc.querySelectorAll('h2, source');
    var inEnglish = false;
    var urls = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.tagName === 'H2') {
        inEnglish = (el.id === 'English');
        continue;
      }
      if (!inEnglish) continue;
      var src = el.getAttribute('src') || '';
      var type = el.getAttribute('type') || '';
      if (!src) continue;
      if (!/mpeg|mp3/i.test(type) && !/\.mp3(\?|$)/i.test(src)) continue;
      if (src.indexOf('//') === 0) src = 'https:' + src;
      else if (src.charAt(0) === '/') src = 'https://en.wiktionary.org' + src;
      if (urls.indexOf(src) === -1) urls.push(src);
    }
    if (!urls.length) return '';
    var best = urls[0];
    var bestRank = -1;
    for (var j = 0; j < urls.length; j++) {
      var file;
      try { file = decodeURIComponent(urls[j]); } catch (e) { file = urls[j]; }
      file = file.toLowerCase();
      var rank = 1;
      if (file.indexOf('en-us') >= 0 || /[-_]us\./.test(file)) rank = 5;
      else if (file.indexOf('en-gb') >= 0 || file.indexOf('en-uk') >= 0 || /[-_]uk\./.test(file)) rank = 4;
      else if (file.indexOf('(eng)') >= 0) rank = 3;
      else if (/en-(au|ca|nz|ie|za|in)/.test(file)) rank = 2;
      if (rank > bestRank) { bestRank = rank; best = urls[j]; }
    }
    return best;
  }

  function controlsMarkup(word) {
    var w = escapeHTML(word);
    return '<button type="button" class="dict-audio" aria-label="play pronunciation of ' + w + '" aria-pressed="false">&#9658;</button>'
      + '<label class="dict-voice-wrap" title="pronunciation voice — auto prefers recorded human audio" hidden>'
      + '<span class="dict-voice-lbl">voice</span>'
      + '<select class="dict-voice" aria-label="pronunciation voice"><option value="auto">auto</option></select>'
      + '</label>';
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
    var voicesTimer = null;
    var suggestionsWarmed = false;

    var speech = ('speechSynthesis' in window) ? window.speechSynthesis : null;
    var canSpeak = !!(speech && typeof SpeechSynthesisUtterance !== 'undefined');

    /* ---- audio state ---- */
    // Samantha is the default voice; saved picks (including "auto") win.
    var voicePref = 'Samantha';
    try { voicePref = localStorage.getItem(VOICE_PREF_KEY) || 'Samantha'; } catch (e) { voicePref = 'Samantha'; }
    var voicesList = [];
    var playbackActive = false;
    var playToken = 0;
    var activeAudio = null;
    var activeUtterance = null;
    var humanAudioCache = {};
    var humanAudioPending = {};
    try {
      var savedAudio = JSON.parse(sessionStorage.getItem(HUMAN_AUDIO_CACHE_KEY) || '{}');
      if (savedAudio && typeof savedAudio === 'object') humanAudioCache = savedAudio;
    } catch (e) { humanAudioCache = {}; }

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

    /* ================= pronunciation ================= */

    function setVoicePref(value) {
      voicePref = value || 'auto';
      try {
        if (voicePref === 'auto') localStorage.removeItem(VOICE_PREF_KEY);
        else localStorage.setItem(VOICE_PREF_KEY, voicePref);
      } catch (e) {}
    }

    function loadVoices() {
      if (!canSpeak) { voicesList = []; syncVoiceSelect(); return; }
      var all = [];
      try { all = speech.getVoices() || []; } catch (e) { all = []; }
      var seen = {};
      var list = [];
      for (var i = 0; i < all.length; i++) {
        var v = all[i];
        if (!v || !v.lang || String(v.lang).toLowerCase().indexOf('en') !== 0) continue;
        if (BAD_VOICE.test(v.name || '')) continue;
        var id = v.voiceURI || v.name;
        if (!id || seen[id]) continue;
        seen[id] = true;
        list.push(v);
      }
      list.sort(function (a, b) {
        var diff = voiceScore(b) - voiceScore(a);
        if (diff !== 0) return diff;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
      voicesList = list;
      syncVoiceSelect();
    }

    function syncVoiceSelect() {
      var sels = output.querySelectorAll('.dict-voice');
      if (!sels.length) return;
      // Voices arrive asynchronously in some browsers; only validate the saved
      // pick once the list is actually known.
      if (voicesList.length && voicePref !== 'auto') {
        var known = false;
        for (var v = 0; v < voicesList.length; v++) {
          if (voicesList[v].voiceURI === voicePref) { known = true; break; }
        }
        if (!known) setVoicePref('auto');
      }

      for (var i = 0; i < sels.length; i++) {
        var sel = sels[i];
        sel.innerHTML = '';
        var auto = document.createElement('option');
        auto.value = 'auto';
        auto.textContent = 'auto';
        sel.appendChild(auto);
        for (var j = 0; j < voicesList.length; j++) {
          var opt = document.createElement('option');
          opt.value = voicesList[j].voiceURI;
          opt.textContent = voicesList[j].name;
          sel.appendChild(opt);
        }
        sel.value = voicePref;
        var wrap = sel.closest ? sel.closest('.dict-voice-wrap') : null;
        if (wrap) wrap.hidden = voicesList.length === 0;
      }
    }

    function defaultPlayLabel(word) {
      return word ? 'play pronunciation of ' + word : 'play pronunciation';
    }

    function setPlayButton(state) {
      var btn = output.querySelector('.dict-audio');
      if (!btn) return;
      var res = output.querySelector('.dict-result');
      var word = res ? res.getAttribute('data-word') || '' : '';
      if (state === 'idle') {
        btn.innerHTML = '&#9658;';
        btn.classList.remove('is-playing');
        btn.setAttribute('aria-label', defaultPlayLabel(word));
        btn.setAttribute('aria-pressed', 'false');
      } else if (state === 'playing') {
        btn.innerHTML = '&#9632;';
        btn.classList.add('is-playing');
        btn.setAttribute('aria-label', 'stop pronunciation');
        btn.setAttribute('aria-pressed', 'true');
      } else {
        btn.innerHTML = '&#8230;';
        btn.classList.add('is-playing');
        btn.setAttribute('aria-label', 'stop pronunciation');
        btn.setAttribute('aria-pressed', 'true');
      }
    }

    function releaseAudio() {
      if (!activeAudio) return;
      var audio = activeAudio;
      activeAudio = null;
      try {
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (e) {}
    }

    function finishPlayback() {
      playbackActive = false;
      activeUtterance = null;
      releaseAudio();
      setPlayButton('idle');
    }

    function stopPlayback() {
      playToken++;
      playbackActive = false;
      activeUtterance = null;
      releaseAudio();
      if (speech) {
        try {
          if (speech.speaking || speech.pending) speech.cancel();
        } catch (e) {}
      }
      setPlayButton('idle');
    }

    function persistHumanCache() {
      try {
        var keys = Object.keys(humanAudioCache);
        if (keys.length > 120) delete humanAudioCache[keys[0]];
        sessionStorage.setItem(HUMAN_AUDIO_CACHE_KEY, JSON.stringify(humanAudioCache));
      } catch (e) {}
    }

    function fetchHumanAudio(word) {
      var query = String(word || '').trim();
      if (!query) return Promise.resolve('');
      var ctrl = null;
      try { if (typeof AbortController !== 'undefined') ctrl = new AbortController(); } catch (e) { ctrl = null; }
      var timer = null;
      var opts = { method: 'GET', credentials: 'omit', headers: { 'Accept': 'application/json' } };
      if (ctrl) {
        opts.signal = ctrl.signal;
        timer = setTimeout(function () {
          try { ctrl.abort(); } catch (e) {}
        }, WIKTIONARY_TIMEOUT_MS);
      }
      return fetch(WIKTIONARY_API + encodeURIComponent(query), opts).then(function (res) {
        if (timer) { clearTimeout(timer); timer = null; }
        if (!res.ok) throw new Error('wiktionary ' + res.status);
        return res.json();
      }, function (err) {
        if (timer) { clearTimeout(timer); timer = null; }
        throw err;
      }).then(function (data) {
        var html = data && data.parse && data.parse.text && data.parse.text['*'];
        return parseWiktionaryAudio(html || '');
      });
    }

    // Resolves to a recording URL, or '' when none exists / the lookup fails.
    // Empty results from a successful lookup are cached; failures are retried.
    function getHumanAudio(word) {
      var key = cacheKey(word);
      if (!key) return Promise.resolve('');
      if (Object.prototype.hasOwnProperty.call(humanAudioCache, key)) {
        return Promise.resolve(humanAudioCache[key] || '');
      }
      if (humanAudioPending[key]) return humanAudioPending[key];
      var pending = fetchHumanAudio(word).then(function (url) {
        delete humanAudioPending[key];
        humanAudioCache[key] = url || '';
        persistHumanCache();
        return url || '';
      }, function () {
        delete humanAudioPending[key];
        return '';
      });
      humanAudioPending[key] = pending;
      return pending;
    }

    function currentWord() {
      var res = output.querySelector('.dict-result');
      return res ? res.getAttribute('data-word') || '' : '';
    }

    function warmHumanAudio() {
      if (voicePref !== 'auto') return;
      var word = currentWord();
      if (!word) return;
      var key = cacheKey(word);
      if (Object.prototype.hasOwnProperty.call(humanAudioCache, key)) return;
      if (humanAudioPending[key]) return;
      getHumanAudio(word);
    }

    function playHuman(url, word, token) {
      var audio = new Audio();
      audio.preload = 'auto';
      activeAudio = audio;
      var finished = false;
      var watchdog = null;

      function detach() {
        if (watchdog) { clearTimeout(watchdog); watchdog = null; }
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
      }
      function start() {
        if (finished || token !== playToken) return;
        setPlayButton('playing');
      }
      function fail() {
        if (finished) return;
        finished = true;
        detach();
        try { audio.pause(); } catch (e) {}
        if (activeAudio === audio) activeAudio = null;
        if (token !== playToken) return;
        // No usable recording: fall back to the best spoken voice.
        speakWord(word, token);
      }

      audio.onplaying = start;
      audio.onended = function () {
        if (finished) return;
        finished = true;
        detach();
        if (activeAudio === audio) activeAudio = null;
        if (token === playToken) finishPlayback();
      };
      audio.onerror = fail;
      try { audio.src = url; } catch (e) { fail(); return; }
      var playPromise = null;
      try { playPromise = audio.play(); } catch (e) { fail(); return; }
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.then(start, fail);
      }
      watchdog = setTimeout(function () {
        if (!finished && token === playToken) fail();
      }, 4500);
    }

    function getVoiceQueue() {
      if (!voicesList.length) return [null];
      if (voicePref !== 'auto') {
        var chosen = [];
        var rest = [];
        for (var i = 0; i < voicesList.length; i++) {
          if (voicesList[i].voiceURI === voicePref) chosen.push(voicesList[i]);
          else rest.push(voicesList[i]);
        }
        if (chosen.length) return chosen.concat(rest);
      }
      return voicesList.slice();
    }

    /* Speaks with the chosen voice; if a voice fails (e.g. the Google network
       voice while offline) it automatically falls through to the next natural
       voice. Never uses the robotic Eloquence voices. */
    function speakWord(word, token) {
      if (!canSpeak) {
        if (token === playToken) finishPlayback();
        return;
      }
      var voices = getVoiceQueue();
      var attemptIndex = 0;

      function attempt() {
        if (token !== playToken) return;
        if (attemptIndex >= voices.length) {
          finishPlayback();
          return;
        }
        var voice = voices[attemptIndex++];
        var utter = new SpeechSynthesisUtterance(word);
        if (voice) {
          try { utter.voice = voice; } catch (e) {}
          utter.lang = voice.lang || 'en-US';
        } else {
          utter.lang = 'en-US';
        }
        utter.rate = 0.92;
        utter.pitch = 1;
        utter.volume = 1;

        var settled = false;
        var started = false;
        var aborted = false;
        var startTimer = null;

        function clearStartTimer() {
          if (startTimer) { clearTimeout(startTimer); startTimer = null; }
        }

        utter.onstart = function () {
          if (aborted || settled || token !== playToken) return;
          started = true;
          clearStartTimer();
          setPlayButton('playing');
        };
        utter.onend = function () {
          if (aborted || settled || token !== playToken) return;
          settled = true;
          clearStartTimer();
          activeUtterance = null;
          finishPlayback();
        };
        utter.onerror = function (e) {
          if (aborted || settled || token !== playToken) return;
          settled = true;
          clearStartTimer();
          activeUtterance = null;
          var err = e && e.error;
          if (err === 'interrupted' || err === 'canceled') return;
          attempt();
        };

        activeUtterance = utter;

        // A network voice can sit silent for a moment; fall through if it
        // never starts.
        startTimer = setTimeout(function () {
          if (started || settled || aborted || token !== playToken) return;
          aborted = true;
          clearStartTimer();
          activeUtterance = null;
          try {
            if (speech.speaking || speech.pending) speech.cancel();
          } catch (e) {}
          setTimeout(attempt, 90);
        }, 3200);

        function doSpeak() {
          if (aborted || settled || token !== playToken) return;
          try {
            if (speech.paused) speech.resume();
            speech.speak(utter);
          } catch (e) {
            if (!settled) {
              settled = true;
              clearStartTimer();
              attempt();
            }
          }
        }

        // Chrome chokes if speak() is called in the same tick as cancel().
        if (speech.speaking || speech.pending) {
          try { speech.cancel(); } catch (e) {}
          setTimeout(doSpeak, 80);
        } else {
          doSpeak();
        }
      }

      attempt();
    }

    function startPlayback() {
      var word = currentWord();
      if (!word) return;
      if (playbackActive) { stopPlayback(); return; }

      playbackActive = true;
      var token = ++playToken;
      setPlayButton('busy');

      if (voicePref !== 'auto') {
        speakWord(word, token);
        return;
      }

      var key = cacheKey(word);
      if (Object.prototype.hasOwnProperty.call(humanAudioCache, key)) {
        var cached = humanAudioCache[key];
        if (cached) playHuman(cached, word, token);
        else speakWord(word, token);
        return;
      }

      getHumanAudio(word).then(function (url) {
        if (token !== playToken) return;
        if (url) playHuman(url, word, token);
        else speakWord(word, token);
      });
    }

    /* ================= rendering ================= */

    function setState(state) {
      if (playbackActive || activeAudio || activeUtterance) stopPlayback();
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

    function renderResult(entry) {
      var html = '<div class="dict-result" data-word="' + escapeHTML(entry.word) + '">';
      html += '<div class="dict-word-row">';
      html += '<span class="dict-word">' + escapeHTML(entry.word) + '</span>';
      if (entry.phonetic) html += '<span class="dict-phonetic">' + escapeHTML(entry.phonetic) + '</span>';
      html += controlsMarkup(entry.word);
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
      syncVoiceSelect();
      setPlayButton('idle');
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

      if (playbackActive || activeAudio || activeUtterance) stopPlayback();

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

    /* ================= events ================= */

    function onOutputClick(e) {
      var t = e.target;
      if (!t || !t.closest) return;

      if (t.closest('.dict-audio')) {
        startPlayback();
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

    function onOutputChange(e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('dict-voice')) {
        setVoicePref(t.value || 'auto');
        stopPlayback();
      }
    }

    function onAudioIntent(e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('.dict-audio')) warmHumanAudio();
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

    // Voice list loads asynchronously in some browsers.
    loadVoices();
    if (speech) {
      try {
        if (typeof speech.addEventListener === 'function') speech.addEventListener('voiceschanged', loadVoices);
        else speech.onvoiceschanged = loadVoices;
      } catch (e) {}
      voicesTimer = setTimeout(loadVoices, 600);
    }

    output.addEventListener('click', onOutputClick);
    output.addEventListener('change', onOutputChange);
    output.addEventListener('pointerover', onAudioIntent, { passive: true });
    output.addEventListener('touchstart', onAudioIntent, { passive: true });
    output.addEventListener('focusin', onAudioIntent);
    form.addEventListener('submit', onSubmit);
    input.addEventListener('input', onInput);
    input.addEventListener('focus', onFocus);

    // The HTML arrives pre-rendered (seed entry), so the first paint needs no
    // JS work beyond wiring the pronouncer/voices. Cached Swup visits keep the
    // last result/empty state as-is.
    var state = output.dataset.state || '';
    var current = input.value.trim();
    if (state === 'result' && output.querySelector('.dict-result')) {
      syncVoiceSelect();
      setPlayButton('idle');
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
      playToken++;
      clearTimeout(debounceTimer);
      clearTimeout(skeletonTimer);
      clearTimeout(fetchTimer);
      clearTimeout(voicesTimer);
      playbackActive = false;
      activeUtterance = null;
      releaseAudio();
      if (speech) {
        try {
          if (speech.speaking || speech.pending) speech.cancel();
        } catch (e) {}
        try {
          if (typeof speech.removeEventListener === 'function') speech.removeEventListener('voiceschanged', loadVoices);
          else if (speech.onvoiceschanged === loadVoices) speech.onvoiceschanged = null;
        } catch (e) {}
      }
      output.removeEventListener('click', onOutputClick);
      output.removeEventListener('change', onOutputChange);
      output.removeEventListener('pointerover', onAudioIntent);
      output.removeEventListener('touchstart', onAudioIntent);
      output.removeEventListener('focusin', onAudioIntent);
      form.removeEventListener('submit', onSubmit);
      input.removeEventListener('input', onInput);
      input.removeEventListener('focus', onFocus);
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
