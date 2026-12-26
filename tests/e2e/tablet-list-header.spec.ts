import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// At tablet width the grey header is one block: the search row is as wide as the title row.
const expect = base.configure({ timeout: 60_000 });
test.use({ viewport: { width: 820, height: 1180 } });

test("Website and Saved keep the search row the full width of the header", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const path of [`/workspaces/${tenant}/pages`, "/account/saved"]) {
    await page.goto(path);
    const search = page.locator('[data-phone-list-head] [data-phone-slot="lead"]').filter({ visible: true });
    await expect(search).toBeVisible();
    await expect.poll(async () => (await search.boundingBox())!.x, { message: path }).toBeLessThanOrEqual(24);
  }
});
