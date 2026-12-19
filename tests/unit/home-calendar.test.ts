import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { calendarAddEventHref } from "../../src/server/home-calendar";

describe("Home Calendar + Event link", () => {
  const on = { NODE_ENV: "development" }, off = { NODE_ENV: "production" };
  it("is offered to people who manage communities while events are on", () => {
    expect(calendarAddEventHref("t1", "owner", on)).toBe("/workspaces/t1/events/new");
  });
  it("is hidden when events are off, whatever the role", () => {
    expect(calendarAddEventHref("t1", "owner", off)).toBeNull();
    expect(calendarAddEventHref("t1", "admin", off)).toBeNull();
  });
  it("is hidden from people who cannot manage communities", () => {
    expect(calendarAddEventHref("t1", "viewer", on)).toBeNull();
  });
});
