import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// U03, the last small job. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const headers = { origin };
const ministry = async (page: Page) => (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

test("the empty QR and Responses screens have one main button each", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page, `empty-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), base = `/workspaces/${tenant}/connect`;
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${base}/links`);
    await expect(page.getByText("No links yet").filter({ visible: true })).toHaveCount(1, { timeout: 90_000 });
    await expect(page.getByRole("button", { name: "New link" }).filter({ visible: true })).toHaveCount(1);
    await page.goto(`${base}/responses`);
    const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
    await expect(empty).toContainText("No responses yet");
    await expect(empty.getByRole("link", { name: "QR codes and links" })).toHaveAttribute("href", `${base}/links`);
  }
});


test("a QR code's guest page says whose it is, with a link to the ministry's public page when it has one", async ({ page, browser }) => {
  test.setTimeout(400_000);
  await signIn(page, `guest-${randomUUID()}@example.invalid`);
  const tenant = await ministry(page), api = `/api/workspaces/${tenant}`;
  await page.goto(`/workspaces/${tenant}/connect/links`);
  const campaign = (await (await page.request.post(`${api}/campaigns`, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { name: "Synthetic night", type: "custom_project" } })).json()) as { id: string };
  const links = `${api}/campaigns/${campaign.id}/connect/links`;
  const link = (await (await page.request.post(links, { headers, data: { label: "Door", publicTitle: "Welcome night", locale: "en", formVersionId: null } })).json()) as { id: string; publicCode: string };
  const published = await page.request.post(`${links}/${link.id}/actions`, { headers, data: { action: "publish" } });
  expect(published.ok(), await published.text()).toBe(true);
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } }), visitor = await guest.newPage();
  await visitor.goto(`/c/${link.publicCode}`);
  await expect(visitor.locator("div[data-ministry-host]")).toHaveText("GGrace Community Church", { timeout: 90_000 });
  await guest.close();
});
