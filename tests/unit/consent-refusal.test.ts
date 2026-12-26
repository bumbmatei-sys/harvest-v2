import { describe, expect, it } from "vitest";
import { blockingRefusal } from "../../src/lib/consent-refusal";

const email = { purpose: "messaging", channel: "email", at: "2026-03-01T12:00:00.000Z" };
const sms = { purpose: "messaging", channel: "sms", at: "2026-04-01T12:00:00.000Z" };
const after = Date.parse("2026-05-01T12:00:00Z"), before = Date.parse("2026-02-01T12:00:00Z");

describe("which no stops a new yes", () => {
  it("lets a later yes clear the no of the same way, also when another way has a no", () => {
    expect(blockingRefusal([email, sms], "messaging", "email", after)).toBeUndefined();
    expect(blockingRefusal([email, sms], "messaging", "sms", after)).toBeUndefined();
  });
  it("stops a yes dated before the no of that way", () => {
    expect(blockingRefusal([email, sms], "messaging", "email", before)).toBe(email);
  });
  it("stops a yes by a way with no no of its own while another way has one", () => {
    expect(blockingRefusal([email], "messaging", "sms", after)).toBe(email);
  });
  it("ignores a no for another purpose", () => {
    expect(blockingRefusal([email], "marketing", "email", before)).toBeUndefined();
  });
});
