# Ikoro design tokens

Single source of truth lives in `apps/app/src/routes/layout.css`. This file is
the readable contract; if the two disagree, `layout.css` (and its tests) win.

## Thesis

A slit-gong utility: quiet surfaces, one crimson signal colour, every control
48dp and labelled. Forbidden looks: stock SaaS dashboard chrome, skeuomorphic
alarm-clock novelty, boxy square-corner brutalism (retired 2026-12-30).

## Colour

Material 3 roles as literal OKLCH in `layout.css` (`--md-sys-color-*`), seed
crimson `#e11d48` (hue 17.58). TonalSpot proportions, then AAA-tuned
divergences documented in the file header and enforced by
`apps/app/tests/theme-contrast.test.ts` (43 pairs/theme, ≥7:1 text, ≥3:1
non-text/boundaries) and `theme-schemes.test.ts` (6 seed schemes + wallpaper
Monet via `packages/dynamic-colors`). Material components consume the same
values through `--mtrl-sys-color-*` aliases in `layout.css`; there is one
colour source, never a second palette in components.

## Type

Roboto (`@fontsource/roboto` 400/500/700; system Roboto on Android).
Material type scale via `material/styles/typography`
(`--mtrl-sys-typescale-*`): body-large 16/24, body-medium 14/20,
label-large 14/500. Floor in app code: 14px body, 12px only for M3
label-small/supporting text. JetBrains Mono remains only for the spike
instrument page (`--font-mono`).

## Shape

M3 ladder: none 0 / xs 4 / sm 8 / md 12 / lg 16 / xl 28 / full
(`--md-sys-shape-corner-*`, `--radius: 12px`). Sheets/dialogs xl (28px);
indicators, chips, switches, buttons full where M3 mandates.

## Motion

Material component motion (expressive easing/spatial springs) carries the UI.
App-level rules (motion-psychology): animate only to acknowledge or orient;
exits faster than entrances; nothing locks input mid-animation;
`prefers-reduced-motion` collapses animation to ~0 in `layout.css`.
Ringing acknowledgement (bell) is 150ms.

## Touch and states

Every interactive target ≥48dp (checkbox/radio labels, icon buttons, list
rows ≥56dp one-line). Every surface covers loading (none long-running),
empty (EmptyState with next action), error (banner + fix action, never
silent), disabled, success, overlong (truncate + wrap backstop in base CSS).

## Layout invariants

Shell is `fixed inset-0 overflow-clip`; `main` is the only scroller and is
`relative` (load-bearing — see AGENTS.md "Layout"). Shell self-insets for
the status bar via `.app-shell` (`max(var(--safe-area-inset-top),
env(safe-area-inset-top))`).
