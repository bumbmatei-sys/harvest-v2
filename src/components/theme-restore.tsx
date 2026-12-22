"use client";

import { useLayoutEffect } from "react";
import { applyTheme, type BrandTheme } from "@/lib/theme";

/**
 * The theme is set on <html> by a script in <head>. When a page fails on the server, or answers not found from inside a ministry, the browser draws the
 * document again and that script does not run, so the person lost dark mode and their palette. This puts them back when they are missing.
 */
export function ThemeRestore({ brand }: { brand: BrandTheme }) {
  useLayoutEffect(() => { if (!document.documentElement.dataset.theme) applyTheme(brand); }, [brand]);
  return null;
}
