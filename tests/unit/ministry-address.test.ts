import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";

it.each(["", "/photo", "/banner", "/click", "/message", "/gallery/a", "/qr", "/give", "/events/abc12345", "/events/abc12345/rsvp"])("keeps the handle suffix %s and query", async suffix => {
  const old = new NextRequest("https://example.test/l/grace" + suffix + "?test=1");
  const result = await proxy(old);
  expect(result.status).toBe(301);
  const target = "https://example.test/@grace" + suffix + "?test=1";
  expect(result.headers.get("location")).toBe(target);
  expect((await proxy(new NextRequest(target))).headers.get("location")).toBeNull();
});
