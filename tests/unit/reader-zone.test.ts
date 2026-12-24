import { expect, test } from "vitest";
import { narrowFrom, readerZoneFrom, takesPlace } from "@/lib/reader-zone";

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

test("the server draws for the screen of last time, else for what the browser says it is", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
  expect(narrowFrom("0", "?1", iphone)).toBe(false);
  expect(narrowFrom("1", "?0", "")).toBe(true);
  expect(narrowFrom(undefined, "?1", "")).toBe(true);
  expect(narrowFrom(undefined, "?0", iphone)).toBe(false);
  expect(narrowFrom(undefined, null, iphone)).toBe(true);
  expect(narrowFrom(undefined, null, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe(false);
});
