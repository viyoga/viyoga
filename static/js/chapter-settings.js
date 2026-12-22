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
      : ['amber', 'zeel', 'safelight', 'ocean', 'nyctrophilia', 'toxic', 'caelus', 'bruise', 'oxblood', 'verdigris', 'mothwing', 'sodium', 'cryo', 'chlorine', 'saltflat', 'toxictar', 'blacklight', 'kiln', 'orchid', 'opal', 'morgue', 'fogglass', 'rangoli', 'peat', 'plasma', 'lichen', 'deadchannel', '8-bit', 'abyss', 'acid-house', 'amber-crt', 'ambient', 'arcade', 'arcade-carpet', 'ash', 'atuel', 'aurora', 'autumn', 'berlin-club', 'bioluminescent', 'bjork', 'bjork-material', 'black-hole', 'bladerunner', 'blood-moon', 'bluefish', 'blues', 'bubblegum', 'cafecito', 'candy', 'cathode', 'chillwave', 'chiptune', 'city-783', 'coral-reef', 'cotton-candy', 'cream', 'cream-autumn', 'creamy-forest', 'crimson-blood', 'cyberpunk', 'darkwave', 'dawn', 'deep-space', 'desert', 'dim', 'disco', 'dreampop', 'drum-and-bass', 'dubstep', 'dusk', 'dusky', 'echo', 'ember', 'espresso', 'espresso-cream', 'everforest-material', 'evergreen', 'evie', 'firefly', 'flare', 'funk', 'galaxy', 'glacier', 'glitchcore', 'golden-brown', 'goth', 'grape', 'grime', 'grunge', 'gruvbox-material', 'hacker', 'hazard', 'herons', 'hilltop', 'hong-kong-rain', 'house', 'hyperpop', 'industrial', 'jazz-club', 'jellyfish', 'jungle', 'just-gruvbox', 'kanagawa-kasumi', 'kemuri', 'kemuri-hokkaido', 'kemuri-koke', 'kemuri-lime', 'kemuri-nord', 'kemuri-rose', 'kemuri-rust', 'kemuri-susu', 'kemuri-tsushima', 'lagoon', 'laser-tag', 'last-call', 'lemonade', 'lofi', 'macaron', 'mainframe', 'mars', 'matcha', 'matecito', 'metal', 'miami-night', 'midnight', 'mint', 'monoforest', 'murata', 'mushroom', 'nebula', 'neon-tokyo', 'neon-vegas', 'neon-wave', 'noir', 'noir-rain', 'nordic', 'outrun', 'penguins', 'penguins-material', 'phonk', 'pinball', 'pink-crimson', 'plasma-arc', 'poison', 'polaroid', 'punk', 'racing', 'radioactive', 'rainforest', 'rebellion', 'reggae', 'retrowave', 'rose-pine', 'sakura', 'sakura-mochi', 'shien', 'shinonome', 'shoegaze', 'solar-flare', 'soul', 'stealth', 'supernova', 'swamp', 'synthwave', 'techno', 'tecito', 'terminal-blue', 'terminal-green', 'trance', 'trap', 'tropical', 'tundra', 'ultraviolet', 'vaporwave', 'vhs', 'volcano', 'watermelon', 'xavier'];
    var WEIGHTS = {
      regular: { weight: '400', stroke: '0.35px' },
      medium: { weight: '400', stroke: '0.7px' },
      bold: { weight: '700', stroke: '0px' }
    };

    /* Theme buttons are built from window.__THEMES__ (179 schemes — too many
       to hand-write in the template). Swatch colours live in style.css as
       --sw-ink rules keyed by data-theme-choice. */
    var THEME_LABELS = {amber:'Amber', zeel:'Zeel', safelight:'Safelight', ocean:'Ocean Blue', nyctrophilia:'Nyctrophilia', toxic:'Toxic', caelus:'Caelus', bruise:'Bruise', oxblood:'Oxblood & Bone', verdigris:'Verdigris & Copper', mothwing:'Moth Wing', sodium:'Sodium Vapor', cryo:'Cryo Wound', chlorine:'Chlorine', saltflat:'Salt Flat Dusk', toxictar:'Toxic Tar', blacklight:'Blacklight', kiln:'Kiln', orchid:'Orchid Mint', opal:'Opal Vein', morgue:'Morgue Light', fogglass:'Fogged Glass', rangoli:'Rangoli Night', peat:'Peat Smoke', plasma:'Plasma Globe', lichen:'Lichen', deadchannel:'Dead Channel'};
    var THEME_SWATCHES = {"amber":["#000000", "#F2E3CC", "#FF8A4D"], "zeel":["#000000", "#EFE9FF", "#B38BD1"], "safelight":["#000000", "#F2D9DC", "#FF4D6A"], "ocean":["#000000", "#E6F7FF", "#38BDF8"], "nyctrophilia":["#000000", "#F6D7D4", "#EA5562"], "toxic":["#000000", "#E5EAE1", "#06F4B9"], "caelus":["#0F0F0F", "#F4DECD", "#EF934D"], "bruise":["#130C19", "#E9DCF0", "#C8DC4C"], "oxblood":["#110606", "#EADFCA", "#DCCDAA"], "verdigris":["#0B1411", "#D6E9DF", "#4DB8A0"], "mothwing":["#14110E", "#EADDC6", "#BBA37F"], "sodium":["#0F0B14", "#F3E5CC", "#FFA23A"], "cryo":["#06101A", "#E1F0FA", "#FF3D5E"], "chlorine":["#04141A", "#D6F7F5", "#52F0E0"], "saltflat":["#17121B", "#EFE3D8", "#F0A77A"], "toxictar":["#090A07", "#E2E4D0", "#B8F53A"], "blacklight":["#090514", "#ECE0FF", "#A66BFF"], "kiln":["#171412", "#EADFD0", "#DE8458"], "orchid":["#170C18", "#F8E8F2", "#FF8FD0"], "opal":["#0A0C11", "#E4EAF2", "#78E8D8"], "morgue":["#090D0D", "#E3F3EE", "#A8F0DC"], "fogglass":["#14181D", "#DFE5EA", "#98BACE"], "rangoli":["#0E0B1B", "#F3E8D8", "#F6B93B"], "peat":["#131010", "#E0D5C6", "#D79A48"], "plasma":["#06030E", "#EFE6FF", "#FF4FD8"], "lichen":["#10120E", "#DFE3D2", "#BCCAA0"], "deadchannel":["#0D0D10", "#D2D2D8", "#FF3D71"], "8-bit":["#040404", "#EFE5E7", "#FE39DC"], "abyss":["#000614", "#E2E9F0", "#8593FD"], "acid-house":["#060600", "#E8E9E0", "#F73CED"], "amber-crt":["#0E0501", "#EEE6E0", "#F17634"], "ambient":["#0B181C", "#E0EAED", "#C6B2EA"], "arcade":["#030303", "#EFE5E7", "#FE32E3"], "arcade-carpet":["#020113", "#E6E7F0", "#FE2FE7"], "ash":["#171A1C", "#D5DADB", "#A0B2BC"], "atuel":["#0A1126", "#E1E7F5", "#99B6F2"], "aurora":["#000506", "#DFEAEA", "#B77BFE"], "autumn":["#15130F", "#F3E9D8", "#E8A33D"], "berlin-club":["#020202", "#EFE5E7", "#E25BF1"], "bioluminescent":["#00070A", "#DFEAEC", "#A586FD"], "bjork":["#181410", "#E6D8C3", "#A68866"], "bjork-material":["#181410", "#F5EFE5", "#A68866"], "black-hole":["#010101", "#EFE5E7", "#C47CE1"], "bladerunner":["#17031D", "#F48CE3", "#FF4FD8"], "blood-moon":["#0A0000", "#F0E5E4", "#FF53A8"], "bluefish":["#0C1318", "#D2DEE3", "#68B5C2"], "blues":["#010919", "#E3E8F0", "#998BFF"], "bubblegum":["#1B0412", "#EEE5EA", "#FB8FF6"], "cafecito":["#2C2B2B", "#E6DFD6", "#9C5D33"], "candy":["#1C0712", "#EFE5E9", "#FF93E1"], "cathode":["#000708", "#DFEAEB", "#16BB77"], "chillwave":["#01151B", "#E0EAED", "#D68FE4"], "chiptune":["#030819", "#E4E8F0", "#FC29F3"], "city-783":["#181A1F", "#B9BEC6", "#AD2222"], "coral-reef":["#000A0C", "#DFEAEB", "#FE4FB6"], "cotton-candy":["#191125", "#E9E6EF", "#E1A4ED"], "cream":["#161311", "#E6DFD3", "#A2B574"], "cream-autumn":["#161311", "#DCD8CD", "#E5C799"], "creamy-forest":["#1C1E1A", "#F4F6EB", "#A2B08D"], "crimson-blood":["#1A1214", "#F4EBE0", "#E02030"], "cyberpunk":["#0A0D14", "#D8E0FF", "#C4A82E"], "darkwave":["#04020B", "#E9E6EF", "#C773F7"], "dawn":["#200E0E", "#F0E5E4", "#FE98CA"], "deep-space":["#000208", "#E2E9F0", "#A486FD"], "desert":["#140801", "#EEE6E0", "#F06E85"], "dim":["#30272B", "#BCB8BA", "#D8A657"], "disco":["#110110", "#EDE5EC", "#FF3CD7"], "dreampop":["#131423", "#E6E7F0", "#CDACF8"], "drum-and-bass":["#000702", "#E1EAE5", "#B77BFE"], "dubstep":["#040112", "#E7E7F0", "#AC82FF"], "dusk":["#0E0821", "#E7E7F0", "#C98FFF"], "dusky":["#13111A", "#E2DEEA", "#D85D7B"], "echo":["#30272B", "#BCB8BA", "#F38B58"], "ember":["#110402", "#F0E5E2", "#FE5C8C"], "espresso":["#0B0402", "#EFE6E1", "#DF7E81"], "espresso-cream":["#1A120B", "#EDE0D4", "#E29578"], "everforest-material":["#161616", "#D3C6AA", "#A7C080"], "evergreen":["#101913", "#A1AF9C", "#4A9A68"], "evie":["#121110", "#E2D1C1", "#D4AB7B"], "firefly":["#020300", "#E7E9E0", "#FE6A27"], "flare":["#2F2A2A", "#C9C8C8", "#EE9142"], "funk":["#150400", "#EFE6E1", "#EE54DE"], "galaxy":["#010111", "#E5E8F0", "#CE6AFC"], "glacier":["#010F18", "#E0EAEE", "#98BFFE"], "glitchcore":["#000507", "#DFEAEB", "#DF57FF"], "golden-brown":["#0F0B05", "#C3A983", "#C3A983"], "goth":["#060108", "#ECE5ED", "#DC6ADF"], "grape":["#090215", "#E9E6EF", "#B27EFE"], "grime":["#02060A", "#E1E9EF", "#DB64ED"], "grunge":["#0D0802", "#ECE7DF", "#FE838C"], "gruvbox-material":["#282828", "#DDC7A1", "#A9B665"], "hacker":["#000802", "#E3EAE4", "#12BB7C"], "hazard":["#050300", "#EBE8DF", "#FD6178"], "herons":["#3C3434", "#D0C8C6", "#C4DC4F"], "hilltop":["#27150D", "#F2E6D8", "#F2A65A"], "hong-kong-rain":["#00080A", "#DFEAEB", "#FA4DC8"], "house":["#110402", "#F0E5E3", "#F451D3"], "hyperpop":["#150114", "#EDE5EC", "#E949FF"], "industrial":["#090502", "#EDE7DF", "#F9667F"], "jazz-club":["#0E0301", "#EFE6E1", "#FD8295"], "jellyfish":["#00040E", "#E1E9EF", "#D06AFA"], "jungle":["#000B01", "#E3EAE3", "#FF6362"], "just-gruvbox":["#282828", "#DDC7A1", "#7DAEA3"], "kanagawa-kasumi":["#1A2026", "#D9D1BA", "#D9A78B"], "kemuri":["#242120", "#E5DEC9", "#CB9168"], "kemuri-hokkaido":["#141211", "#B19F8D", "#CBAA7F"], "kemuri-koke":["#242120", "#E5DEC9", "#8BA37E"], "kemuri-lime":["#23221A", "#F3F3F2", "#C1B98B"], "kemuri-nord":["#1A1D23", "#F2F2F3", "#869EC6"], "kemuri-rose":["#1B1A23", "#F2F2F3", "#918BC1"], "kemuri-rust":["#231F1A", "#F3F2F2", "#C1A88B"], "kemuri-susu":["#1E1D1B", "#F0EDE6", "#CABAAA"], "kemuri-tsushima":["#231C1A", "#F3F2F2", "#C1988B"], "lagoon":["#000B0A", "#DFEBE9", "#EA63C7"], "laser-tag":["#020202", "#EFE5E7", "#FF20F1"], "last-call":["#0B1D20", "#94B3B5", "#00C6C2"], "lemonade":["#0C0900", "#E9E8DF", "#FB4DC6"], "lofi":["#1F160F", "#EEE6E0", "#D496C9"], "macaron":["#18181A", "#D4D4D4", "#E5B4E2"], "mainframe":["#000408", "#E1E9EF", "#B87BFD"], "mars":["#140201", "#F0E5E2", "#F6668E"], "matcha":["#050C02", "#E4EAE2", "#F1735A"], "matecito":["#1E2320", "#D3CDC3", "#8DA383"], "metal":["#020202", "#EFE5E7", "#FF5C89"], "miami-night":["#0B0113", "#EAE6EE", "#EC4DF0"], "midnight":["#010210", "#E4E8F0", "#AF80FD"], "mint":["#000D06", "#E1EBE6", "#D676CB"], "monoforest":["#141615", "#D8DAD8", "#AEB2AF"], "murata":["#1A1B1C", "#CDC5BD", "#DB6D6D"], "mushroom":["#080312", "#E9E6EF", "#D06FEE"], "nebula":["#040112", "#E7E7F0", "#B77BFE"], "neon-tokyo":["#0B000F", "#ECE5ED", "#F63DEF"], "neon-vegas":["#0A0006", "#EEE5EA", "#FE26EF"], "neon-wave":["#0A0A12", "#E6E6F0", "#FF2BD6"], "noir":["#171717", "#CCD0CF", "#F25623"], "noir-rain":["#02090E", "#E0EAEE", "#FE664F"], "nordic":["#272B36", "#9AA5B6", "#73899E"], "outrun":["#06001F", "#E7E7F0", "#F146EF"], "penguins":["#181717", "#D1CDCC", "#8C8386"], "penguins-material":["#2B282A", "#A39C96", "#B5A273"], "phonk":["#0A0101", "#F0E5E4", "#FF5E7E"], "pinball":["#0D0202", "#F0E5E4", "#FE47C8"], "pink-crimson":["#1A1214", "#E8AEB6", "#E02030"], "plasma-arc":["#00020E", "#E3E8F0", "#E74DFE"], "poison":["#000500", "#E4EAE2", "#E550FE"], "polaroid":["#19120D", "#EEE6E0", "#E08FC7"], "punk":["#050303", "#EFE5E7", "#FE49C2"], "racing":["#050303", "#EFE5E7", "#FE42D1"], "radioactive":["#020500", "#E6E9E1", "#AAA300"], "rainforest":["#000900", "#E3EAE3", "#FE6651"], "rebellion":["#1F1819", "#F5ECE8", "#FF382E"], "reggae":["#010900", "#E4EAE2", "#FC4CC4"], "retrowave":["#110016", "#ECE5ED", "#F945D9"], "rose-pine":["#191724", "#E0DEF4", "#C4A7E7"], "sakura":["#17080F", "#EFE5E9", "#FA7FB5"], "sakura-mochi":["#0B0D11", "#F0B7CA", "#F23888"], "shien":["#15131B", "#BFB3DB", "#9B8BC1"], "shinonome":["#1A1D20", "#EBCFB2", "#D5ACA9"], "shoegaze":["#161423", "#E7E7F0", "#DEA5F0"], "solar-flare":["#140200", "#EFE5E2", "#FE5E86"], "soul":["#160605", "#F0E5E3", "#F97ACC"], "stealth":["#000405", "#DFEAEB", "#A88AEA"], "supernova":["#0D0000", "#F0E5E3", "#FE39DD"], "swamp":["#050700", "#E7E9E0", "#FA695D"], "synthwave":["#0C031F", "#E8E6EF", "#D563FE"], "techno":["#020202", "#EFE5E7", "#D368F7"], "tecito":["#2E2523", "#F1F1EF", "#E8E0B6"], "terminal-blue":["#000412", "#E3E8F0", "#7F95FE"], "terminal-green":["#010301", "#E3EAE3", "#37BD1D"], "trance":["#00071A", "#E2E9F0", "#B080FD"], "trap":["#04020B", "#E9E6EF", "#EA53ED"], "tropical":["#000D0D", "#DFEAEA", "#FE48C2"], "tundra":["#0A1316", "#E0EAED", "#CBAEF3"], "ultraviolet":["#090119", "#E9E6EF", "#C274FF"], "vaporwave":["#150B24", "#E9E6EF", "#EC9DEE"], "vhs":["#030915", "#E3E8F0", "#DB85F8"], "volcano":["#0D0000", "#F0E5E4", "#FE5C90"], "watermelon":["#010A03", "#E3EAE4", "#FF53A8"], "xavier":["#1D292A", "#F2E6D8", "#F4A06A"]};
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
