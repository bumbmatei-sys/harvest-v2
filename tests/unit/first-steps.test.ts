import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { audiences } from "../../src/lib/audience";
import { goalIds } from "../../src/lib/first-run";
import { firstStepIds, nextStepIds, nextStepsAtLeast, nextTable, stepCount, stepIds, stepNeeds, stepPaths, stepTable } from "../../src/lib/first-steps";

const goals = [...goalIds, null], types = [...audiences, null];

describe("First steps by goal and ministry type", () => {
  it("gives every goal and type four known steps, none twice", () => {
    for (const goal of goals) for (const type of types) {
      const steps = firstStepIds(goal, type);
      expect(steps, `${goal} ${type}`).toEqual(stepTable[goal ?? "skipped"][type ?? "none"]);
      expect(new Set(steps).size).toBe(stepCount);
      for (const step of steps) expect(stepIds).toContain(step);
    }
  });

  it("makes the type a real difference for the same goal", () => {
    expect(firstStepIds("connect", "church")).toContain("times");
    expect(firstStepIds("connect", "evangelist_missionary")).toEqual(expect.arrayContaining(["partners", "trip"]));
    expect(firstStepIds("giving", "ministry_nonprofit")).toEqual(expect.arrayContaining(["ways", "project"]));
  });

  it("replaces a step that cannot be opened from the no-type column, keeping four", () => {
    const without = (...closed: string[]) => (step: string) => !closed.includes(step);
    // A missionary's "partners" with the newsletter off: the next of the goal's no-type list takes its place.
    expect(firstStepIds("connect", "evangelist_missionary", without("partners"))).toEqual(["people", "trip", "followUp", "form"]);
    for (const goal of goals) for (const type of types) {
      const steps = firstStepIds(goal, type, without("ways", "gift", "receipt", "community", "post", "invite", "event", "share", "partners", "course", "page"));
      expect(steps, `${goal} ${type}`).toHaveLength(stepCount);
      expect(new Set(steps).size).toBe(stepCount);
    }
  });

  it("has a second list for every cell that repeats nothing from the first", () => {
    for (const goal of goals) for (const type of types) {
      const next = nextTable[goal ?? "skipped"][type ?? "none"];
      expect(next.length, `${goal} ${type}`).toBeGreaterThanOrEqual(nextStepsAtLeast);
      expect(new Set(next).size).toBe(next.length);
      for (const step of next) expect(stepTable[goal ?? "skipped"][type ?? "none"], `${goal} ${type} ${step}`).not.toContain(step);
    }
  });

  it("leaves out what is done or closed, and gives no second list with one step left", () => {
    const open = () => true;
    expect(nextStepIds("connect", "church", open, (step) => step === "page")).toEqual(["replies", "event"]);
    expect(nextStepIds("connect", "church", (step) => step !== "event", (step) => step === "page")).toEqual([]);
    expect(nextStepIds("community", null, open, (step) => step === "page")).toEqual([]);
  });

  it("has a screen, a permission and words for every step", () => {
    for (const step of stepIds) {
      expect(stepPaths[step]).toBeTruthy();
      expect(stepNeeds[step].permission).toBeTruthy();
      expect(messages.FirstSteps.steps[step].title).toBeTruthy();
    }
  });
});
