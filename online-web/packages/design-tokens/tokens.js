// Canonical design tokens - single source of truth for `online`'s visual
// language. Palette + scale come from the Slack style reference (DESIGN (5).md);
// the two Arabic adaptations are here in code:
//   1. Fonts: Slack's Latin display/UI faces do not render Arabic, so all UI
//      text uses Noto Kufi Arabic, numbers included.
//      Slack's SIZE / WEIGHT / LINE-HEIGHT / TRACKING scale is kept.
//   2. RTL is handled in CSS (logical properties), not here.
// Change a value, run `npm run generate`, and theme.css follows.

/** Brand + neutral colors (from the Slack reference). */
export const color = {
  aubergine: "#611f69",
  "deep-plum": "#481a54",
  "purple-haze": "#f9f0ff",
  "lavender-mist": "#eac8fe",
  "vivid-violet": "#9602c7",
  "plum-shadow": "#3d0157",
  iris: "#730394",
  "iris-light": "#d17dfe",
  "channel-blue": "#7a2a82",
  "mid-blue": "#5a1d61",
  "sky-mist": "#a45fbf",
  carbon: "#1d1c1d",
  charcoal: "#454245",
  "mid-gray": "#5c5b5c",   // muted text (AA on white, canvas and hovered rows)
  steel: "#676668",        // placeholders, resting labels, quiet icons (AA on white and canvas)
  fog: "#e6e6e6",          // neutral hairline border / neutral chip
  "pure-white": "#ffffff",
  "soft-white": "#fcfcfc",
  "ice-blue": "#f7eefa",
  black: "#000000",
  // Chrome + accents: Slack-inspired balance. Deep aubergine dark surfaces,
  // clean white/neutral light surfaces, purple primary. No green or blue
  // anywhere (user rule): supporting accents are lavender, orange, gold, rose.
  ink: "#3b0d3c",          // deep aubergine: sidebar, top bars, hero
  "ink-soft": "#4d1c4e",   // hover / raised on dark surfaces
  "ink-line": "#5a2b5b",   // hairline on dark surfaces
  gold: "#ecb22e",         // yellow accent: brand mark, highlight CTA on dark
  "gold-deep": "#8f6200",  // yellow-family TEXT on light (AA 5.2:1 on white)
  "gold-soft": "#fdf3d8",  // yellow tint background
  canvas: "#e6e3ea",       // app background (darker so white cards stand out)
  // Supporting accents + semantic status.
  sky: "#d17dfe",          // lavender accent (charts, highlights on dark)
  info: "#8a2a91",         // violet text / info status (AA on white)
  "info-soft": "#f7eefa",
  leaf: "#f2994a",         // orange accent (charts, checks on dark)
  success: "#6b2fa3",      // violet text / success status (AA on white)
  "success-soft": "#f1e8fb",
  rose: "#e01e5a",         // red accent (charts)
  danger: "#c8184e",       // red text / destructive (AA on white)
  "danger-soft": "#fde8ef",
  warning: "#a35f00",
};

/** Every color becomes bg-/text-/border-/ring- utilities in Tailwind. */
export const tailwindColors = { ...color };

// Noto Kufi Arabic for EVERYTHING, exactly like the Center system - including
// numerals (no separate Latin/mono face), so digits read in the same Kufi.
export const font = {
  sans: '"Noto Kufi Arabic", ui-sans-serif, system-ui, sans-serif',
  display: '"Noto Kufi Arabic", ui-sans-serif, system-ui, sans-serif',
  numeric: '"Noto Kufi Arabic", ui-sans-serif, system-ui, sans-serif',
};

/** Type scale (Slack sizes/leading/tracking, kept as-is). */
// Scaled down ~15-30% from the Slack reference: the UI read too large/loud, so
// body and (especially) the display sizes are tightened for a denser interface.
export const text = {
  eyebrow: { size: "11px", leading: "1.5", tracking: "0.6px" },
  caption: { size: "13px", leading: "1.5", tracking: "-0.03px" },
  "body-sm": { size: "14px", leading: "1.5", tracking: "-0.14px" },
  body: { size: "16px", leading: "1.5", tracking: "-0.18px" },
  subheading: { size: "24px", leading: "1.25", tracking: "-0.24px" },
  "heading-sm": { size: "34px", leading: "1.1", tracking: "-0.5px" },
  heading: { size: "44px", leading: "1.12", tracking: "-0.6px" },
  "heading-lg": { size: "56px", leading: "1.15", tracking: "-0.7px" },
  display: { size: "68px", leading: "1.08", tracking: "-0.9px" },
};

/** Spacing scale. */
export const spacing = {
  4: "4px", 6: "6px", 7: "7px", 8: "8px", 10: "10px", 12: "12px", 16: "16px",
  18: "18px", 19: "19px", 20: "20px", 24: "24px", 32: "32px", 40: "40px",
  48: "48px", 96: "96px", 98: "98px",
};

/** Named radii (Slack: tags/buttons 4px, cards 16px, pills 999px, badges 90px). */
export const radius = {
  tags: "6px",
  buttons: "10px",
  cards: "18px",
  badges: "90px",
  pills: "999px",
};

/** Shadows. Neutral (near-black) so elevation stays clean on white/neutral. */
export const shadow = {
  xl: "rgba(29, 28, 29, 0.1) 0px 0px 32px 0px",
  subtle: "rgb(97, 31, 105) 0px 0px 0px 1px inset",
  "subtle-2": "rgba(29, 28, 29, 0.08) 0px 1px 3px 0px",
  card: "rgba(29, 28, 29, 0.04) 0px 1px 2px 0px, rgba(29, 28, 29, 0.07) 0px 6px 16px -4px",
  pop: "rgba(29, 28, 29, 0.22) 0px 12px 40px -8px",
  lg: "rgba(29, 28, 29, 0.1) 0px 5px 20px 0px",
};

export default { color, tailwindColors, font, text, spacing, radius, shadow };
