import { expect, it } from "vitest";
import { clockLocaleFrom, formatClock } from "../../src/lib/clock";

const at = new Date("2026-03-10T16:56:00Z");
// Newer ICU puts a narrow no-break space before PM.
const plain = (value: string) => value.replace(/\s/g, " ");

it("shows the person's clock at the ministry's time", () => {
  expect(plain(formatClock(at, "en-US", "Europe/Bucharest"))).toBe("6:56 PM");
  expect(formatClock(at, "de-DE", "Europe/Bucharest")).toBe("18:56");
  expect(plain(formatClock(at, "en-US", "America/New_York"))).toBe("12:56 PM");
  expect(formatClock(at, "de-DE", "UTC")).toBe("16:56");
});

it("takes the region from the browser and the language from a saved choice", () => {
  expect(clockLocaleFrom(null, "de-DE,de;q=0.9,en;q=0.8")).toBe("de-DE");
  expect(clockLocaleFrom(null, "en-gb")).toBe("en-GB");
  expect(clockLocaleFrom("de", "en-US,de-AT;q=0.5")).toBe("de-AT");
  expect(clockLocaleFrom("de", "en-US")).toBe("de");
  for (const header of [null, "", "*", "!!"]) expect(clockLocaleFrom(null, header)).toBe("en-US");
});
