import { expect, it } from "vitest";
import { daysToDeadline } from "../../src/lib/privacy-days";

const at = (value: string) => new Date(value);
const days = (deadline: string, now: string, zone = "UTC") => daysToDeadline(at(deadline), Date.parse(now), zone);

it("counts calendar days, so a request that was due yesterday is late", () => {
  expect(days("2026-12-24T15:00:00Z", "2026-12-25T14:00:00Z")).toBe(-1);
  expect(days("2026-12-25T23:00:00Z", "2026-12-25T14:00:00Z")).toBe(0);
  expect(days("2026-12-25T01:00:00Z", "2026-12-25T14:00:00Z")).toBe(0);
  expect(days("2026-12-26T15:00:00Z", "2026-12-25T14:00:00Z")).toBe(1);
  expect(days("2026-12-26T00:05:00Z", "2026-12-25T23:55:00Z")).toBe(1);
});

it("counts the days where the ministry is", () => {
  // Already the 26th in Auckland, still the 25th in Los Angeles.
  expect(days("2026-12-26T12:00:00Z", "2026-12-25T23:00:00Z", "Pacific/Auckland")).toBe(1);
  expect(days("2026-12-26T02:00:00Z", "2026-12-25T23:00:00Z", "America/Los_Angeles")).toBe(0);
});
