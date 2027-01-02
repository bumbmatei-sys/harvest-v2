import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Founder, 30 Dec 2026: a main button is the brand colour, never black. The parts' default variant paints it, so no screen repaints a button with the
// text colour, and no stylesheet rule does it for drawers and dialogs.
const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)]);
const sources = files("src").filter((path) => /\.(tsx?|css)$/.test(path)).map((path) => [path, readFileSync(path, "utf8")] as const);
const black = /(?<![\w:/-])(?:lg:)?bg-(?:foreground|\[var\(--st-text\)\])(?![\w/-])/;

describe("main buttons are the brand colour", () => {
  it("paints no button with the text colour", () => {
    const found = sources.flatMap(([path, text]) => text.split("\n").flatMap((line, index) =>
      black.test(line) && /<Button\b|newMeeting\(|const dark =/.test(line) ? [`${path}:${index + 1}`] : []));
    expect(found).toEqual([]);
  });

  it("has no stylesheet rule that turns a main button black", () => {
    const found = sources.filter(([path]) => path.endsWith(".css")).flatMap(([path, text]) => text.split("\n")
      .filter((line) => /(data-variant="default"|\.cp-primary)/.test(line) && /background(-color)?: var\(--foreground\)/.test(line)).map(() => path));
    expect(found).toEqual([]);
  });
});

describe("a choice that loses something is red", () => {
  it("asks no leave or discard question with a blue answer", () => {
    // The shared dialog is red unless a screen calls it harmless: leaving and discarding throw words away.
    // One dialog's own words and props: from its opening tag to what it does when confirmed.
    const found = sources.flatMap(([path, text]) => (text.match(/<ConfirmDialog\b[\s\S]*?onConfirm=/g) ?? [])
      .filter((dialog) => dialog.includes('tone="neutral"') && /leaveTitle|discardTitle/.test(dialog)).map(() => path));
    expect(found).toEqual([]);
  });

  it("gives the Leave button of a hand-built question the red variant", () => {
    const found = sources.flatMap(([path, text]) => text.split("\n").flatMap((line, index) =>
      /<AlertDialogAction(?![^>]*variant="destructive")[^>]*onClick=\{leave\}/.test(line) ? [`${path}:${index + 1}`] : []));
    expect(found).toEqual([]);
  });
});
