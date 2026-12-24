// Emits theme.css from tokens.js so Tailwind's @theme stays in lockstep with the
// canonical token values. Run: npm -w @online/design-tokens run generate

import { writeFileSync } from "node:fs";
import { tailwindColors, font, text, spacing, radius, shadow } from "./tokens.js";

const lines = [];

for (const [name, value] of Object.entries(tailwindColors)) {
  lines.push(`  --color-${name}: ${value};`);
}
lines.push("");
for (const [name, value] of Object.entries(font)) {
  lines.push(`  --font-${name}: ${value};`);
}
lines.push("");
for (const [name, t] of Object.entries(text)) {
  lines.push(`  --text-${name}: ${t.size};`);
  lines.push(`  --leading-${name}: ${t.leading};`);
  lines.push(`  --tracking-${name}: ${t.tracking};`);
}
lines.push("");
for (const [name, value] of Object.entries(spacing)) {
  lines.push(`  --spacing-${name}: ${value};`);
}
lines.push("");
for (const [name, value] of Object.entries(radius)) {
  lines.push(`  --radius-${name}: ${value};`);
}
lines.push("");
for (const [name, value] of Object.entries(shadow)) {
  lines.push(`  --shadow-${name}: ${value};`);
}

const css = `/* GENERATED from tokens.js by generate-theme.mjs - do not edit by hand.
   Run \`npm run generate\` in @online/design-tokens after changing tokens. */
@theme {
${lines.join("\n")}
}
`;

writeFileSync(new URL("./theme.css", import.meta.url), css);
console.log(`theme.css written (${Object.keys(tailwindColors).length} colors)`);
