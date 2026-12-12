import { GeistSerif } from "geist/font/serif";
import { Literata } from "next/font/google";
import type { ReadingFont } from "./types";

/**
 * The reader's fonts (all SIL Open Font License 1.1; see READING_FONT_META in ./settings.ts). next/font downloads Literata at build time and serves
 * it from Harvest, so the reader makes no font-service request. Inter is the interface's own font (`@fontsource/inter`, loaded in the root layout).
 */
const literata = Literata({ subsets: ["latin"], style: ["normal", "italic"], display: "swap", variable: "--font-literata" });
/** Class names that define the font variables on the reader's root. */
export const readingFontVariables = `${GeistSerif.variable} ${literata.variable}`;
export const readingFontFamily: Record<ReadingFont, string> = {
  serif: "var(--font-geist-serif), ui-serif, Georgia, serif",
  literata: "var(--font-literata), ui-serif, Georgia, serif",
  sans: "Inter, var(--font-ui), ui-sans-serif, system-ui, sans-serif",
};
