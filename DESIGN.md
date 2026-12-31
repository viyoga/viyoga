# Viyoga Design System

Single source of truth for how the site looks. Update this file when the
visual system changes — future edits (human or agent) follow it.

## 1. Tokens (`static/style.css`, `:root` + `[data-theme="…"]`)

Base palette per theme — every theme **must** define all of these:

| Token family | Tokens |
|---|---|
| Core (per theme, literal) | `--bg`, `--bg-elev`, `--fg`, `--fg-dim`, `--accent`, `--accent-2` |
| Glass (per theme, literal) | `--glass`, `--glass-hi`, `--line`, `--line-hi`, `--sheen`, `--grid`, `--glow`, `--halo-a`, `--halo-b`, `--blur`, `--sat` |
| Legacy compat (per theme, literal) | `--bg-panel` (=bg-elev), `--bg-panel-alt`, `--bg-glow` (=bg-elev), `--bg-core`, `--fg-muted`, `--border` (=line), `--border-strong` (=line-hi), `--accent-bright/soft/dim`, `--link`, `--link-hover`, `--focus-ring`, `--grid-fade` (=bg, except amber `transparent`), `--grid-line`, `--grid-dot`, `--bar-a/b/c`, `--orange(+deep)`, `--red(+deep)`, `--cyan(+deep)`, `--yellow`, `--cat-dark/mid/base/light` |
| Type (global `:root`) | `--font-mono`, `--font-read`, `--text-xs/sm/base/lg/xl/2xl`, `--content-w{-wide,-list,-read}` |
| Glass system (global, auto-derived) | `--glass-bg` (panel 15%), `--glass-bg-strong` (panel 82%), `--glass-blur` (= per-theme `--blur`), `--glass-hi` (fg 20%), `--glass-shadow(-hover)` |

Fonts switch via `html[data-font]`, which also bumps root `font-size`
(maple/space 110%, iosevka 115%). Default theme is `amber` desktop / `safelight` mobile, default font
`space`; boot script in `templates/base.html` sets `data-theme`/`data-font`
pre-paint from `?theme=`/`?font=` params, else `localStorage`, else defaults.

Each theme layers its own `static/wallpaper-<theme>.webp` (~200KB) fixed
behind the grid canvas (`body::after`, z-index -3, desktop only via
`min-width: 769px`) at 0.12 opacity + 30px blur, brightened and desaturated;
`--grid-fade` is `transparent` so `grid.js` skips the edge fill. Amber panels
run desaturated neutral at 25% opacity, other themes use their own
`--bg-panel` at 25% (strong/nav 40%). Mobile never sees any of this.

### Glass tokens (global, auto-derived — work in every theme)

```css
--glass-bg:        linear-gradient(135deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0.015) 35%, color-mix(in srgb, var(--bg-panel) 36%, transparent) 100%), color-mix(in srgb, var(--bg-panel) 54%, transparent);
--glass-bg-elev:   linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.02) 40%, color-mix(in srgb, var(--bg-panel) 48%, transparent) 100%);
--glass-bg-strong: color-mix(in srgb, var(--bg-panel) 82%, transparent); /* nav, menus */
--glass-blur:      16px;
--glass-hi:        color-mix(in srgb, var(--fg) 28%, transparent);       /* top rim light */
--glass-bevel-top: inset 0 1px 0 0 var(--glass-hi);
--glass-bevel-bottom: inset 0 -1px 0 0 rgba(0, 0, 0, 0.45);
--glass-shadow:        0 1px 2px rgba(0, 0, 0, 0.4), 0 12px 32px rgba(0, 0, 0, 0.42);
--glass-shadow-hover:  0 2px 4px rgba(0, 0, 0, 0.45), 0 20px 48px rgba(0, 0, 0, 0.52);

/* Hugging Face Flare Tokens. Every theme derives its caustic light from
   --flare-tint (the accent), so one token set covers all five. */
--flare-tint:       var(--accent);
--flare-filament:  linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--flare-tint) 35%, #ffffff) 50%, transparent 100%);
--flare-bloom:     color-mix(in srgb, var(--flare-tint) 55%, #ffffff);
```

`nav.top` is the one surface that stays denser than the panels: `--bg-panel`
at 75% with a 12px blur and the bottom hairline. It sits over the brightest
smoke and has to hold nav text while content smears underneath, so it keeps a
little more fill than `--glass-bg` (54%) — but no longer the 94% slab it used
to be.

Tungsten overrides `--flare-tint` to `#4B8CFF`: its accent is white, and white
light over grey steel renders as a grey wash rather than a flare. The cool
tint keeps the theme's steel cast while letting the caustic read as light. The
other four themes inherit the accent unchanged, so their flare is untouched.

If `backdrop-filter` is unsupported, `@supports not` falls every glass
surface back to solid `var(--bg-panel)`.

## 2. Reading measure & text wrapping

Long-form pages (`.chapter-body`, `.page-header`, `.page-nav`, and the back
link on reading pages) are capped at `--content-w-read` (760px). This is a
**fixed px width on purpose**: all three reading fonts are monospace but have
different advance widths, so a px cap is what holds the *character* count
stable while cycling fonts. Measured at 760px: maple 65, iosevka 74.6,
pragmasevka ~72 chars/line — all inside the 45–75 band. At 790px Iosevka
already breaks the 75 ceiling. Do not widen this to `--content-w-wide` (1100px =
95 chars, well past the point where readers skip lines).

Wrapping:
- `text-wrap: pretty` on prose (`.chapter-body p`, `.footnote p`,
  `.dict-meaning-item`, `.playlist-item .summary`) — pulls a word down so a
  paragraph never ends on a stranded short last line.
- `text-wrap: balance` on headings (`.page-header h2`, `.section-heading`,
  `.terminal-body h1`, `.book-title`, `.novel-title`) — evens out short
  headings; browsers ignore it past ~6 lines.

Note: `pretty` on its own is nearly invisible at this measure (it only
prevents single-word last lines, which a 95-char measure almost never
produces). The measure is what actually fixed readability; `pretty` is
cheap insurance and matters more at narrower widths.

`templates/base.html` exposes a `body_class` block; `page.html` sets it to
`reading` so the back link can align to the reading column without
disturbing other pages.

## 3. Component recipes

**Glass panel** (terminal, novel/stack/stat/chapter cards, playlist,
code-block, dict-result, theme-menu, dict-meaning-item):
```css
background: var(--glass-bg);
backdrop-filter: blur(var(--glass-blur)) saturate(var(--sat, 155%));
-webkit-backdrop-filter: blur(var(--glass-blur)) saturate(var(--sat, 155%));
border: 1px solid color-mix(in srgb, var(--fg) 14%, transparent);
box-shadow: var(--glass-shadow), var(--glass-bevel-top), var(--glass-bevel-bottom);
```
`--glass-hi` is fg at 28% (top rim-light); dual bevels (`var(--glass-bevel-top)`,
`var(--glass-bevel-bottom)`) provide authentic optical glass thickness.

**Cards** (novel/stack/stat/chapter): lift on hover —
`transform: translateY(-1px)`, shadow → `--glass-shadow-hover`,
border-color → accent-tinted. The bottom `::after` sweep is a 2px caustic
bar with a white-hot core (`40–60%`) and long, symmetric dying tails
(`--bar-sweep`), revealed from the center outward
(`clip-path: inset(0 50% 0 50%)` → `inset(0)`): symmetric surfaces must
not imply a left-to-right direction. Keyboard focus gets the same rim +
bar via `:focus-visible`. Touch has no hover, so a finger press opens the
same bar from the center while held (`:active` / `.touching`) and releases
it on lift — never a sticky hover state.

**Square Flare Buttons** (`.glass-btn`, `.dict-launch-btn`, `.back-btn`,
`.novel-start-btn`, `.type-action-btn`, `.compress-btn`, `.theme-btn`):
Strict square geometry (`border-radius: 0`). Reverse-engineered Hugging Face
optical physics:
- Surface: subtle horizontal specular wash `linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.06) 50%, transparent 100%)`.
- Top: crisp specular bevel highlight (`var(--glass-bevel-top)`).
- Bottom edge flare filament (`::after`): 1px razor caustic light line `var(--flare-filament)`, expanding from 50% to 82% width on hover.
- Bottom ambient bloom (`::before`): Gaussian blur glow `var(--flare-bloom)`, expanding on hover and active.
- Micro-interaction: responsive `scale(0.97)` on click/tap with spring confirmation.
- Mobile: visible resting caustic flare filament (62%) and touch-active bloom.

**Large surfaces are edge-lit, not bloomed** (`.terminal`, `.novel-card`,
`.stack-card`, `.stat-card`, `.chapter-card`, `.chapter-body`, `.dict-result`,
`.playlist`, `.code-block`, `.section-heading`, `.section-badge`): a bloom
under a 700px panel reads as a glowing floor, so the same caustic language is
scaled down and applied as *background layers* (never pseudo-elements, which
are reserved for `.spot::before` and the card sweep bars):
- Top-left specular: `radial-gradient(140% 120% at 0% 0%, fg 7%, transparent 55%)`.
- Bottom caustic filament: 1px `--glass-edge-line` (accent 42% + white, 55% alpha), `36%` wide, centered on the bottom edge.

Both are visible at rest, so mobile gets the gloss without hover. On mobile
(≤768px) the filament widens to `56%` and brightens, a soft radial bloom lifts
the lower edge from inside the pane, and panel blur drops to 10px to keep
scrolling cheap.

On phones the surfaces get a resting flare they never had: a `box-shadow`
bloom under the lower edge and a soft radial lift inside the pane. It scales
inversely with size — the section plates and the chapter-title plate get the
full gloss (a diagonal sheen, a hot lower bloom and a wide filament), cards a
faint lift, the terminal/playlist almost none — because a big panel under a
hot bloom reads as a glowing floor. The caustic sweep bar stays hover-only, so
cards do not wear a permanent underline. Desktop keeps the edge-light only.
The flat chips that escaped the glass treatment (chapter/BOOK tags, stack
kickers, the phonetic chip) now use the same pane, bevel and lower filament at
chip scale.

**Cursor spotlight** (`static/js/spotlight.js`): any element with `.spot`
gets `--mx`/`--my` (px, relative to the element, typed via `@property` so
the glow glides) on pointermove; its `::before` overlay paints a static
diagonal sheen plus
`radial-gradient(260px circle at var(--mx) var(--my),
color-mix(in srgb, var(--accent) 18%, transparent), transparent 70%)`,
resting at opacity 0.5 and going to 1 on hover (sheen sweeps via
`background-position`). Skipped entirely under
`prefers-reduced-motion`. Static diagonal sheen lives on the same overlay.

**Mobile reading panel** (`#chapter-settings`, ≤768px chapter pages): bottom
sheet with a square drag grip; weight/size/face are compact labelled rows so
the scheme picker gets the height. Schemes are a 3-column tile grid with its
own scroll (`touch-action: pan-y`; its gestures never start drag-to-close),
a filter search, and a pinned current-scheme chip that scrolls the active
tile into view on open. Buttons are **built by `chapter-settings.js`** from
`window.__THEMES__` — never hand-written in `page.html` — with `--sw-ink`
swatch rules in `style.css`. The search lifts the sheet via `--cs-kb`
(visualViewport) so the keyboard doesn't cover it. 167 schemes: 27 native +
140 imported themes (57 lowest-contrast/muddy imports removed across two passes, replaced with contrast-validated new themes;
`~/.config/opencode/themes/*.json` mapped
onto the §1 tokens: bg/panel/element→bg/bg-elev, text/muted→fg/fg-dim,
primary→accent, secondary→accent-2/link, error/warning/info→red/orange/cyan).

**Grid canvas** (`static/js/grid.js`): interactive spring grid, 55px
spacing, mouse ripple + hover bloom. Reads `--grid-*` vars live and
re-reads on `themechange`. First frame adds `html.grid-live`, fading out
the static CSS underlay (`body:has(#grid-canvas)::before`). Reduced-motion
users get one static frame. Glass tuning: slightly larger/softer hover
bloom; base grid untouched.

## 4. Tools: convert, pdf & typing

### ConvertX (`/convert/`)

`templates/convert.html`, `static/js/convert-page.js`. The browser never
converts anything itself: files are posted to a ConvertX server through the
same-origin gateway at `/engine/convertx` by default (`data-engine-base` on
`#cx-app` overrides this).

Flow: upload files → query the conversions ConvertX advertises for every
queued source extension → intersect target/converter pairs across the batch →
run one job per chosen target (`POST /conversions`, `POST /convert`) → poll
`POST /progress/:id` for the per-file rows and progress bar → expose result
downloads and the job archive. Converter labels and the popular-format
ordering live in `convert-page.js`.

The module registers with `ViyogaPage` (`convert`) and revokes thumbnails,
request controllers and counters on destroy, so Swup navigation in and out is
clean. `/tool1/` is a legacy redirect (`templates/redirect.html`) whose target
lives in `content/tool1.md` (`extra.target = "/convert/"`).

### Stirling PDF (`/pdf/`)

`templates/pdf.html`, `static/js/pdf-page.js`. A full workbench on top of a
Stirling PDF server through `/engine/stirling` (`data-engine-base` on
`#pdf-app`).

- Tool registry (28 tools, five categories) is data in `pdf-page.js`:
  `endpoint`, accepted `exts`, `min`/`max` files, optional `reorder`, fixed
  parameters, and generated option `fields` (`text`, `number`, `select`,
  `toggle`, `color`, `range`, `posgrid`, conditional `when`/`reqWhen`).
- Requests are multipart `fileInput` (+ repeated for merges and images→PDF)
  plus visible options and fixed parameters. Engine errors arrive as
  `application/problem+json` (`detail`) and are mapped to plain messages.
- Results are shown in-page: PDF iframe, image preview, text preview, or zip
  entries read from the archive central directory. Up to 12 outputs per
  session are kept as object URLs (click history to revisit); URLs are revoked
  on eviction and on destroy.
- `GET /api/v1/info/status` drives the engine badge and run availability;
  clicking the badge retries. PDFs in the queue are probed with
  `POST /api/v1/analysis/basic-info` for page count and PDF version.
- Tool deep links use the hash (`#merge-pdfs`); `/` focuses tool search and
  `Ctrl/Cmd+Enter` runs.

Server features vary by Stirling build (OCR and image extraction were not
enabled on the local test server and are not listed). Everything still runs
server-side: no PDF library or processing code ships to the browser.

### Local engines and gateway

Engines run natively (not in Docker) and are reached through
`scripts/dev-engines.ts` (Bun, port 8790), which serves `public/` and proxies
`/engine/convertx` → `127.0.0.1:3000` and `/engine/stirling` →
`127.0.0.1:8080`, rewriting cookie `Path` and `Location` headers so both apps
work behind one origin.

```
bun scripts/dev-engines.ts      # http://127.0.0.1:8790/
```

A production host still has to provide the same two prefixes; the site is
otherwise static.

### Typing test (`/typing/`, `static/js/typing.js`)

Config lives on its own glass row (`.type-toolbar`) with labelled groups, not
beside the prompt. Live figures are a 3-up grid of `.type-stat` cells (timer /
wpm / accuracy) rather than values scattered to opposite corners; the timer
cell's label switches between "seconds left" and "words done" to match the mode.

Contract worth knowing if you touch it: `typing.js` writes **only bare numbers**
into `#live-timer`, `#live-wpm` and `#live-acc`, so units and labels must live in
*sibling* spans, never inside those elements.

`.type-words-viewport` masks its bottom edge, so a partial line fades out instead
of being sliced through the glyphs. On completion `.type-words` gets
`.test-done`, which collapses the typing area (it is reference, not a work area)
and the live strip is hidden — otherwise stale numbers sit above the results.

`.type-focus-overlay` and `.type-mobile-input` previously had **no CSS at all**:
the input painted a default white box on desktop and the hint never went away.
The overlay now keys off `.type-words.is-focused`, set from the focus/blur
listeners in `typing.js`.

## 5. Adding a theme

1. Copy a `[data-theme]` block, define **every** token in §1 (missing
   tokens silently inherit the previous theme — the classic bug).
2. Add the name to: boot-script list in `base.html`, `theme.js` VALID.
   (Mobile panel buttons build themselves from that list; add a `--sw-ink`
   rule for the new choice in the `.cs-themes` swatch block.)
3. Add matching `--cat-*` ramp (dark tail → light ears, one hue).
4. Update `site.webmanifest` colors only if changing the default.
5. Rebuild (`zola build`), serve `public/`, screenshot every theme.

## 6. Checks before push

- `zola build` clean; no console errors.
- Every theme renders: cards legible over the grid (glass opacity!).
- Keyboard: focus rings visible; menus Esc-closable.
- `prefers-reduced-motion`: static grid, no spotlight, no typewriter.
- Mobile 390px: no horizontal overflow.
- Reading measure: `getComputedStyle` chars/line stays 45–75 on a chapter
  page for **all three** fonts (cycle with the font button). Panel, header,
  nav and back link must all report the same left edge and width.
- `zola build` after any template change — `body_class` block edits render
  nothing visible in dev if the build is stale.
