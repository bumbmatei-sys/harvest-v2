/**
 * Themes from Harvest Mobile (founder decision, 3 Dec 2026): Original plus the 12 prototype themes, Day and Night.
 *
 * Source: bumbmatei-sys/harvest-mobile at b0e3015 (src/harvest/appearance-palettes.js, copied verbatim to mobile-palettes.json,
 * and src/harvest/appearance.js, whose `original` palette and `tokensFor` rules are ported below). Only colour values are used.
 * `prototypeTokens` is a line-by-line port of `tokensFor`; `harvestTokens` maps its result onto harvest-v2's semantic tokens and
 * re-applies the same readability rules on the surfaces harvest-v2 actually paints (sidebar, muted and tinted fills).
 *
 * Run `npx tsx scripts/generate-themes.ts` to rewrite the palette block of src/lib/theme-registry.ts; the registry holds the
 * computed hex values, so nothing is calculated at runtime. tests/unit/theme-palettes.test.ts fails if the two drift apart.
 */
import mobilePalettes from "./mobile-palettes.json";

type SourceMode = Record<string, string>;
type SourcePalette = { id: string; name: string; source?: string; light: SourceMode; dark: SourceMode };
export type Mode = "light" | "dark";

/** appearance.js `original`: the mobile palette, the default theme. */
export const originalPalette: SourcePalette = {
  id: "original", name: "Original",
  light: { background: "#f6f7f7", foreground: "#202629", card: "#ffffff", primary: "#4c725e", "primary-foreground": "#ffffff", "muted-foreground": "#626a70", border: "#dce1df", "chart-2": "#517a9b", "chart-3": "#84659d", "chart-4": "#8e6e42", "chart-5": "#a56471" },
  dark: { background: "#16181b", foreground: "#f0f0f2", card: "#222427", primary: "#a3c8b5", "primary-foreground": "#17231d", "muted-foreground": "#a2a4aa", border: "#32353a", "chart-2": "#a6c1d8", "chart-3": "#c0afd6", "chart-4": "#d5bd9d", "chart-5": "#d8a6ab" },
};
/**
 * Harvest names for themes whose source name is a product name (founder decision, 3 Dec 2026: no product names in the app). Same colours;
 * the source names stay in the provenance notes (docs/ui-sources.md) and in mobile-palettes.json.
 */
export const HARVEST_THEME_NAMES: Record<string, { id: string; name: string }> = {
  claude: { id: "terracotta", name: "Terracotta" }, supabase: { id: "emerald", name: "Emerald" }, "discord-linen": { id: "linen", name: "Linen" },
};
export const sourcePalettes: SourcePalette[] = [originalPalette, ...(mobilePalettes as SourcePalette[]).map((palette) => ({ ...palette, ...HARVEST_THEME_NAMES[palette.id] }))];
export const THEME_IDS = sourcePalettes.map((palette) => palette.id);

const rgb = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
const hex = (values: number[]) => "#" + values.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export function blend(a: string, b: string, weight: number) { const aa = rgb(a), bb = rgb(b); return hex(aa.map((v, i) => v * (1 - weight) + bb[i] * weight)); }
function luminance(color: string) { return rgb(color).map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0); }
export function contrast(a: string, b: string) { const aa = luminance(a), bb = luminance(b); return (Math.max(aa, bb) + 0.05) / (Math.min(aa, bb) + 0.05); }
/** appearance.js `readable`: the colour itself if it meets `minimum` on every background, otherwise the least blend toward black or white that does. */
export function readable(color: string, backgrounds: string[], minimum = 4.5) {
  if (backgrounds.every((bg) => contrast(color, bg) >= minimum)) return color;
  const target = ["#000000", "#ffffff"].sort((a, b) => Math.min(...backgrounds.map((bg) => contrast(b, bg))) - Math.min(...backgrounds.map((bg) => contrast(a, bg))))[0];
  for (let i = 1; i <= 100; i++) { const next = blend(color, target, i / 100); if (backgrounds.every((bg) => contrast(next, bg) >= minimum)) return next; }
  return target;
}

/** appearance.js `tokensFor(id, mode)`, ported unchanged (the `--hv-tile-*` community marks are left out: no harvest-v2 consumer yet). */
export function prototypeTokens(palette: SourcePalette, mode: Mode): Record<string, string> {
  const id = palette.id, p = palette[mode], dark = mode === "dark", bg = p.background, surface = p.card;
  const fg = readable(p.foreground, [bg, surface]), muted = readable(p["muted-foreground"] || fg, [bg, surface]);
  const primary = p.primary, onPrimary = readable(p["primary-foreground"] || fg, [primary]);
  const accentSeed = readable(primary, [surface], 3);
  const soft = blend(surface, primary, id === "original" ? (dark ? 0.18 : 0.10) : (dark ? 0.23 : 0.16)), selected = blend(surface, primary, dark ? 0.15 : 0.12);
  function accentSelection() {
    for (let n = 18; n <= 100; n++) { const tint = blend(surface, accentSeed, n / 100); if (contrast(tint, surface) >= 1.5) return tint; }
    return accentSeed;
  }
  const elevated = id === "original" && dark ? "#292b2f" : blend(surface, fg, dark ? 0.045 : 0.025);
  const backgrounds = [bg, surface, elevated, selected, soft];
  const tone = (c: string) => { const tint = blend(surface, c, dark ? 0.16 : 0.09); return { fg: readable(c, [...backgrounds, tint]), soft: tint }; };
  const link = readable(primary, backgrounds), success = tone(dark ? "#9bd7b1" : "#267344"), warning = tone(dark ? "#e5c282" : "#8b5d18"), danger = tone(dark ? "#e6a0a7" : "#af3549");
  const support = [p["chart-2"] || "#7c9bb9", p["chart-3"] || "#a38bb9", p["chart-4"] || "#c4a87c", p["chart-5"] || "#c78a99"].map(tone);
  const tokens: Record<string, string> = {
    "--hv-bg": bg, "--hv-surface": surface, "--hv-elevated": elevated, "--hv-selected": selected, "--hv-border": p.border,
    "--hv-fg": readable(fg, backgrounds), "--hv-muted": readable(muted, backgrounds), "--hv-subtle": readable(muted, backgrounds),
    "--hv-sage": link, "--hv-primary": primary, "--hv-on-primary": onPrimary, "--hv-primary-soft": soft, "--hv-on-primary-soft": readable(primary, [soft]),
    "--hv-blue": support[0].fg, "--hv-violet": support[1].fg, "--hv-sand": support[2].fg, "--hv-rose": support[3].fg,
    "--hv-blue-soft": support[0].soft, "--hv-violet-soft": support[1].soft, "--hv-sand-soft": support[2].soft, "--hv-rose-soft": support[3].soft,
    "--hv-success": success.fg, "--hv-success-soft": success.soft, "--hv-warning": warning.fg, "--hv-warning-soft": warning.soft,
    "--hv-danger": danger.fg, "--hv-danger-soft": danger.soft, "--hv-field-bg": blend(surface, bg, 0.48), "--hv-outline": p.input || p.border,
    "--hv-track": blend(surface, fg, dark ? 0.17 : 0.13), "--hv-scrim": dark ? "#00000099" : "#17202855", "--hv-shadow": dark ? "#00000040" : "#18251e1c",
  };
  if (id === "original" && dark) Object.assign(tokens, { "--hv-elevated": "#292b2f", "--hv-selected": "#373a3e", "--hv-fg": "#f0f0f2", "--hv-muted": "#a2a4aa", "--hv-subtle": "#a2a4aa", "--hv-sage": "#a3c8b5", "--hv-primary": "#eeefed", "--hv-on-primary": "#24272a", "--hv-primary-soft": "#2c3a33", "--hv-on-primary-soft": "#c3dbca", "--hv-blue": "#a6c1d8", "--hv-violet": "#c0afd6", "--hv-sand": "#d5bd9d", "--hv-rose": "#d8a6ab", "--hv-blue-soft": "#2b3544", "--hv-violet-soft": "#383647", "--hv-sand-soft": "#433a31", "--hv-rose-soft": "#462e36", "--hv-track": "#32363c", "--hv-field-bg": "#202328", "--hv-outline": "#4b515a" });
  const controlSelected = id === "original" ? readable(tokens["--hv-selected"], [surface], 1.5) : accentSelection();
  tokens["--hv-selected"] = controlSelected;
  const paintedSurfaces = ["bg", "surface", "elevated", "selected", "field-bg", "primary-soft", "blue-soft", "violet-soft", "sand-soft", "rose-soft", "success-soft", "warning-soft", "danger-soft"].map((name) => tokens["--hv-" + name]);
  tokens["--hv-fg"] = readable(tokens["--hv-fg"], paintedSurfaces, 7);
  tokens["--hv-muted"] = readable(tokens["--hv-muted"], paintedSurfaces, 6);
  tokens["--hv-subtle"] = tokens["--hv-muted"];
  for (const name of ["sage", "blue", "violet", "sand", "rose", "success", "warning", "danger"]) tokens["--hv-" + name] = readable(tokens["--hv-" + name], paintedSurfaces, 5.5);
  tokens["--hv-on-primary-soft"] = readable(tokens["--hv-on-primary-soft"], [tokens["--hv-primary-soft"]], 5.5);
  Object.assign(tokens, {
    "--hv-control-surface": surface, "--hv-control-selected": controlSelected,
    "--hv-control-fg": tokens["--hv-fg"], "--hv-control-muted": tokens["--hv-muted"],
    "--hv-control-border": readable(blend(surface, tokens["--hv-fg"], 0.08), [bg, surface, elevated], 1.5),
    "--hv-control-ring": readable(blend(controlSelected, tokens["--hv-sage"], 0.12), [surface, controlSelected], 1.6),
  });
  return tokens;
}

/** The four section accents in cycling order, plus rose (covers only). */
export const SECTION_ACCENT_NAMES = ["sage", "blue", "violet", "sand", "rose"] as const;

/** Constant tokens every palette carries unchanged (geometry, type, shadows). */
const constants = {
  "--shell-shadow": "0 1px 2px rgb(0 0 0 / 5%)", "--earth": "#2d2519",
  "--radius": "10px", "--ds-radius-card": "14px", "--radius-chip": "9px", "--font-ui": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, Arial, sans-serif",
  "--ds-sh-md": "0 8px 20px #0f172a0f", "--ds-sh-lg": "0 14px 32px #0f172a14", "--shadow-popover": "0 10px 24px #0f172a14, inset 0 1px #ffffff0d",
  "--shadow-color": "#000000",
} as const;

/** Moves `color` away from `away` (lighter if `away` is dark, darker if light) by `weight`, so its contrast with `away` only grows. */
const awayFrom = (color: string, away: string, weight: number) => blend(color, luminance(away) > 0.18 ? "#000000" : "#ffffff", weight);

/**
 * Primary fill per theme, where the founder chose one over the source palette. It drives --primary, --action-fill (white text), --ring and --chart-1;
 * text in the primary colour uses the same colour lifted to the link-ink rule (--brand-color).
 */
/** Founder decision, 3 Dec 2026: Facebook blue #1877F2 adjusted to #166FE5 for AA, with white text for the default theme's main buttons, Day and Night (4.73:1). */
export const PRIMARY_FILLS: Partial<Record<string, string>> = { original: "#166fe5" };

/** harvest-v2 semantic tokens for one theme and mode. Readability rules: body text 7:1 and supporting text 6:1, coloured ink 5.5:1, on every painted surface. */
export function harvestTokens(palette: SourcePalette, mode: Mode): Record<string, string> {
  const hv = prototypeTokens(palette, mode), p = palette[mode], dark = mode === "dark", original = palette.id === "original";
  const page = hv["--hv-bg"], card = hv["--hv-surface"], elevated = hv["--hv-elevated"];
  const raised = dark ? elevated : card;
  const sunken = original && dark ? elevated : blend(card, hv["--hv-fg"], dark ? 0.06 : 0.045);
  const sidebar = dark ? card : page, sidebarAccent = hv["--hv-selected"];
  const softs = ["primary-soft", "blue-soft", "violet-soft", "sand-soft", "rose-soft", "success-soft", "warning-soft", "danger-soft"].map((name) => hv["--hv-" + name]);
  const surfaces = [page, card, raised, sunken, sidebar, sidebarAccent, hv["--hv-field-bg"], ...softs];
  const lift = (name: string, minimum: number) => readable(hv["--hv-" + name], surfaces, minimum);
  const text = lift("fg", 7), muted = lift("muted", 6);
  const accent = Object.fromEntries(SECTION_ACCENT_NAMES.map((name) => [name, lift(name, 5.5)])) as Record<(typeof SECTION_ACCENT_NAMES)[number], string>;
  const success = lift("success", 5.5), warning = lift("warning", 5.5), danger = lift("danger", 5.5);
  const fill = PRIMARY_FILLS[palette.id];
  const brand = fill ? readable(fill, surfaces, 5.5) : accent.sage, actionFill = fill ?? hv["--hv-primary"];
  const actionFillForeground = fill ? "#ffffff" : readable(hv["--hv-on-primary"], [actionFill]);
  const actionForeground = readable(p["primary-foreground"] || text, [brand]);
  const border = p.border, input = [p.input || border, border].sort((a, b) => contrast(b, card) - contrast(a, card))[0];
  // Five distinct series colours at 3:1 on the card, page and muted fill (source chart-1..5, lifted like the prototype lifts ink).
  const charts: string[] = [];
  for (const seed of [fill ?? p["chart-1"], p["chart-2"], p["chart-3"], p["chart-4"], p["chart-5"]].map((c, i) => c || [accent.sage, accent.blue, accent.violet, accent.sand, accent.rose][i])) {
    let next = readable(seed, [card, page, sunken], 3);
    for (let step = 1; charts.includes(next) && step < 20; step++) next = readable(blend(seed, text, step * 0.08), [card, page, sunken], 3);
    charts.push(next);
  }
  // Five artwork families (campaign and catalogue type pictures) seeded from the section accents sage, blue, violet, sand and rose (one accent set,
  // founder 3 Dec 2026), as gradients with readable line ink.
  const art: Record<string, string> = {};
  const seeds = [accent.sage, accent.blue, accent.violet, accent.sand, accent.rose];
  seeds.forEach((seed, i) => {
    const slot = i + 1, used = Object.entries(art).filter(([token]) => token.endsWith("-from")).map(([, value]) => value);
    let from = blend(card, seed, dark ? 0.45 : 0.55);
    // Two seeds can lift to the same ink (Amber Hearth's grey chart-4 and chart-5); shift the later family toward sage so the five stay distinct.
    for (let step = 1; used.includes(from) && step < 20; step++) from = blend(blend(card, seed, dark ? 0.45 : 0.55), accent.sage, step * 0.1);
    const to = dark ? blend(seed, "#000000", 0.6) : blend(seed, "#000000", 0.3);
    Object.assign(art, { [`--art-${slot}-from`]: from, [`--art-${slot}-to`]: to, [`--art-${slot}-glow`]: dark ? seed : blend(card, seed, 0.2), [`--art-${slot}-ink`]: readable(dark ? text : "#ffffff", [to], 3) });
  });
  // Illustration system (founder exception, 11 Dec 2026): thin lines in the theme's olive (its sage accent warmed slightly toward its sand), one gold accent
  // (its chart-4, the sand series), on a soft disc tinted toward the sage. Lines and accent keep 3:1 on the disc, the card and the page.
  const illustrationBackdrop = blend(card, accent.sage, dark ? 0.16 : 0.15);
  const illustrationSurfaces = [illustrationBackdrop, card, page, raised];
  const illustrationLine = readable(blend(accent.sage, accent.sand, 0.3), illustrationSurfaces, 4.5);
  const illustrationAccent = readable(p["chart-4"] || accent.sand, illustrationSurfaces, 3);
  return {
    "--illustration-line": illustrationLine, "--illustration-accent": illustrationAccent, "--illustration-backdrop": illustrationBackdrop,
    "--shell-canvas": page, "--shell-panel": page, "--shell-shadow": constants["--shell-shadow"],
    "--brand-color": brand, "--earth": constants["--earth"],
    "--surface": page, "--surface-raised": raised, "--surface-card": card, "--surface-sunken": sunken, "--surface-tint": sunken, "--surface-chip": sunken,
    "--text-strong": text, "--text-body": text, "--text-muted": muted, "--text-faint": muted,
    "--border-default": border, "--border-hairline": border, "--border-subtle": input,
    "--sidebar": sidebar, "--sidebar-accent": sidebarAccent, "--sidebar-hover": sunken, "--sidebar-border": border,
    "--radius": constants["--radius"], "--ds-radius-card": constants["--ds-radius-card"], "--radius-chip": constants["--radius-chip"], "--font-ui": constants["--font-ui"],
    "--ds-sh-md": constants["--ds-sh-md"], "--ds-sh-lg": constants["--ds-sh-lg"], "--shadow-popover": constants["--shadow-popover"],
    "--destructive": danger, "--destructive-foreground": readable(dark ? page : "#ffffff", [danger]),
    "--category-green-tint": hv["--hv-success-soft"], "--category-green-ink": success, "--success": success,
    "--category-amber-tint": hv["--hv-warning-soft"], "--category-amber-ink": warning,
    "--overlay": hv["--hv-scrim"], "--action-hover": awayFrom(actionFill, actionFillForeground, 0.1), "--ring": fill ?? brand, "--shadow-color": constants["--shadow-color"],
    "--action-foreground": actionForeground, "--primary": fill ?? brand, "--primary-foreground": fill ? "#ffffff" : actionForeground,
    "--chart-1": charts[0], "--chart-2": charts[1], "--chart-3": charts[2], "--chart-4": charts[3], "--chart-5": charts[4],
    "--action-fill": actionFill, "--action-fill-foreground": actionFillForeground,
    // The prototype's phone controls (section and page pills, chips, the round dock button): its --hv-control-* rules, unchanged.
    "--control-surface": hv["--hv-control-surface"], "--control-border": hv["--hv-control-border"], "--control-selected": hv["--hv-control-selected"],
    "--control-ring": hv["--hv-control-ring"], "--control-fg": hv["--hv-control-fg"], "--control-muted": hv["--hv-control-muted"],
    "--accent-primary": accent.sage, "--accent-primary-soft": hv["--hv-primary-soft"],
    // One accent set for the whole app (founder, 3 Dec 2026, plan question 6): the wizard's supporting tones are the section accents sage, blue, violet.
    "--accent-support-1": accent.sage, "--accent-support-1-soft": hv["--hv-primary-soft"],
    "--accent-support-2": accent.blue, "--accent-support-2-soft": hv["--hv-blue-soft"],
    "--accent-support-3": accent.violet, "--accent-support-3-soft": hv["--hv-violet-soft"],
    ...Object.fromEntries(SECTION_ACCENT_NAMES.flatMap((name) => [[`--accent-${name}`, accent[name]], [`--accent-${name}-soft`, hv[`--hv-${name === "sage" ? "primary" : name}-soft`]]])),
    ...art,
  };
}

const camel = (id: string) => id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
export function buildThemeRegistry() {
  return Object.fromEntries(sourcePalettes.map((palette) => [palette.id, { labelKey: camel(palette.id), light: harvestTokens(palette, "light"), dark: harvestTokens(palette, "dark") }]));
}
