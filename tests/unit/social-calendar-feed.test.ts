import { describe, expect, it } from "vitest";
import { feedTitle, socialCalendarFile } from "../../src/server/social/calendar-feed";

describe("social calendar feed", () => {
  it("titles an event with the platform and the post's own title or first line only", () => {
    expect(feedTitle("youtube", "Sermon: week 3", "Long description\nmore")).toBe("YouTube: Sermon: week 3");
    expect(feedTitle("facebook", null, "\n  Sunday   at 10 \nsecond line")).toBe("Facebook: Sunday at 10");
    expect(feedTitle("instagram", "  ", "")).toBe("Instagram post");
    expect(feedTitle("facebook", null, "Tab\there\u0007bell")).toBe("Facebook: Tab here bell");
    const long = feedTitle("twitter", null, "é".repeat(200));
    expect([...long]).toHaveLength(3 + 80);
    expect(long.endsWith("…")).toBe(true);
  });

  it("writes escaped, folded iCalendar text with stable ids and no post body", () => {
    const now = new Date("2026-12-01T10:00:00Z");
    const text = socialCalendarFile("Grace; Church", [{ id: "11111111-1111-4111-8111-111111111111", platform: "facebook", title: null,
      content: "Hello, world; see you\nHIDDENTEXT second line", scheduledFor: "2026-12-02T09:30:00Z", updatedAt: "2026-12-01T08:00:00Z", version: 3 }], "t", now);
    expect(text.split("\r\n").every(line => Buffer.byteLength(line) <= 75)).toBe(true);
    const body = text.replaceAll("\r\n ", "");
    expect(body).toContain("X-WR-CALNAME:Grace\\; Church social posts");
    expect(body).toContain("SUMMARY:Facebook: Hello\\, world\\; see you");
    expect(body).toContain("DTSTART:20261202T093000Z\r\nDTEND:20261202T094500Z");
    expect(body).toContain("UID:11111111-1111-4111-8111-111111111111.t@social.harvest");
    expect(body).toContain("SEQUENCE:3");
    expect(body).not.toContain("HIDDENTEXT");
    expect(body.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(socialCalendarFile("Grace", [], "t", now)).not.toContain("BEGIN:VEVENT");
  });
});
