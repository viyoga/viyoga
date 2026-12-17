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

  function familyOf(name) {
    return FAMILIES.paper.indexOf(name) >= 0 ? FAMILIES.paper : FAMILIES.glass;
  }
  function describe() {
    btn.setAttribute('aria-label', 'Theme: ' + current + ' (tap to cycle, hold for all themes)');
    btn.setAttribute('title', 'Theme: ' + current + ' — tap to cycle, hold for all themes');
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

  /* Tap cycles within the active family; press-and-hold opens the picker.
     No extra button — the same control, two gestures (like iOS long-press). */
  var holdTimer = null;
  var held = false;
  var HOLD_MS = 450;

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
  function startHold() {
    held = false;
    holdTimer = window.setTimeout(function () {
      held = true;
      openMenu();
    }, HOLD_MS);
  }
  function cancelHold() {
    if (holdTimer) window.clearTimeout(holdTimer);
    holdTimer = null;
  }

  btn.addEventListener('pointerdown', startHold);
  btn.addEventListener('pointerup', cancelHold);
  btn.addEventListener('pointerleave', cancelHold);
  btn.addEventListener('pointercancel', cancelHold);
  btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  btn.addEventListener('click', function (e) {
    if (held) { held = false; return; }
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
})();
