(function() {
  var html = document.documentElement;
  var btn = document.getElementById('theme-btn');
  if (!btn) return;
  // The inline boot script ships the authoritative list so a cached copy of
  // this file can never reject a newly added theme.
  var VALID = (window.__THEMES__ && window.__THEMES__.length)
    ? window.__THEMES__.slice()
    : ['orchid', 'kemuri-susu', 'neon-wave', 'dubstep', 'cobalt-depth', 'coral-reef', 'neon-depths', 'reef-light', 'chartreuse', 'bamboo-shade', 'blues', 'sodium', 'chillwave', 'abyssal-glow', 'safelight', 'mustard-smoke', 'dawn', 'brass', 'deep-current', 'city-783', 'tidepool', 'blood-moon', 'vernal', 'amber', 'kiln', 'grunge', 'kemuri-nord', 'gilt', 'opal', 'atuel', 'inkwell', 'jazz-club', 'mint', 'phonk', 'pinemist', 'kemuri-koke', 'ocean', 'rebellion', 'glacier', 'bioluminescent', 'dusk', 'saltflat', 'mosslight', 'lofi', 'mushroom', 'hacker', 'pinball', 'hong-kong-rain', 'dusky', 'hilltop', 'noir', 'swamp', 'vaporwave', 'hazard', 'blacklight', 'scarlet-ink', 'terminal-blue', 'glitchcore', 'frostwire', 'lichen', 'soul', 'kemuri', 'chlorine', 'stealth', 'abyss', 'reggae', 'kemuri-lime', 'desert', 'pulse-cyan', 'nyctrophilia', 'polaroid', 'gilded', 'cathode', 'marigold', 'sage-dark', 'jade-shadow', 'noir-rain', 'signal-teal', 'arctic-blue', 'autumn', 'vhs', 'fogglass', 'signal-red', 'midnight-tide', 'verdigris', 'lemonade', 'black-hole', 'mars', 'fern-grotto', 'cream', 'creamy-forest', 'morgue', 'shinonome', 'laser-tag', 'volcano', 'topaz', 'tropical', 'cryo', 'radioactive', 'terminal-green', 'ion-sea', 'penguins', 'ash', 'macaron', 'ruby-dusk', 'solar-dust', 'monoforest', 'aqua-veil', 'kemuri-hokkaido', 'cream-autumn', 'solar-flare', 'kemuri-tsushima', 'lagoon', 'sakura', 'bluefish', 'graphite', 'mothwing', 'cyberpunk', 'ultraviolet', 'toxictar', 'industrial', 'everforest-material', 'neon-tokyo', 'toxic', 'rainforest', 'bjork', 'kemuri-rose', 'metal', 'murata', 'plasma', 'nordic', 'optic-cyan', 'wheat-dark', 'matcha', 'ochre-night', 'bubblegum', 'glacier-melt', 'matecito', 'honeyed', 'candy', 'zeel', 'kanagawa-kasumi', 'tecito', 'espresso', 'sakura-mochi', 'saffron', 'deep-space', 'cyanotype', 'old-brass', 'slate-blue', 'firefly', 'ember', 'peat', 'bruise', 'oxblood', 'shien', 'brine', 'rangoli', 'forest-floor', 'deadchannel', 'bladerunner', 'espresso-cream', 'golden-brown', 'jungle', 'caelus', 'ambient', 'sunken-gold'];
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
