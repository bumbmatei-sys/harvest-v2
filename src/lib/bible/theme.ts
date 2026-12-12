import { READING_THEMES } from "@/lib/theme-registry";
import type { HighlightColor, ReadingThemeId } from "./types";

/** The reading page's colour variables for a theme; `app` keeps the app's own tokens (light or dark). */
export function readingThemeVars(theme: ReadingThemeId): Record<string, string> {
  if (theme === "app") return { "--reading-bg": "var(--background)", "--reading-fg": "var(--foreground)", "--reading-muted": "var(--muted-foreground)", "--reading-surface": "var(--card)", "--reading-border": "var(--border)" };
  const colors = READING_THEMES[theme];
  return { "--reading-bg": colors.background, "--reading-fg": colors.foreground, "--reading-muted": colors.muted, "--reading-surface": colors.surface, "--reading-border": colors.border };
}
export const READING_VAR_NAMES = ["--reading-bg", "--reading-fg", "--reading-muted", "--reading-surface", "--reading-border"] as const;

/** Highlight fills and swatches from the theme's section accents (no raw colours). */
export const highlightFill: Record<HighlightColor, string> = {
  sage: "bg-accent-sage/30", sand: "bg-accent-sand/30", blue: "bg-accent-blue/30", violet: "bg-accent-violet/30", rose: "bg-accent-rose/30",
};
export const highlightSwatch: Record<HighlightColor, string> = {
  sage: "bg-accent-sage/70", sand: "bg-accent-sand/70", blue: "bg-accent-blue/70", violet: "bg-accent-violet/70", rose: "bg-accent-rose/70",
};
