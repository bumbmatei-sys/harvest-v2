import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { choiceArt, personalArt, tourArt } from "@/components/onboarding/art";

// The onboarding pictures are the founder's approved drawings, shape for shape: the app's markup is compared with the pages the drawing code wrote.
const folder = "docs/design/reference/onboarding-new";
/** Gradient and clip ids are numbered as they are painted; only their order differs. */
const plain = (markup: string) => markup.replace(/\b[ck]\d+(s|l|g\d)?\b/g, "ID");
const drawn = (file: string) => [...readFileSync(`${folder}/${file}.html`, "utf8").matchAll(/<svg class="c" width="390" height="\d+"><g transform="translate\(0 \d+\)">([\s\S]*?)<\/g><\/svg><div class="t">/g)].map((match) => plain(match[1]!));
const made = (art: string) => plain(art.replace(/^<defs>[\s\S]*?<\/defs>/, ""));

describe("onboarding pictures", () => {
  it.each([
    ["ministry-final/tour-light", (["home", "person", "finance", "social", "page", "products", "community", "browser"] as const).map((id) => tourArt(id).art)],
    ["ministry-final/roles-goals-light", (["Church", "Evangelist", "Missionary", "Nonprofit", "Creator", "Other", "Connect", "Events", "Giving", "Community"] as const).map((id) => choiceArt(id).art)],
    ["personal-final/tour-light", (["bible", "church", "together", "learn", "serve"] as const).map((id) => personalArt(id).art)],
  ])("draws %s exactly", (file, arts) => {
    const screens = drawn(file);
    expect(screens).toHaveLength(arts.length);
    for (const [index, art] of arts.entries()) expect(made(art), `${file} screen ${index + 1}`).toBe(screens[index]);
  });
});
