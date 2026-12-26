import { expect, it } from "vitest";
import { allEvents } from "../../src/lib/event-view";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const event = (id: string, day: number, status: "draft" | "published") => ({ id, status, startsAt: at(day), endsAt: at(day) });

it("lists what is coming, then drafts, then the past newest first, each once", () => {
  const now = Date.parse(at(15));
  const upcoming = [event("draft-soon", 16, "draft"), event("soon", 17, "published"), event("later", 20, "published")];
  const past = [event("old", 2, "published"), event("recent", 10, "published"), event("old-draft", 5, "draft"), event("soon", 17, "published")];
  expect(allEvents(upcoming, past, now).map((row) => row.id)).toEqual(["soon", "later", "draft-soon", "old-draft", "recent", "old"]);
});
