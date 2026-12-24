import { expect, test } from "vitest";
import { readerZoneFrom, takesPlace } from "@/lib/reader-zone";

const at = new Date("2026-12-23T14:23:00Z");
const print = (reader: string | undefined, zone: string) => new Intl.DateTimeFormat("en-US", takesPlace(at, zone, reader)).format(at);

test("something that takes place keeps its own clock, naming the zone only when the reader's differs", () => {
  expect(print("Europe/Bucharest", "Europe/Bucharest")).toBe("Dec 23, 2026, 4:23 PM");
  expect(print("Europe/Athens", "Europe/Bucharest")).toBe("Dec 23, 2026, 4:23 PM");
  expect(print("America/Los_Angeles", "Europe/Bucharest")).toBe("Dec 23, 2026, 4:23 PM GMT+2");
  expect(print(undefined, "America/Los_Angeles")).toBe("Dec 23, 2026, 6:23 AM PST");
});

test("only a real zone is taken from the cookie", () => {
  expect(readerZoneFrom("Europe/Bucharest")).toBe("Europe/Bucharest");
  expect(readerZoneFrom("Moon/Base")).toBeUndefined();
  expect(readerZoneFrom(undefined)).toBeUndefined();
});
