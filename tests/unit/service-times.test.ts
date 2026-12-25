import { describe, expect, it } from "vitest";
import { factBlock } from "../../src/lib/link-in-bio";
import { keptLines, typedDays } from "../../src/lib/service-times";

describe("typed service lines beside planned services (orchestrator decision, 24 Dec 2026)", () => {
  it("reads the weekdays a line names", () => {
    expect(typedDays("Wednesday prayer 7pm")).toEqual([3]);
    expect(typedDays("Sundays at 10:00")).toEqual([7]);
    expect(typedDays("Sat & Sun")).toEqual([6, 7]);
    expect(typedDays("Every week at sunrise")).toEqual([]);
  });
  it("replaces only the lines of a planned weekday, and keeps a line with no readable day", () => {
    const lines = ["Sunday 10:00", "Wednesday prayer 7pm", "First of the month", "Friday and Sunday youth"];
    expect(keptLines(lines, [{ day: 7 }])).toEqual(["Wednesday prayer 7pm", "First of the month", "Friday and Sunday youth"]);
    expect(keptLines(lines, [])).toEqual(lines);
  });
  it("applies to the ministry-wide lines and a location's own in the page's block", () => {
    const [block] = factBlock({ type: "services", id: "block001", title: "" }, { serviceTimes: ["Sunday 10:00", "Wednesday 19:00"],
      locations: [{ name: "Hall", serviceTimes: ["Sundays", "Monday youth"], services: [{ day: 7, time: "10:00", name: "Sunday service" }] }] });
    expect(block).toMatchObject({ groups: [{ times: ["Wednesday 19:00"], services: [] }, { times: ["Monday youth"], services: [{ day: 7 }] }] });
  });
});
