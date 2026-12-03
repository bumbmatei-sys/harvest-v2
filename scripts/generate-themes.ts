/** Rewrites the palette block of src/lib/theme-registry.ts from scripts/themes/build-palettes.ts (Themes from Harvest Mobile). Usage: npx tsx scripts/generate-themes.ts */
import { readFileSync, writeFileSync } from "node:fs";
import { buildThemeRegistry } from "./themes/build-palettes";

const file = "src/lib/theme-registry.ts";
const start = "export const themeRegistry = ", end = "\n} as const;\n";
const source = readFileSync(file, "utf8");
const from = source.indexOf(start), to = source.indexOf(end, from);
if (from < 0 || to < 0) throw new Error(`${file}: palette block not found`);
writeFileSync(file, source.slice(0, from) + start + JSON.stringify(buildThemeRegistry(), null, 2) + source.slice(to + 2));
console.log(`${file}: wrote ${Object.keys(buildThemeRegistry()).length} themes.`);
