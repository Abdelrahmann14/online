# Design System — `online`

Foundation: the **Slack** style reference (`Downloads/DESIGN (5).md`) — its color,
spacing, radius, shadow, elevation and type-scale tokens — wired through the
Center token pipeline. Two deliberate Arabic adaptations (fonts + RTL).

## Pipeline

```
packages/design-tokens/tokens.js      # canonical values (single source of truth)
        │  npm -w @online/design-tokens run generate
        ▼
packages/design-tokens/theme.css      # GENERATED @theme block (do not hand-edit)
        │  @import in src/index.css
        ▼
Tailwind v4 utilities (bg-aubergine, text-carbon, rounded-cards, shadow-xl, …)
```

Change a value in `tokens.js`, run the generate script, and every utility follows.
Never hardcode a brand hex in a component.

## Colors (from Slack)

| Utility | Hex | Use |
|---|---|---|
| `aubergine` | `#611f69` | Filled CTAs, primary nav fills, active states |
| `deep-plum` | `#481a54` | Dark hero/section bands, large inversions |
| `plum-shadow` | `#3d0157` | Button text / ghost CTA text on light |
| `purple-haze` | `#f9f0ff` | Soft wash: pill fills, active nav item, hover |
| `lavender-mist` | `#eac8fe` | Card borders, decorative outlines |
| `carbon` | `#1d1c1d` | Primary text |
| `charcoal` | `#454245` | Secondary text |
| `mid-gray` | `#696969` | Muted labels, placeholders |
| `fog` | `#edeaed` | Hairline borders, dividers |
| `soft-white` | `#fefbff` | Page canvas |
| `pure-white` | `#ffffff` | Card surface |
| `success` / `danger` / `warning` | — | Status (added; not in the Slack ref) |

Don'ts (from Slack): no pill radius on primary CTAs (use `rounded-buttons` = 4px);
no lavender border on media/screenshot cards; `vivid-violet` / `iris-light` are
dark-section/card accents only, never body text on white.

## Fonts (adaptation #1)

Slack's Latin display/UI faces do not render Arabic. So:

- **All UI text → Noto Kufi Arabic** (`--font-sans`, `--font-display`).
- **Money / number columns → Space Grotesk** (`--font-numeric`, tabular). Use the
  `.font-numeric` / `.tabular` class or `font-numeric` utility.

Slack's **size / weight / line-height / tracking** scale is kept as-is
(`text-eyebrow` … `text-display`).

## RTL (adaptation #2)

- `<html dir="rtl" lang="ar">`; inputs default RTL (see `index.css`).
- Use **logical properties** in components: `ps-`/`pe-`, `ms-`/`me-`, `border-s`/`border-e`
  so Slack's LTR examples flip correctly. Avoid `pl-`/`pr-`/`ml-`/`mr-`.

## Radii / shadows

`rounded-tags` `rounded-buttons` (4px) · `rounded-cards` (16px) · `rounded-badges`
(90px) · `rounded-pills` (999px). Shadows: `shadow-xl` (ambient 32px, media cards
only), `shadow-lg`, `shadow-subtle-2` (nav on scroll), `shadow-subtle` (focus inset).

## UI kit

`src/components/ui.tsx` — hand-rolled, no headless dependency. Phase 0 ships
`Button` (primary/ghost), `Card`, `Field`, `FieldError`, `Loader`. Phase 1 adds
`Select`/`MultiSelect` (portaled, never native), `Modal`/`ConfirmDialog`,
`Table`+`Pagination` (page sizes 5/10/15), Toast wrapper.
Icons: `src/components/icons.tsx` re-exports lucide — import only from there.
