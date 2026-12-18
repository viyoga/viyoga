# viyoga / viyogam logo — usage guide

Chosen mark: Claude's open book (glossy, red cover), recoloured to follow
site themes via CSS variables (--accent, --accent-2, --cat-*, --fg, --bg-core),
exactly like the previous planet logo did.

Files (static/):
- logo-animated.svg — masters (theme-var colours; needs page CSS vars to recolour)
- logo-static.svg — static master
- favicon set + site.webmanifest — exported on dark tile (standalone values baked)

Rules: nav uses the inline animated partial (templates/partials/logo.html,
class .logo-book, bob+glow+sheen, reduced-motion safe). Don't recolour to
fixed hex in nav, don't stretch, clear space = plate height.
Provenance: open-book artwork by Claude (user-supplied zip, C2PA metadata stripped);
theme mapping + favicon export via logo-design skill.
