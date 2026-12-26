import { describe, expect, it } from "vitest";
import { daysAgo, inboxStamp } from "@/lib/inbox-time";

// New York (UTC-5 in December), with messages close to local midnight where the UTC day differs from the local one.
const zone = "America/New_York";
const show = (at: string, now: string) => {
  const stamp = inboxStamp(new Date(at), new Date(now), zone);
  return stamp === "yesterday" ? "Yesterday" : new Intl.DateTimeFormat("en-US", stamp).format(new Date(at));
};

describe("inbox row time in the viewer's zone", () => {
  it("shows a message from today 9 PM as 9 PM, not the next day's UTC time", () => {
    expect(show("2026-12-23T02:00:00Z", "2026-12-23T04:30:00Z")).toBe("9:00 PM");
  });
  it("counts days in the viewer's zone: Sunday 9 PM is Sunday", () => {
    expect(show("2026-12-21T02:00:00Z", "2026-12-23T17:00:00Z")).toBe("Sunday");
  });
  it("turns to Yesterday at local midnight", () => {
    expect(show("2026-12-23T04:59:00Z", "2026-12-23T05:01:00Z")).toBe("Yesterday");
    expect(daysAgo(new Date("2026-12-23T04:59:00Z"), new Date("2026-12-23T05:01:00Z"), "UTC")).toBe(0);
  });
  it("shows the day and month after a week", () => {
    expect(show("2026-12-10T17:00:00Z", "2026-12-23T17:00:00Z")).toBe("Dec 10");
  });
});
