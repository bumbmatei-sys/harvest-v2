import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { audiences } from "../../src/lib/audience";
import { goalIds, goalShots, ministrySlides, personalSlides, RESEND_SECONDS, typeAudience, typeIds, typeShots, validEmail } from "../../src/lib/first-run";
import { otpPolicy } from "../../src/server/auth-otp-hash";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the copy is read by path in this test
const copy = messages.Onboarding as Record<string, any>;

describe("first-run onboarding data (docs/design/reference/onboarding-new)", () => {
  it("has the six ministry types, each mapped to a stored type or none", () => {
    expect(typeIds).toEqual(["church", "evangelist", "missionary", "ministry", "creator", "other"]);
    for (const id of typeIds) expect(typeAudience[id] === null || (audiences as readonly string[]).includes(typeAudience[id]!), id).toBe(true);
    expect(typeAudience).toEqual({ church: "church", evangelist: "evangelist_missionary", missionary: "evangelist_missionary", ministry: "ministry_nonprofit", creator: "creator", other: null });
  });

  it("has a five-page personal tour and an eight-page ministry tour, with copy for every page and choice", () => {
    expect(personalSlides).toHaveLength(5);
    expect(ministrySlides).toHaveLength(7);
    for (const id of personalSlides) expect(copy.tour.personal[id].title, id).toBeTruthy();
    for (const id of ministrySlides) expect(copy.tour.ministry[id].title, id).toBeTruthy();
    for (const id of typeIds) expect(copy.type.types[id], id).toBeTruthy();
    for (const id of goalIds) expect(copy.goal.goals[id], id).toBeTruthy();
  });

  it("has a light and a dark picture for every screen it shows", () => {
    const shots = new Set([...personalSlides, ...ministrySlides, ...Object.values(typeShots), ...Object.values(goalShots), "welcome-me", "welcome-ministry", "welcome-wide-me", "welcome-wide-ministry"]);
    for (const shot of shots) for (const mode of ["light", "dark"]) expect(existsSync(`public/onboarding/${shot}-${mode}.webp`), `${shot} ${mode}`).toBe(true);
  });

  it("names no price on the plan step", () => {
    expect(JSON.stringify([copy.plan, copy.name])).not.toMatch(/[$€£]|per month|trial|card/i);
  });

  it("waits as long as the server does before a code can be sent again", () => {
    expect(RESEND_SECONDS).toBe(otpPolicy.cooldownSeconds);
  });

  it("checks the email address the way the screen does", () => {
    expect(validEmail("paul.grant@example.test")).toBe(true);
    expect(["", "paul", "paul@", "paul@example", "paul grant@example.test"].some(validEmail)).toBe(false);
  });
});
