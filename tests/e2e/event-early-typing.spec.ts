import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// On a slow phone the page is seen before it is ready: what is typed then must not be lost.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

test("a new event's title typed as soon as it can be typed stays", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page, `early-${randomUUID()}@example.invalid`);
  const tenant = ((await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()) as { tenantId: string }).tenantId;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/_next\/static\/.*\.js/, async (route) => { await held; await route.continue(); });
  await page.goto(`/workspaces/${tenant}/events/new`, { waitUntil: "commit" });
  const title = page.locator("#event-title"), words = page.locator("#event-description");
  await expect(title).toBeVisible();
  // The fields wait: nothing typed now could be kept.
  await expect(title).toHaveAttribute("readonly", "");
  await expect(words).toHaveAttribute("readonly", "");
  const typed = title.fill("Harvest supper");
  release();
  await typed;
  await expect(title).toHaveValue("Harvest supper");
});
