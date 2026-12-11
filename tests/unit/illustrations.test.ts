import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Illustration, illustrationSizes } from "../../src/components/illustration/illustration";
import { illustrationGroups, illustrationNames, illustrations, isIllustrationName } from "../../src/components/illustration/illustrations";
import { objectiveIllustration } from "../../src/components/ads/objective-art";
import { templateCover } from "../../src/components/crm/forms/template-icons";
import { adGoals } from "../../src/lib/ads/ads";

// The illustration system (founder exception, 11 Dec 2026): one registry, one SVG component per picture, colours only from theme tokens.
const artDir = join(__dirname, "../../src/components/illustration/art");
const artFiles = readdirSync(artDir).filter((file) => file.endsWith(".tsx") && file !== "shared.tsx");
const required = [
  "emptyList", "emptyPeople", "emptyFiles", "emptyEvents", "emptyMessages", "emptyGiving", "emptyCourses", "emptyCommunity", "emptySearch",
  "success", "error", "noAccess", "offline", "notFound",
  "coverBlank", "coverMeetingNotes", "coverSermonNotes", "coverPlan", "coverSignUp", "coverPrayerRequest", "coverVolunteer",
  "coverAnnouncement", "coverWeeklyUpdate", "coverEventInvite",
];

describe("illustration registry", () => {
  it("names every required picture and one picture per Ads objective", () => {
    for (const name of required) expect(isIllustrationName(name), name).toBe(true);
    for (const goal of adGoals) expect(isIllustrationName(objectiveIllustration[goal]), goal).toBe(true);
    expect(new Set(adGoals.map((goal) => objectiveIllustration[goal])).size).toBe(adGoals.length);
    expect(Object.values(templateCover).every(isIllustrationName)).toBe(true);
  });
  it("has one art file per picture and puts every picture in exactly one preview group", () => {
    expect(artFiles).toHaveLength(illustrationNames.length);
    const grouped = Object.values(illustrationGroups).flat();
    expect([...grouped].sort()).toEqual([...illustrationNames].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });
  it.each(illustrationNames)("%s renders decorative inline SVG at every size, coloured only by tokens", (name) => {
    for (const size of Object.keys(illustrationSizes) as (keyof typeof illustrationSizes)[]) {
      const html = renderToStaticMarkup(createElement(Illustration, { name, size }));
      expect(html).toMatch(/^<svg [^>]*aria-hidden="true"[^>]*role="presentation"/);
      expect(html).toContain(`width="${illustrationSizes[size]}"`);
      expect(html).toContain("var(--illustration-backdrop)");
      expect(html).toContain("var(--illustration-accent)");
      expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(|<image|href=/i);
      expect(html).not.toMatch(/<text/);
    }
    expect(illustrations[name]).toBeTypeOf("function");
  });
  it("keeps hex and named colours out of every art file", () => {
    for (const file of [...artFiles, "shared.tsx"]) {
      const source = readFileSync(join(artDir, file), "utf8");
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, file).not.toMatch(/\b(?:fill|stroke)="(?!none)[a-z]+"/);
      expect(source, file).not.toMatch(/rgb\(|hsl\(|oklch\(/);
    }
  });
});
