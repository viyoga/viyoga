(function() {
  var html = document.documentElement;
  var btn = document.getElementById('theme-btn');
  if (!btn) return;
  // The inline boot script ships the authoritative list so a cached copy of
  // this file can never reject a newly added theme.
  var VALID = (window.__THEMES__ && window.__THEMES__.length)
    ? window.__THEMES__.slice()
    : ['amber', 'zeel', 'safelight', 'tungsten', 'ocean', 'nyctrophilia', 'toxic', 'caelus', 'eink', 'gruvbox', 'everforest', 'sepia'];
  var FAMILIES = {
    glass: ['amber', 'zeel', 'safelight', 'tungsten', 'ocean', 'nyctrophilia', 'toxic', 'caelus'],
    paper: ['eink', 'gruvbox', 'everforest', 'sepia']
  };
  var DEF = 'nyctrophilia';
  var PAPER_DEF = 'eink';
  var current = html.getAttribute('data-theme') || DEF;
  if (current === 'nyctophobia') {
    current = DEF;
    html.setAttribute('data-theme', current);
    try { localStorage.setItem('theme', current); } catch (e) {}
  }
  if (VALID.indexOf(current) < 0) {
    current = DEF;
    html.setAttribute('data-theme', current);
    try { localStorage.setItem('theme', current); } catch (err) {}
  }

  var menu = document.getElementById('theme-menu');
  var menuBtns = menu ? menu.querySelectorAll('[data-theme-choice]') : [];
  var logo = document.querySelector('nav.top .logo');

  function familyOf(name) {
    return FAMILIES.paper.indexOf(name) >= 0 ? FAMILIES.paper : FAMILIES.glass;
  }
  function describe() {
    btn.setAttribute('aria-label', 'Theme: ' + current + ' (tap to cycle, triple-tap logo for e-ink)');
    btn.setAttribute('title', 'Theme: ' + current + ' — tap to cycle · triple-tap the logo for e-ink');
    for (var i = 0; i < menuBtns.length; i++) {
      menuBtns[i].setAttribute('aria-checked', menuBtns[i].dataset.themeChoice === current ? 'true' : 'false');
    }
  }
  function apply(name, announce) {
    if (name === 'nyctophobia') name = DEF;
    if (VALID.indexOf(name) < 0) name = DEF;
    (window.__themeSwap || function (fn) { fn(); })(function () {
      html.setAttribute('data-theme', name);
      try { localStorage.setItem('theme', name); } catch (err) {}
      current = name;
      describe();
      if (announce !== false) document.dispatchEvent(new Event('themechange'));
    });
  }

  describe();

  /* Tap the theme button: cycle within the active family.
     Triple-tap the logo: jump between families (glass <-> e-ink paper).
     The picker menu (hidden) still works for keyboard users via Alt+Enter
     and for chapter settings, which share data-theme-choice buttons. */
  btn.addEventListener('click', function () {
    if (menu && !menu.hidden) { closeMenu(false); return; }
    var fam = familyOf(current);
    var idx = fam.indexOf(current);
    apply(fam[(idx + 1) % fam.length]);
  });
  btn.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.altKey) {
      e.preventDefault();
      openMenu();
    }
  });

  function openMenu() {
    if (!menu) return;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    var active = menu.querySelector('[aria-checked="true"]') || menuBtns[0];
    if (active) active.focus();
  }
  function closeMenu(refocus) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus({ preventScroll: true });
  }
  for (var i = 0; i < menuBtns.length; i++) {
    (function (b) {
      b.addEventListener('click', function () {
        apply(b.dataset.themeChoice);
        closeMenu(true);
      });
    })(menuBtns[i]);
  }
  document.addEventListener('click', function (e) {
    if (menu && !menu.hidden && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
      closeMenu(false);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !menu || menu.hidden) return;
    closeMenu(true);
  });

  /* Triple-tap the logo toggles glass <-> e-ink paper. */
  if (logo) {
    var taps = 0;
    var tapTimer = null;
    logo.addEventListener('click', function (e) {
      taps++;
      if (taps === 1) {
        tapTimer = window.setTimeout(function () { taps = 0; }, 650);
      } else if (taps === 3) {
        window.clearTimeout(tapTimer);
        taps = 0;
        e.preventDefault();
        var isPaper = FAMILIES.paper.indexOf(current) >= 0;
        if (isPaper) {
          try {
            var lastGlass = localStorage.getItem('theme-glass');
            apply(FAMILIES.glass.indexOf(lastGlass) >= 0 ? lastGlass : DEF);
          } catch (err) { apply(DEF); }
        } else {
          try { localStorage.setItem('theme-glass', current); } catch (err) {}
          apply(PAPER_DEF);
        }
      }
    });
  }
})();
