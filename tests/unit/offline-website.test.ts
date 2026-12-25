import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// On the website address the app keeps off the browser: no service worker, and no saved-files check (proxy.ts sets the header).
describe("the website address", () => {
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  it("runs neither the service worker nor the saved-files check", () => {
    expect(layout).toContain('const onWebsite = requestHeaders.get("x-harvest-website") === "1";');
    for (const part of ["RegisterServiceWorker", "OfflineAccessCheck"]) expect(layout.match(new RegExp(`.{15}<${part} />`, "g"))).toEqual([`{!onWebsite && <${part} />`]);
  });
});
