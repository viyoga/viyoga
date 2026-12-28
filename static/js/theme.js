(function() {
  var html = document.documentElement;
  var btn = document.getElementById('theme-btn');
  if (!btn) return;
  // The inline boot script ships the authoritative list so a cached copy of
  // this file can never reject a newly added theme.
  var VALID = (window.__THEMES__ && window.__THEMES__.length)
    ? window.__THEMES__.slice()
    : ['wisteria-volt', 'industrial', 'ultraviolet-ink', 'jungle', 'hacker', 'sapphire-volt', 'morgue', 'tropical', 'forest-floor', 'signal-red', 'ochre-night', 'fern-grotto', 'apricot-volt', 'radioactive', 'terminal-blue', 'saltflat', 'cyberpunk', 'reggae', 'signal-teal', 'opal', 'flamingo-volt', 'chlorine', 'rebellion', 'blood-moon', 'cobalt-volt', 'glacier-melt', 'silver-volt', 'tangerine-volt', 'kiln', 'arctic-blue', 'toxictar', 'pale-signal', 'firefly', 'phonk', 'bruise', 'lemon-ray', 'dubstep', 'ion-sea', 'neon-violet', 'deep-signal', 'bioluminescent', 'glitchcore', 'brine', 'violet-flare', 'toxic', 'volt-yellow', 'jade-shadow', 'ruby-dusk', 'vermilion-ink', 'stealth', 'neon-wave', 'sakura-mochi', 'bamboo-shade', 'desert', 'abyss', 'marigold', 'mothwing', 'orchid', 'vernal', 'garnet', 'hot-orchid', 'nyctrophilia', 'lemonade', 'deadchannel', 'amethyst-volt', 'amber', 'safelight', 'plum-volt', 'plasma', 'matcha', 'pulse-cyan', 'noir-rain', 'neon-depths', 'electric-ink', 'autumn', 'noir', 'wasabi', 'kemuri-hokkaido', 'mars', 'caelus', 'cryo', 'inkwell', 'pinball', 'topaz', 'reef-light', 'hazard', 'abyssal-glow', 'ultraviolet-blue', 'cathode', 'ultraviolet', 'solar-flare', 'verdigris', 'zeel', 'emerald-volt', 'neon-tokyo', 'sage-dark', 'deep-space', 'neon-rose', 'lagoon', 'chlorophyll', 'volcano', 'cyanotype', 'terminal-green', 'pulse-teal', 'ember', 'hong-kong-rain', 'scarlet-ink', 'tangelo', 'soul', 'mustard-smoke', 'tidepool', 'iris-current', 'lichen', 'black-hole', 'copper-flare', 'optic-cyan', 'mushroom', 'persimmon', 'acid-fern', 'blacklight', 'neon-moss', 'swamp', 'murata', 'mosslight', 'ocean', 'frostwire', 'slate-blue', 'violet-volt', 'metal', 'heliotrope', 'coral-reef', 'signal-flare', 'burnt-sienna', 'blood-current', 'oxblood', 'jazz-club', 'rainforest', 'laser-tag', 'sodium', 'everforest-material'];
  var DEF = 'nyctrophilia';
  var current = html.getAttribute('data-theme') || DEF;
  if (current === 'nyctophobia') {
    current = DEF;
    html.setAttribute('data-theme', current);
    try { localStorage.setItem('theme', current); } catch (e) {}
    try { sessionStorage.setItem('theme-manual', '1'); sessionStorage.setItem('theme-session', current); } catch (e) {}
  }
  if (VALID.indexOf(current) < 0) {
    current = DEF;
    html.setAttribute('data-theme', current);
    try { localStorage.setItem('theme', current); } catch (e) {}
  }

  var shuffleQueue = [];

  function refillShuffleQueue() {
    shuffleQueue = VALID.slice();
    for (var i = shuffleQueue.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = shuffleQueue[i];
      shuffleQueue[i] = shuffleQueue[j];
      shuffleQueue[j] = tmp;
    }
    // Do not immediately repeat the theme already on screen.
    if (shuffleQueue.length > 1 && shuffleQueue[0] === current) {
      var swapAt = 1 + Math.floor(Math.random() * (shuffleQueue.length - 1));
      var first = shuffleQueue[0];
      shuffleQueue[0] = shuffleQueue[swapAt];
      shuffleQueue[swapAt] = first;
    }
  }

  function nextShuffledTheme() {
    var active = html.getAttribute('data-theme') || current;
    if (VALID.indexOf(active) >= 0) current = active;
    while (shuffleQueue.length) {
      var next = shuffleQueue.shift();
      if (next !== current) return next;
    }
    refillShuffleQueue();
    return shuffleQueue.length ? shuffleQueue.shift() : current;
  }

  function describe() {
    btn.setAttribute('aria-label', 'Theme: ' + current + ' (click to switch)');
    btn.setAttribute('title', 'Theme: ' + current + ' (click to switch)');
  }

  describe();

  btn.addEventListener('click', function() {
    current = nextShuffledTheme();
    (window.__themeSwap || function (fn) { fn(); })(function () {
      html.setAttribute('data-theme', current);
      try { localStorage.setItem('theme', current); } catch (err) {}
      try { sessionStorage.setItem('theme-manual', '1'); sessionStorage.setItem('theme-session', current); } catch (err) {}
      describe();
      document.dispatchEvent(new Event('themechange'));
    });
  });
})();
