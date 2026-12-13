import { sharedMessage } from "../i18n/errors";
import { BRAND_THEMES, DEFAULT_BRAND_THEME, isBrandTheme, RENAMED_BRAND_THEMES, themeRegistry, type BrandTheme, type ColorMode } from "./theme-registry";
export { BRAND_THEMES, DEFAULT_BRAND_THEME, themeRegistry, type BrandTheme, type ColorMode } from "./theme-registry";
/** Day (`light`), Night (`dark`) or System (follows the device). Independent of the theme. */
export type ModePreference = ColorMode | "system";
export const MODE_PREFERENCES = ["light", "dark", "system"] as const satisfies readonly ModePreference[];
export const isModePreference = (value: unknown): value is ModePreference => typeof value === "string" && (MODE_PREFERENCES as readonly string[]).includes(value);
/** The current id for a saved id that was dropped (Harvest, Studio → Original) or renamed (Claude → Terracotta, and so on); null otherwise. */
export const renamedBrandTheme = (value: unknown): BrandTheme | null => typeof value === "string" && Object.hasOwn(RENAMED_BRAND_THEMES, value) ? RENAMED_BRAND_THEMES[value as keyof typeof RENAMED_BRAND_THEMES] : null;
/** A person's saved theme wins (a dropped or renamed one moves to its replacement); otherwise the ministry default, otherwise Original. */
export function resolveBrandTheme(user: unknown, workspace: unknown): BrandTheme {
  if (isBrandTheme(user)) return user;
  const moved = renamedBrandTheme(user);
  if (moved) return moved;
  if (isBrandTheme(workspace)) return workspace;
  return renamedBrandTheme(workspace) ?? DEFAULT_BRAND_THEME;
}

export function contrastRatio(first: string, second: string) {
  function luminance(hex: string) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(sharedMessage("Errors.expectedHexColor"));
    const [r, g, b] = [1, 3, 5].map((offset) => {
      const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  }
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
export function actionForeground(color: string) {
  const dark = themeRegistry[DEFAULT_BRAND_THEME].light["--earth"];
  return contrastRatio(color, dark) >= 4.5 ? dark.toUpperCase() : themeRegistry[DEFAULT_BRAND_THEME].light["--destructive-foreground"].toUpperCase();
}

// Only validated enum values are interpolated. Executes in <head> before body paint. A saved dropped or renamed theme is rewritten to its replacement.
export function themeBootstrap(workspace: BrandTheme = DEFAULT_BRAND_THEME) {
  return `(function(){var brands=${JSON.stringify(BRAND_THEMES)},renamed=${JSON.stringify(RENAMED_BRAND_THEMES)},d=document.documentElement,w=${JSON.stringify(resolveBrandTheme(null, workspace))},u=null,m=null;try{u=localStorage.getItem('harvest-brand-theme');m=localStorage.getItem('harvest-color-mode');if(u&&Object.prototype.hasOwnProperty.call(renamed,u)){u=renamed[u];localStorage.setItem('harvest-brand-theme',u)}}catch(e){}d.dataset.workspaceTheme=w;d.dataset.brandOverride=brands.includes(u)?u:'';d.dataset.modeOverride=m==='light'||m==='dark'||m==='system'?m:'';d.dataset.brandTheme=brands.includes(u)?u:w;d.dataset.theme=m==='light'||m==='dark'?m:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');d.classList.toggle('dark',d.dataset.theme==='dark')})()`;
}

/** Applies the ministry default and the person's saved choices. `brand: "default"` follows the ministry; `mode: "system"` follows the device. */
export function applyTheme(workspace?: BrandTheme, preference?: { brand?: BrandTheme | "default"; mode?: ModePreference }) {
  const root = document.documentElement;
  if (workspace) root.dataset.workspaceTheme = workspace;
  let user: string | null = root.dataset.brandOverride ?? null, mode: string | null = root.dataset.modeOverride ?? null;
  try {
    user = localStorage.getItem("harvest-brand-theme"); mode = localStorage.getItem("harvest-color-mode");
    const moved = renamedBrandTheme(user);
    if (moved) { user = moved; localStorage.setItem("harvest-brand-theme", user); }
  } catch { /* Storage may be unavailable. Workspace defaults still work. */ }
  if (preference?.brand) user = preference.brand === "default" ? null : preference.brand;
  if (preference?.mode) mode = preference.mode;
  root.dataset.brandOverride = isBrandTheme(user) ? user : "";
  root.dataset.modeOverride = isModePreference(mode) ? mode : "";
  root.dataset.brandTheme = resolveBrandTheme(user, root.dataset.workspaceTheme);
  root.dataset.theme = mode === "light" || mode === "dark" ? mode : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  root.classList.toggle("dark", root.dataset.theme === "dark");
  window.dispatchEvent(new Event("harvest-theme-change"));
}
