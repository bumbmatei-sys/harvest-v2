import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sourceFiles } from "../../scripts/source-guards";

// No readable text below 12px. Checks Tailwind arbitrary sizes (text-[11px], text-[0.6875rem]),
// CSS font-size (including email HTML inside template literals) and inline style fontSize.
// rem converts at the browser default of 16px; anything under 12px is reported as file:line.
const px = (value: string, unit: string) => (unit === "rem" ? parseFloat(value) * 16 : parseFloat(value));

function findOffenders(): string[] {
  const offenders = new Set<string>();
  for (const file of sourceFiles("src")) {
    readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      const at = `${file}:${index + 1}`;
      for (const m of line.matchAll(/text-\[(\d+(?:\.\d+)?)(px|rem)\]/g)) if (px(m[1], m[2]) < 12) offenders.add(at);
      for (const m of line.matchAll(/font-size:\s*(\d+(?:\.\d+)?)(px|rem)/g)) if (px(m[1], m[2]) < 12) offenders.add(at);
      for (const m of line.matchAll(/\bfontSize:\s*(\d+(?:\.\d+)?)/g)) if (parseFloat(m[1]) < 12) offenders.add(at);
      for (const m of line.matchAll(/\bfontSize:\s*["'](\d+(?:\.\d+)?)px["']/g)) if (parseFloat(m[1]) < 12) offenders.add(at);
      for (const m of line.matchAll(/\bfontSize:\s*["'](\d+(?:\.\d+)?)rem["']/g)) if (parseFloat(m[1]) * 16 < 12) offenders.add(at);
    });
  }
  return [...offenders];
}

/** Offenders that are genuinely not readable text, keyed by file:line as reported above, each with its reason. */
const ALLOWLIST: Record<string, string> = {
  "src/components/social/review-dialog.tsx:31": "RingMark's inner span holds the platform SVG logo, not text.",
  "src/components/social/delivery-results.tsx:24": "RingMark's inner span holds the platform SVG logo, not text.",
  "src/lib/email/parts/older.ts:102": "Email spacer div is aria-hidden and holds only &nbsp;.",
  "src/lib/email/render.ts:182": "Hidden email preheader (display:none) is never visible text.",
};

describe("minimum text size", () => {
  it("no readable text below 12px in src", () => {
    const offenders = findOffenders().filter((offender) => !(offender in ALLOWLIST));
    expect(offenders).toEqual([]);
  }, 30_000);
  it("every allowlist entry still corresponds to a real exempt offender", () => {
    const found = new Set(findOffenders());
    for (const entry of Object.keys(ALLOWLIST)) expect(found.has(entry), entry).toBe(true);
  }, 30_000);
});
