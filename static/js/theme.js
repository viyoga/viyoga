(function() {
  var html = document.documentElement;
  var btn = document.getElementById('theme-btn');
  if (!btn) return;
  // The inline boot script ships the authoritative list so a cached copy of
  // this file can never reject a newly added theme.
  var VALID = (window.__THEMES__ && window.__THEMES__.length)
    ? window.__THEMES__.slice()
    : ['amber', 'zeel', 'safelight', 'tungsten', 'ocean', 'nyctrophilia', 'toxic', 'caelus', 'bruise', 'oxblood', 'verdigris', 'mothwing', 'sodium', 'cryo', 'chlorine', 'saltflat', 'toxictar', 'blacklight', 'kiln', 'orchid', 'opal', 'morgue', 'fogglass', 'rangoli', 'peat', 'plasma', 'lichen', 'deadchannel'];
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
