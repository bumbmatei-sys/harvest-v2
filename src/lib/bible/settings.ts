import { LINE_SPACINGS, READING_FONTS, READING_THEME_IDS, type LineSpacing, type ReadingFont, type ReadingSettings } from "./types";

export const FONT_SIZE = { min: 14, max: 30, step: 2, default: 20 } as const;
export const DEFAULT_READING_SETTINGS: ReadingSettings = { version: "KJV", fontSize: FONT_SIZE.default, lineSpacing: "comfortable", font: "serif", theme: "app", continuousScroll: true };
export const LINE_HEIGHT: Record<LineSpacing, number> = { compact: 1.5, comfortable: 1.75, roomy: 2 };

/**
 * The reading fonts. Every one is under the SIL Open Font License 1.1 and is served by Harvest itself (no font service at runtime):
 * Geist Serif from the `geist` package already used for the interface, Literata through next/font (downloaded at build time and self-hosted),
 * Inter from `@fontsource/inter`, already loaded for the interface.
 */
export const READING_FONT_META: Record<ReadingFont, { name: string; licence: "OFL-1.1"; source: string }> = {
  serif: { name: "Geist Serif", licence: "OFL-1.1", source: "geist (npm) 1.9.0" },
  literata: { name: "Literata", licence: "OFL-1.1", source: "Google Fonts via next/font, self-hosted at build" },
  sans: { name: "Inter", licence: "OFL-1.1", source: "@fontsource/inter" },
};

const pick = <T extends string>(values: readonly T[], value: unknown, fallback: T): T => values.includes(value as T) ? value as T : fallback;
/** Settings read from storage or the server, with anything unknown or out of range put back to the default. */
export function normaliseSettings(value: unknown): ReadingSettings {
  const input = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof ReadingSettings, unknown>>;
  const size = typeof input.fontSize === "number" && Number.isFinite(input.fontSize) ? Math.round(input.fontSize) : FONT_SIZE.default;
  return {
    version: typeof input.version === "string" && /^[A-Z0-9]{2,12}$/.test(input.version) ? input.version : DEFAULT_READING_SETTINGS.version,
    fontSize: Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size)),
    lineSpacing: pick(LINE_SPACINGS, input.lineSpacing, DEFAULT_READING_SETTINGS.lineSpacing),
    font: pick(READING_FONTS, input.font, DEFAULT_READING_SETTINGS.font),
    theme: pick(READING_THEME_IDS, input.theme, DEFAULT_READING_SETTINGS.theme),
    continuousScroll: typeof input.continuousScroll === "boolean" ? input.continuousScroll : DEFAULT_READING_SETTINGS.continuousScroll,
  };
}
export const stepFontSize = (size: number, direction: 1 | -1) => Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size + direction * FONT_SIZE.step));
