/* Client-side navigation for reading/content pages.
   App/tool pages intentionally stay on normal full-page navigation so their
   module state and timers are always torn down by the browser. */
(function () {
  'use strict';

  var APP_PATH = /^\/(?:dictionary|studio|typing|tool1|abeyant)(?:\/|$)/;

  function isAppPath(url) {
    var path;
    try {
      path = new URL(url, window.location.href).pathname;
    } catch (err) {
      path = String(url || '').split(/[?#]/)[0];
    }
    return APP_PATH.test(path);
  }

  function syncLenis() {
    if (!window.__lenis) return;
    window.__lenis.resize();
    window.__lenis.scrollTo(window.scrollY || window.pageYOffset || 0, {
      immediate: true,
      force: true
    });
  }


  // Warm the walldiff demo wallpapers as soon as its link is hovered,
  // focused or tapped so the Swup swap paints with images already cached.
  var walldiffWarmed = false;
  function warmWalldiff() {
    if (walldiffWarmed) return;
    walldiffWarmed = true;
    for (var i = 1; i <= 4; i++) {
      var l = document.createElement('link');
      l.rel = 'preload';
      l.as = 'image';
      l.href = '/walldiff/demo/demo-' + i + '.jpg';
      document.head.appendChild(l);
    }
  }
  function maybeWarmWalldiff(e) {
    var t = e.target;
    if (t && t.closest && t.closest('a[href="/walldiff/"]')) warmWalldiff();
  }
  document.addEventListener('pointerover', maybeWarmWalldiff, { passive: true });
  document.addEventListener('touchstart', maybeWarmWalldiff, { passive: true });
  document.addEventListener('focusin', maybeWarmWalldiff);

  var walldiffObserver = null;
  function watchWalldiffLinks() {
    if (!('IntersectionObserver' in window)) return;
    if (walldiffObserver) { walldiffObserver.disconnect(); walldiffObserver = null; }
    var links = document.querySelectorAll('a[href="/walldiff/"]');
    if (!links.length) return;
    walldiffObserver = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          warmWalldiff();
          if (walldiffObserver) { walldiffObserver.disconnect(); walldiffObserver = null; }
          break;
        }
      }
    }, { rootMargin: '200px' });
    for (var i = 0; i < links.length; i++) walldiffObserver.observe(links[i]);
  }
  watchWalldiffLinks();

  if (window.Swup && document.body.classList.contains('content-page')) {
    var plugins = [];
    if (window.SwupPreloadPlugin) {
      plugins.push(new window.SwupPreloadPlugin({
        preloadInitialPage: false,
        preloadHoveredLinks: true,
        preloadVisibleLinks: {
          enabled: true,
          threshold: 0.15,
          delay: 450,
          containers: ['#swup']
        }
      }));
    }
    if (window.SwupHeadPlugin) {
      plugins.push(new window.SwupHeadPlugin({
        persistAssets: true,
        awaitAssets: false
      }));
    }
    if (window.SwupBodyClassPlugin) {
      plugins.push(new window.SwupBodyClassPlugin());
    }

    var swup = new window.Swup({
      containers: ['#swup'],
      animationSelector: '[class*="transition-"]',
      cache: true,
      ignoreVisit: function (url, opts) {
        var el = opts && opts.el;
        if (el) {
          if (el.closest && el.closest('[data-no-swup]')) return true;
          if (el.target === '_blank') return true;
          if (el.hasAttribute && el.hasAttribute('download')) return true;
        }
        return isAppPath(url);
      },
      plugins: plugins
    });

    window.__viyogaSwup = swup;

    swup.hooks.before('content:replace', function () {
      if (window.ViyogaPage) window.ViyogaPage.destroyAll();
    });

    swup.hooks.on('page:view', function () {
      if (window.ViyogaPage) window.ViyogaPage.refresh();
      if (window.__refreshDesignOverrides) window.__refreshDesignOverrides();
      watchWalldiffLinks();
      syncLenis();
    });

    swup.hooks.on('visit:end', function () {
      if (window.__lenis) window.__lenis.resize();
    });
  }

  if (window.ViyogaPage) {
    window.ViyogaPage.boot();
    if (window.__refreshDesignOverrides) window.__refreshDesignOverrides();
  }
})();
