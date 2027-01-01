import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { templateDocument } from "../../src/lib/email/templates";
import { defaultBrand } from "../../src/lib/email/blocks";

// Tapping a part of the email chooses it where it stands. Before, the last part's tools left the page above it and it jumped 112px up from under the finger.
test.use({ reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 120_000 });
for (const [width, height] of [[390, 844], [1440, 900]] as const) test(`a tapped part stays where it is, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width, height });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const content = templateDocument("weekly-update", { ...defaultBrand, address: "12 Main Street" });
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/newsletter/campaigns`, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const parts = page.locator("[data-email-canvas] li[data-block-type]");
  const count = await parts.count(), moved: number[] = [];
  expect(count).toBeGreaterThan(8);
  // Down the letter and back up, one part after the next.
  for (const index of [...Array(count).keys(), ...[...Array(count).keys()].reverse()]) {
    const part = parts.nth(index);
    await part.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const before = (await part.boundingBox())!;
    await page.mouse.click(before.x + 6, before.y + 6);
    await expect(part).toHaveAttribute("data-chosen", "true");
    await page.waitForTimeout(200);
    moved.push(Math.abs((await part.boundingBox())!.y - before.y));
  }
  expect(Math.max(...moved)).toBeLessThanOrEqual(1);
});
