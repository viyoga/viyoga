/* Reading settings for phones.
   The site nav is hidden on chapter pages at <=768px, so the weight, size,
   typeface and colour controls live in a glass sheet here. Everything
   writes to the same storage keys the desktop buttons use and fires the same
   events the canvas layers listen for, which keeps a phone and a laptop on one
   set of preferences. */
(function() {
  var cleanup = null;

  function init() {
    var root = document.documentElement;
    var btn = document.getElementById('chapter-settings-btn');
    var panel = document.getElementById('chapter-settings');
    var scrim = document.getElementById('chapter-settings-scrim');
    if (!btn || !panel || !scrim) return null;

    var ac = new AbortController();
    var signal = ac.signal;
    var mq = window.matchMedia('(max-width: 768px)');
    var onChange = function() { if (!mq.matches) close(false); };

    var FONTS = ['maple', 'iosevka', 'pragmasevka'];
    var THEMES = (window.__THEMES__ && window.__THEMES__.length)
      ? window.__THEMES__.slice()
      : ['wisteria-volt', 'industrial', 'ultraviolet-ink', 'jungle', 'hacker', 'sapphire-volt', 'morgue', 'tropical', 'forest-floor', 'signal-red', 'fogglass', 'cobalt-depth', 'ochre-night', 'fern-grotto', 'apricot-volt', 'radioactive', 'terminal-blue', 'saltflat', 'royal-volt', 'cyberpunk', 'reggae', 'saffron', 'signal-teal', 'opal', 'flamingo-volt', 'chlorine', 'rebellion', 'blood-moon', 'cobalt-volt', 'glacier-melt', 'silver-volt', 'tangerine-volt', 'kiln', 'pinemist', 'arctic-blue', 'toxictar', 'pale-signal', 'firefly', 'phonk', 'bruise', 'lemon-ray', 'dubstep', 'ion-sea', 'neon-violet', 'deep-signal', 'bioluminescent', 'glitchcore', 'brine', 'violet-flare', 'toxic', 'volt-yellow', 'jade-shadow', 'neon-indigo', 'ruby-dusk', 'vermilion-ink', 'stealth', 'neon-wave', 'sakura-mochi', 'bamboo-shade', 'sunken-gold', 'desert', 'abyss', 'marigold', 'mothwing', 'orchid', 'vernal', 'garnet', 'hot-orchid', 'nyctrophilia', 'lemonade', 'deadchannel', 'amethyst-volt', 'amber', 'safelight', 'nordic', 'plum-volt', 'plasma', 'matcha', 'pulse-cyan', 'noir-rain', 'neon-depths', 'gilded', 'electric-ink', 'autumn', 'noir', 'wasabi', 'kemuri-hokkaido', 'mars', 'caelus', 'cryo', 'peat', 'inkwell', 'ultramarine-volt', 'pinball', 'topaz', 'reef-light', 'hazard', 'abyssal-glow', 'ultraviolet-blue', 'gilt', 'cathode', 'ultraviolet', 'solar-flare', 'verdigris', 'zeel', 'emerald-volt', 'neon-tokyo', 'solar-dust', 'magenta-volt', 'sage-dark', 'bladerunner', 'deep-space', 'neon-rose', 'chartreuse', 'lagoon', 'chlorophyll', 'aqua-veil', 'volcano', 'honeyed', 'cyanotype', 'brass', 'terminal-green', 'midnight-tide', 'pulse-teal', 'ember', 'hong-kong-rain', 'hilltop', 'scarlet-ink', 'tangelo', 'soul', 'city-783', 'mustard-smoke', 'tidepool', 'iris-current', 'lichen', 'black-hole', 'copper-flare', 'optic-cyan', 'mushroom', 'persimmon', 'acid-fern', 'blacklight', 'neon-moss', 'swamp', 'murata', 'mosslight', 'ocean', 'deep-current', 'frostwire', 'wheat-dark', 'slate-blue', 'violet-volt', 'metal', 'heliotrope', 'old-brass', 'ember-orange', 'coral-reef', 'signal-flare', 'burnt-sienna', 'blood-current', 'oxblood', 'jazz-club', 'rainforest', 'rangoli', 'dusky', 'laser-tag', 'sodium'];
    var WEIGHTS = {
      regular: { weight: '400', stroke: '0.35px' },
      medium: { weight: '400', stroke: '0.7px' },
      bold: { weight: '700', stroke: '0px' }
    };

    /* Theme buttons are built from window.__THEMES__ (179 schemes — too many
       to hand-write in the template). Swatch colours live in style.css as
       --sw-ink rules keyed by data-theme-choice. */
    var THEME_LABELS = {amber:'Amber', zeel:'Zeel', safelight:'Safelight', ocean:'Ocean Blue', nyctrophilia:'Nyctrophilia', toxic:'Toxic', caelus:'Caelus', bruise:'Bruise', oxblood:'Oxblood & Bone', verdigris:'Verdigris & Copper', mothwing:'Moth Wing', sodium:'Sodium Vapor', cryo:'Cryo Wound', chlorine:'Chlorine', saltflat:'Salt Flat Dusk', toxictar:'Toxic Tar', blacklight:'Blacklight', kiln:'Kiln', orchid:'Orchid Mint', opal:'Opal Vein', morgue:'Morgue Light', fogglass:'Fogged Glass', rangoli:'Rangoli Night', peat:'Peat Smoke', plasma:'Plasma Globe', lichen:'Lichen', deadchannel:'Dead Channel'};
    var THEME_SWATCHES = {"amber":["#000000", "#F2E3CC", "#FF8A4D"], "zeel":["#000000", "#EFE9FF", "#B38BD1"], "safelight":["#000000", "#F2D9DC", "#FF4D6A"], "ocean":["#000000", "#E6F7FF", "#38BDF8"], "nyctrophilia":["#000000", "#F6D7D4", "#EA5562"], "toxic":["#000000", "#E5EAE1", "#06F4B9"], "caelus":["#0F0F0F", "#F4DECD", "#EF934D"], "bruise":["#130C19", "#E9DCF0", "#C8DC4C"], "oxblood":["#110606", "#EADFCA", "#DCCDAA"], "verdigris":["#0B1411", "#D6E9DF", "#4DB8A0"], "mothwing":["#14110E", "#EADDC6", "#BBA37F"], "sodium":["#0F0B14", "#F3E5CC", "#FFA23A"], "cryo":["#06101A", "#E1F0FA", "#FF3D5E"], "chlorine":["#04141A", "#D6F7F5", "#52F0E0"], "saltflat":["#17121B", "#EFE3D8", "#F0A77A"], "toxictar":["#090A07", "#E2E4D0", "#B8F53A"], "blacklight":["#090514", "#ECE0FF", "#A66BFF"], "kiln":["#171412", "#EADFD0", "#DE8458"], "orchid":["#170C18", "#F8E8F2", "#FF8FD0"], "opal":["#0A0C11", "#E4EAF2", "#78E8D8"], "morgue":["#090D0D", "#E3F3EE", "#A8F0DC"], "fogglass":["#14181D", "#DFE5EA", "#98BACE"], "rangoli":["#0E0B1B", "#F3E8D8", "#F6B93B"], "peat":["#131010", "#E0D5C6", "#D79A48"], "plasma":["#06030E", "#EFE6FF", "#FF4FD8"], "lichen":["#10120E", "#DFE3D2", "#BCCAA0"], "deadchannel":["#0D0D10", "#D2D2D8", "#FF3D71"], "abyss":["#000614", "#E2E9F0", "#8593FD"], "autumn":["#15130F", "#F3E9D8", "#E8A33D"], "bioluminescent":["#00070A", "#DFEAEC", "#A586FD"], "black-hole":["#010101", "#EFE5E7", "#C47CE1"], "bladerunner":["#17031D", "#F48CE3", "#FF4FD8"], "blood-moon":["#0A0000", "#F0E5E4", "#FF53A8"], "cathode":["#000708", "#DFEAEB", "#16BB77"], "city-783":["#181A1F", "#B9BEC6", "#AD2222"], "coral-reef":["#000A0C", "#DFEAEB", "#FE4FB6"], "cyberpunk":["#0A0D14", "#D8E0FF", "#C4A82E"], "deep-space":["#000208", "#E2E9F0", "#A486FD"], "desert":["#140801", "#EEE6E0", "#F06E85"], "dubstep":["#040112", "#E7E7F0", "#AC82FF"], "dusky":["#13111A", "#E2DEEA", "#D85D7B"], "ember":["#110402", "#F0E5E2", "#FE5C8C"], "firefly":["#020300", "#E7E9E0", "#FE6A27"], "glitchcore":["#000507", "#DFEAEB", "#DF57FF"], "hacker":["#000802", "#E3EAE4", "#12BB7C"], "hazard":["#050300", "#EBE8DF", "#FD6178"], "hilltop":["#27150D", "#F2E6D8", "#F2A65A"], "hong-kong-rain":["#00080A", "#DFEAEB", "#FA4DC8"], "industrial":["#090502", "#EDE7DF", "#F9667F"], "jazz-club":["#0E0301", "#EFE6E1", "#FD8295"], "jungle":["#000B01", "#E3EAE3", "#FF6362"], "kemuri-hokkaido":["#141211", "#B19F8D", "#CBAA7F"], "lagoon":["#000B0A", "#DFEBE9", "#EA63C7"], "laser-tag":["#020202", "#EFE5E7", "#FF20F1"], "lemonade":["#0C0900", "#E9E8DF", "#FB4DC6"], "mars":["#140201", "#F0E5E2", "#F6668E"], "matcha":["#050C02", "#E4EAE2", "#F1735A"], "metal":["#020202", "#EFE5E7", "#FF5C89"], "murata":["#1A1B1C", "#CDC5BD", "#DB6D6D"], "mushroom":["#080312", "#E9E6EF", "#D06FEE"], "neon-tokyo":["#0B000F", "#ECE5ED", "#F63DEF"], "neon-wave":["#0A0A12", "#E6E6F0", "#FF2BD6"], "noir":["#171717", "#CCD0CF", "#F25623"], "noir-rain":["#02090E", "#E0EAEE", "#FE664F"], "nordic":["#272B36", "#9AA5B6", "#73899E"], "phonk":["#0A0101", "#F0E5E4", "#FF5E7E"], "pinball":["#0D0202", "#F0E5E4", "#FE47C8"], "radioactive":["#020500", "#E6E9E1", "#AAA300"], "rainforest":["#000900", "#E3EAE3", "#FE6651"], "rebellion":["#1F1819", "#F5ECE8", "#FF382E"], "reggae":["#010900", "#E4EAE2", "#FC4CC4"], "sakura-mochi":["#0B0D11", "#F0B7CA", "#F23888"], "solar-flare":["#140200", "#EFE5E2", "#FE5E86"], "soul":["#160605", "#F0E5E3", "#F97ACC"], "stealth":["#000405", "#DFEAEB", "#A88AEA"], "swamp":["#050700", "#E7E9E0", "#FA695D"], "terminal-blue":["#000412", "#E3E8F0", "#7F95FE"], "terminal-green":["#010301", "#E3EAE3", "#37BD1D"], "tropical":["#000D0D", "#DFEAEA", "#FE48C2"], "ultraviolet":["#090119", "#E9E6EF", "#C274FF"], "volcano":["#0D0000", "#F0E5E4", "#FE5C90"], "signal-red":["#120A0B", "#ECE3E5", "#F33C54"], "ruby-dusk":["#0D0609", "#F1EAEC", "#EC3E69"], "scarlet-ink":["#130907", "#EBDEDC", "#F34024"], "deep-current":["#080B0F", "#E7E9EE", "#4C7EF1"], "midnight-tide":["#07070C", "#E3E5ED", "#6578EE"], "cobalt-depth":["#0A0E14", "#E7E9EE", "#3C81F7"], "arctic-blue":["#0B1116", "#E9EEF0", "#0E8AE2"], "slate-blue":["#091015", "#E1E6ED", "#5B89BC"], "inkwell":["#0A0C15", "#E8E9EF", "#6780D3"], "mosslight":["#0E1608", "#EBEFE8", "#59982C"], "fern-grotto":["#070C08", "#E2EAE5", "#329553"], "jade-shadow":["#08120E", "#EAF2F0", "#2C9773"], "pinemist":["#091710", "#E2EAE5", "#44986E"], "chartreuse":["#0A0C06", "#EBEEE6", "#629112"], "sage-dark":["#0B1409", "#EBF1E8", "#60944F"], "vernal":["#060D07", "#E0E8E1", "#24982D"], "bamboo-shade":["#090C06", "#E8EBE4", "#649032"], "forest-floor":["#080E09", "#E0E9E2", "#3D9553"], "reef-light":["#060D0D", "#E2EBEB", "#0D929E"], "glacier-melt":["#071113", "#DEE7E9", "#1590B9"], "ion-sea":["#070D0F", "#EAEFF0", "#0B90AA"], "cyanotype":["#060C0E", "#E9EEF0", "#188FAA"], "tidepool":["#07100F", "#E3EAE9", "#1A958A"], "pulse-cyan":["#0A1416", "#E2ECEE", "#06979B"], "abyssal-glow":["#091211", "#E4EEEE", "#209591"], "frostwire":["#0A1616", "#E4ECEE", "#2995A5"], "neon-depths":["#0A1715", "#ECF2F1", "#089A86"], "aqua-veil":["#0B1512", "#EBF0EF", "#19997F"], "signal-teal":["#060E0B", "#E6F0ED", "#119674"], "brine":["#091616", "#E3EBEA", "#399696"], "optic-cyan":["#060C0D", "#E5EBED", "#058FB1"], "gilded":["#120F07", "#E9E6DE", "#A4810D"], "solar-dust":["#15170A", "#E8E9DD", "#8C9306"], "honeyed":["#101008", "#E9E9E2", "#8A8A0F"], "ochre-night":["#121107", "#EBEAE0", "#948818"], "brass":["#0E1009", "#E8E8DE", "#828C29"], "saffron":["#0E0D06", "#EDEDE2", "#958E04"], "wheat-dark":["#151109", "#EFEEE9", "#98863A"], "topaz":["#0F0F06", "#EDEDE5", "#9C840A"], "gilt":["#110F08", "#EBEAE3", "#978611"], "mustard-smoke":["#0C0C06", "#EEEDE5", "#8E8621"], "sunken-gold":["#0D0C05", "#ECEBE4", "#898818"], "old-brass":["#131308", "#EAEAE1", "#908A32"], "marigold":["#0E0D07", "#ECEBE0", "#938E06"], "tangerine-volt":["#0F0906", "#F6F4F3", "#F37233"], "persimmon":["#0C0907", "#F6F4F3", "#F76E12"], "burnt-sienna":["#100B07", "#F6F5F4", "#EF7703"], "apricot-volt":["#0D0A08", "#F6F5F3", "#E97A17"], "copper-flare":["#0D0A06", "#F7F5F3", "#DF800A"], "tangelo":["#0B0906", "#F6F5F4", "#D38614"], "ember-orange":["#0C0A07", "#F6F6F4", "#C58E05"], "ultraviolet-blue":["#030608", "#F4F5F6", "#0C9DED"], "cobalt-volt":["#030506", "#F4F5F6", "#309BEC"], "electric-ink":["#050708", "#F4F5F6", "#3C99F8"], "deep-signal":["#05070A", "#F4F5F6", "#5D94FA"], "ultramarine-volt":["#040507", "#F4F4F6", "#5794FD"], "neon-indigo":["#040608", "#F4F4F6", "#6892F7"], "royal-volt":["#040407", "#F3F4F6", "#758EFC"], "sapphire-volt":["#05060A", "#F3F3F6", "#808CFD"], "violet-volt":["#060509", "#F4F3F6", "#AB7CFD"], "ultraviolet-ink":["#050407", "#F5F3F6", "#B577FA"], "neon-violet":["#060407", "#F5F4F6", "#C372F1"], "amethyst-volt":["#08050A", "#F6F3F6", "#C970F0"], "iris-current":["#080609", "#F6F3F7", "#CE6EEE"], "violet-flare":["#09050A", "#F6F3F6", "#E458F9"], "wisteria-volt":["#0B040B", "#F6F3F6", "#F643F7"], "heliotrope":["#090309", "#F6F4F6", "#F940EF"], "plum-volt":["#0B040A", "#F6F4F6", "#F64CE3"], "magenta-volt":["#0F090D", "#F6F3F5", "#FB58C2"], "hot-orchid":["#12080D", "#F6F4F5", "#F563AE"], "neon-rose":["#11060B", "#F7F3F5", "#EF68A6"], "flamingo-volt":["#12070B", "#F6F4F4", "#F46798"], "blood-current":["#12070A", "#F7F3F4", "#F56888"], "vermilion-ink":["#0D0708", "#F6F3F4", "#F26C77"], "signal-flare":["#0B0606", "#F6F4F4", "#F46B5F"], "garnet":["#0B0707", "#F6F4F4", "#FA6752"], "acid-fern":["#0B0F06", "#F5F6F3", "#6DAA14"], "emerald-volt":["#080C06", "#F4F6F4", "#3AAF11"], "wasabi":["#070F06", "#F3F6F3", "#12B20E"], "chlorophyll":["#06110A", "#F4F6F4", "#14B247"], "neon-moss":["#07120D", "#F4F6F5", "#0AB165"], "volt-yellow":["#110F07", "#F7F6F3", "#AD9B05"], "lemon-ray":["#101109", "#F6F6F4", "#97A305"], "pale-signal":["#05080B", "#F4F5F6", "#91979E"], "silver-volt":["#06080B", "#F3F4F6", "#9397A0"], "pulse-teal":["#050C0D", "#F3F6F6", "#0CA8B5"]};
    function themeLabel(name) {
      if (THEME_LABELS[name]) return THEME_LABELS[name];
      return name.split('-').map(function(w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
    }
    var themeGroup = panel.querySelector('.cs-themes');
    if (themeGroup && !themeGroup.querySelector('[data-theme-choice]')) {
      THEMES.forEach(function(name) {
        var b = document.createElement('button');
        var label = themeLabel(name);
        b.type = 'button';
        b.dataset.themeChoice = name;
        b.setAttribute('aria-pressed', 'false');
        b.setAttribute('aria-label', label);
        b.title = label;
        var swv = THEME_SWATCHES[name];
        if (swv) { b.style.setProperty('--sw-bg', swv[0]); b.style.setProperty('--sw-fg', swv[1]); b.style.setProperty('--sw-ink', swv[2]); }
        b.innerHTML = '<i></i><span></span>';
        b.querySelector('span').textContent = label;
        themeGroup.appendChild(b);
      });
    }

    var fontBtns = panel.querySelectorAll('[data-font-choice]');
    var themeBtns = panel.querySelectorAll('[data-theme-choice]');
    var weightBtns = panel.querySelectorAll('[data-weight-choice]');
    var sizeBtns = panel.querySelectorAll('[data-size-step]');
    var sizeOut = document.getElementById('cs-size-out');
    var head = panel.querySelector('.cs-head');
    var body = panel.querySelector('.cs-body');

    function store(key, value) {
      try { localStorage.setItem(key, String(value)); } catch (e) {}
    }
    function load(key) {
      try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    /* ── Font ── */
    function paintFont(name) {
      for (var i = 0; i < fontBtns.length; i++) {
        fontBtns[i].setAttribute('aria-pressed', fontBtns[i].dataset.fontChoice === name ? 'true' : 'false');
      }
    }
    function setFont(name, announce) {
      if (FONTS.indexOf(name) < 0) name = 'iosevka';
      root.setAttribute('data-font', name);
      store('font', name);
      paintFont(name);
      if (announce) document.dispatchEvent(new Event('fontchange'));
    }

    /* ── Weight ──
       The faces ship 400 and 700 only. Regular keeps the hairline stroke the
       reading column has always used; Bold uses the real bold cut and drops
       the stroke so it does not over-thicken. */
    function paintWeight(name) {
      for (var i = 0; i < weightBtns.length; i++) {
        weightBtns[i].setAttribute('aria-pressed', weightBtns[i].dataset.weightChoice === name ? 'true' : 'false');
      }
    }
    function setWeight(name, announce) {
      if (!WEIGHTS[name]) name = 'regular';
      var face = WEIGHTS[name];
      root.style.setProperty('--read-weight', face.weight);
      root.style.setProperty('--read-stroke', face.stroke);
      store('rweight', name);
      paintWeight(name);
      if (announce) document.dispatchEvent(new Event('fontchange'));
    }

    /* ── Theme ── */
    function paintTheme(name) {
      for (var i = 0; i < themeBtns.length; i++) {
        themeBtns[i].setAttribute('aria-pressed', themeBtns[i].dataset.themeChoice === name ? 'true' : 'false');
      }
    }
    function setTheme(name, announce) {
      if (name === 'nyctophobia') name = 'nyctrophilia';
      if (THEMES.indexOf(name) < 0) name = 'nyctrophilia';
      (window.__themeSwap || function (fn) { fn(); })(function () {
        root.setAttribute('data-theme', name);
        store('theme', name);
        try { sessionStorage.setItem('theme-manual', '1'); sessionStorage.setItem('theme-session', name); } catch (e) {}
        paintTheme(name);
        syncSchemeCurrent();
        if (announce) document.dispatchEvent(new Event('themechange'));
      });
    }

    /* ── Size ──
       A stepper, not a rail: 5% steps, 48px targets, and a tabular readout.
       One CSS variable is scoped to the chapter column on phones. */
    var MIN = 85, MAX = 130, STEP = 5, DEF = 100;
    var size = parseInt(load('rsize'), 10);
    if (isNaN(size)) size = DEF;
    size = Math.min(MAX, Math.max(MIN, size));

    function paintSize() {
      root.style.setProperty('--read-scale', String(size / 100));
      if (sizeOut) sizeOut.textContent = size + '%';
      for (var i = 0; i < sizeBtns.length; i++) {
        var next = size + Number(sizeBtns[i].dataset.sizeStep);
        sizeBtns[i].disabled = next < MIN || next > MAX;
      }
    }
    function setSize(next) {
      next = Math.min(MAX, Math.max(MIN, Math.round(next / STEP) * STEP));
      if (next === size) return;
      size = next;
      store('rsize', size);
      paintSize();
    }

    /* ── Popup ── */
    function isOpen() { return panel.classList.contains('is-open'); }

    function open() {
      if (isOpen()) return;
      panel.classList.remove('is-dragging');
      panel.style.removeProperty('--cs-drag-y');
      panel.classList.add('is-open');
      scrim.classList.add('is-open');
      panel.setAttribute('aria-hidden', 'false');
      btn.setAttribute('aria-expanded', 'true');
      root.classList.add('settings-open');
      if (window.__lenis) window.__lenis.stop();
      panel.focus({ preventScroll: true });
      requestAnimationFrame(function() {
        if (isOpen()) { browseSchemes(false); panel.focus({ preventScroll: true }); }
      });
    }

    function close(returnFocus) {
      if (!isOpen()) return;
      drag = null;
      panel.classList.remove('is-dragging');
      panel.classList.remove('is-open');
      scrim.classList.remove('is-open');
      panel.setAttribute('aria-hidden', 'true');
      btn.setAttribute('aria-expanded', 'false');
      root.classList.remove('settings-open');
      panel.style.removeProperty('--cs-drag-y');
      panel.style.removeProperty('--cs-kb');
      panel.classList.remove('is-browsing');
      if (schemeSearch) schemeSearch.blur();
      if (window.__lenis) window.__lenis.start();
      if (returnFocus !== false) btn.focus({ preventScroll: true });
    }

    /* ── Sheet drag ──
       The header is always a handle. The body joins in only when it is
       scrolled to the top, so swiping the sheet down closes it without
       fighting normal scrolling. */
    var drag = null;
    var suppressClick = 0;

    function dragStart(y, x, source) {
      drag = { y: y, x: x, dy: 0, source: source, started: Date.now(), active: false };
    }

    function dragMove(y, x, ev) {
      if (!drag) return false;
      var dy = y - drag.y;
      var dx = x - drag.x;
      if (!drag.active) {
        if (dy < 8 || Math.abs(dx) > Math.abs(dy)) return false;
        drag.active = true;
        panel.classList.add('is-dragging');
      }
      if (ev && ev.cancelable) ev.preventDefault();
      panel.style.setProperty('--cs-drag-y', dy + 'px');
      drag.dy = dy;
      return true;
    }

    function dragEnd() {
      if (!drag) return;
      var wasActive = drag.active;
      var dy = drag.dy;
      var velocity = dy / Math.max(1, Date.now() - drag.started);
      drag = null;
      panel.classList.remove('is-dragging');
      if (!wasActive) return;
      suppressClick = Date.now() + 350;
      if (dy > 90 || (dy > 30 && velocity > 0.5)) {
        panel.style.setProperty('--cs-drag-y', '105%');
        window.setTimeout(function() {
          close();
          panel.style.removeProperty('--cs-drag-y');
        }, 300);
      } else {
        panel.style.setProperty('--cs-drag-y', '0px');
        window.setTimeout(function() {
          if (!drag) panel.style.removeProperty('--cs-drag-y');
        }, 300);
      }
    }

    function isInteractive(target) {
      return !!(target && target.closest && target.closest('button, a, input, [role="button"]'));
    }

    if (head) {
      head.addEventListener('pointerdown', function(e) {
        if (!isOpen() || e.button !== 0 || isInteractive(e.target)) return;
        dragStart(e.clientY, e.clientX, 'head');
        try { head.setPointerCapture(e.pointerId); } catch (err) {}
      }, { signal: signal });

      head.addEventListener('pointermove', function(e) {
        if (!drag || drag.source !== 'head') return;
        dragMove(e.clientY, e.clientX, e);
      }, { signal: signal });

      head.addEventListener('pointerup', function(e) {
        if (!drag || drag.source !== 'head') return;
        dragEnd();
        try { head.releasePointerCapture(e.pointerId); } catch (err) {}
      }, { signal: signal });

      head.addEventListener('pointercancel', function() {
        if (!drag || drag.source !== 'head') return;
        dragEnd();
      }, { signal: signal });
    }

    if (body) {
      body.addEventListener('touchstart', function(e) {
        if (!isOpen() || e.touches.length !== 1 || body.scrollTop > 0 || isInteractive(e.target)) return;
        dragStart(e.touches[0].clientY, e.touches[0].clientX, 'body');
      }, { passive: true, signal: signal });

      body.addEventListener('touchmove', function(e) {
        if (!drag || drag.source !== 'body' || e.touches.length !== 1) return;
        var y = e.touches[0].clientY;
        if (body.scrollTop > 0 || y < drag.y - 8) { drag = null; return; }
        dragMove(y, e.touches[0].clientX, e);
      }, { passive: false, signal: signal });

      body.addEventListener('touchend', function() {
        if (!drag || drag.source !== 'body') return;
        dragEnd();
      }, { passive: true, signal: signal });

      body.addEventListener('touchcancel', function() {
        if (!drag || drag.source !== 'body') return;
        dragEnd();
      }, { passive: true, signal: signal });
    }

    panel.addEventListener('click', function(e) {
      if (Date.now() < suppressClick) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, { capture: true, signal: signal });

    setFont(root.getAttribute('data-font') || load('font') || 'iosevka', false);
    setTheme(root.getAttribute('data-theme') || load('theme') || 'nyctrophilia', false);
    setWeight(load('rweight') || 'regular', false);
    paintSize();

    /* Scheme browse view + current-theme preview (panel redesign v2).
       Main view stays roomy; themes live in their own browse view with a
       search field and tall preview cards. The whole sheet body scrolls
       (no nested scroller), so drag-to-close works from the body top. */
    var schemeList = panel.querySelector('.cs-themes');
    var schemeSearch = panel.querySelector('.cs-search');
    var schemeCurrent = panel.querySelector('.cs-current');
    var schemeBack = panel.querySelector('.cs-back');
    var schemeJump = panel.querySelector('.cs-jump');
    var schemeCount = panel.querySelector('.cs-count');
    var schemeBody = panel.querySelector('.cs-body');
    var schemeTitle = panel.querySelector('.cs-title');
    function schemeNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
    function activeSchemeBtn() { return schemeList ? schemeList.querySelector('[aria-pressed="true"]') : null; }
    function syncSchemeCurrent() {
      if (!schemeCurrent || !schemeList) return;
      var b = activeSchemeBtn();
      var strong = schemeCurrent.querySelector('strong');
      if (strong) strong.textContent = b ? (b.getAttribute('aria-label') || b.dataset.themeChoice) : 'Choose a scheme';
      if (!b) return;
      var css = getComputedStyle(b);
      ['--sw-bg', '--sw-fg', '--sw-ink'].forEach(function(v) { schemeCurrent.style.setProperty(v, css.getPropertyValue(v)); });
    }
    function filterSchemes() {
      if (!schemeSearch || !schemeList) return;
      var q = schemeNorm(schemeSearch.value);
      var hits = 0;
      for (var i = 0; i < schemeList.children.length; i++) {
        var b = schemeList.children[i];
        b.hidden = !!q && schemeNorm((b.getAttribute('aria-label') || '') + ' ' + b.dataset.themeChoice).indexOf(q) < 0;
        if (!b.hidden) hits++;
      }
      if (schemeCount) schemeCount.textContent = !q ? hits + ' schemes, scroll for more' : (hits ? hits + ' of ' + schemeList.children.length + ' match' : 'No match. Try a shorter name.');
    }
    function revealScheme() {
      var b = activeSchemeBtn();
      if (b && schemeBody) schemeBody.scrollTop += b.getBoundingClientRect().top - schemeBody.getBoundingClientRect().top - schemeBody.clientHeight / 2;
    }
    function browseSchemes(on) {
      panel.classList.toggle('is-browsing', !!on);
      if (schemeTitle) schemeTitle.textContent = on ? 'Color scheme' : 'Customize';
      if (schemeSearch) { schemeSearch.value = ''; schemeSearch.blur(); }
      filterSchemes();
      if (schemeBody) schemeBody.scrollTop = 0;
      panel.style.removeProperty('--cs-kb');
    }
    if (schemeCurrent) schemeCurrent.addEventListener('click', function() { browseSchemes(true); revealScheme(); if (schemeBack) schemeBack.focus({ preventScroll: true }); }, { signal: signal });
    if (schemeBack) schemeBack.addEventListener('click', function() { browseSchemes(false); schemeCurrent.focus({ preventScroll: true }); if (schemeCurrent.scrollIntoView) schemeCurrent.scrollIntoView({ block: 'nearest' }); }, { signal: signal });
    if (schemeBack) ['pointerdown', 'touchstart'].forEach(function(type) { schemeBack.addEventListener(type, function(e) { e.stopPropagation(); }, { passive: true, signal: signal }); });
    if (schemeJump) schemeJump.addEventListener('click', function() { if (schemeSearch) schemeSearch.value = ''; filterSchemes(); revealScheme(); }, { signal: signal });
    if (schemeSearch) schemeSearch.addEventListener('input', function() { filterSchemes(); if (schemeBody) schemeBody.scrollTop = 0; }, { signal: signal });
    if (schemeSearch) schemeSearch.addEventListener('keydown', function(e) { if (e.key === 'Enter') schemeSearch.blur(); }, { signal: signal });
    var vv = window.visualViewport;
    function liftSheet() {
      var kb = (schemeSearch && document.activeElement === schemeSearch && vv) ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
      panel.style.setProperty('--cs-kb', kb + 'px');
    }
    if (vv) {
      vv.addEventListener('resize', liftSheet, { signal: signal });
      vv.addEventListener('scroll', liftSheet, { signal: signal });
    }
    if (schemeSearch) schemeSearch.addEventListener('blur', liftSheet, { signal: signal });
    syncSchemeCurrent();
    filterSchemes();

    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (isOpen()) close(); else open();
    }, { signal: signal });

    scrim.addEventListener('click', function() { close(); }, { signal: signal });

    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && isOpen()) {
        close();
      }
    }, { signal: signal });

    panel.addEventListener('keydown', function(e) {
      if (e.key !== 'Tab' || !isOpen()) return;
      var focusable = panel.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])');
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }, { signal: signal });

    for (var i = 0; i < weightBtns.length; i++) {
      weightBtns[i].addEventListener('click', function() {
        setWeight(this.dataset.weightChoice, true);
      }, { signal: signal });
    }
    for (var j = 0; j < sizeBtns.length; j++) {
      sizeBtns[j].addEventListener('click', function() {
        setSize(size + Number(this.dataset.sizeStep));
      }, { signal: signal });
    }
    for (var k = 0; k < fontBtns.length; k++) {
      fontBtns[k].addEventListener('click', function() {
        setFont(this.dataset.fontChoice, true);
      }, { signal: signal });
    }
    for (var l = 0; l < themeBtns.length; l++) {
      themeBtns[l].addEventListener('click', function() {
        setTheme(this.dataset.themeChoice, true);
      }, { signal: signal });
    }
    window.addEventListener('pagehide', function() { close(false); }, { signal: signal });

    // Desktop never shows the popup; if a resize crosses the breakpoint with it
    // open, drop the state so the hidden markup cannot trap focus.
    if (mq.addEventListener) mq.addEventListener('change', onChange, { signal: signal });
    else if (mq.addListener) mq.addListener(onChange);

    return function destroy() {
      close(false);
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else if (mq.removeListener) mq.removeListener('change', onChange);
      root.classList.remove('settings-open');
      ac.abort();
    };
  }

  function start() {
    stop();
    cleanup = init();
  }

  function stop() {
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
  }

  if (window.ViyogaPage) {
    window.ViyogaPage.register('chapter-settings', { init: start, destroy: stop });
  } else {
    start();
  }
})();
