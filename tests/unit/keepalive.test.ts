import { describe, expect, it } from "vitest";
import { keepaliveBudget, keepaliveFits, reserveKeepalive, utf8Bytes } from "../../src/lib/keepalive";

describe("keepalive budget", () => {
  it("measures bodies in UTF-8 bytes, not string length", () => {
    expect(utf8Bytes("abc")).toBe(3);
    expect(utf8Bytes("ăîșț")).toBe(8);
    expect(utf8Bytes("祈祷")).toBe(6);
    expect(utf8Bytes("🙏")).toBe(4);
  });
  it("refuses a multibyte body whose string length fits but whose bytes do not", () => {
    const body = JSON.stringify({ text: "ț".repeat(20_000) }); // about 20 000 characters, about 40 000 bytes
    expect(body.length).toBeLessThan(keepaliveBudget);
    expect(keepaliveFits(body)).toBe(false);
    expect(reserveKeepalive(body)).toBeNull();
    const near = JSON.stringify({ text: "ț".repeat(16_000) }); // about 32 000 bytes, just under the budget
    expect(utf8Bytes(near)).toBeLessThanOrEqual(keepaliveBudget);
    const release = reserveKeepalive(near);
    expect(release).not.toBeNull();
    release?.();
  });
  it("shares the budget between requests in flight and frees it once each is released (twice is harmless)", () => {
    const half = "x".repeat(keepaliveBudget / 2);
    const first = reserveKeepalive(half), second = reserveKeepalive(half);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(reserveKeepalive("x")).toBeNull();
    first?.(); first?.();
    expect(keepaliveFits(half)).toBe(true);
    expect(keepaliveFits(half + "x")).toBe(false);
    second?.();
    expect(keepaliveFits("x".repeat(keepaliveBudget))).toBe(true);
  });
});
