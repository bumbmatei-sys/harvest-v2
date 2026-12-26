import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { publishHost } from "./helpers/public-events";
import { origin, signIn } from "./helpers/session";

// Arriving new, must 3: the page a QR code opens says whose it is, and links to the ministry's page once that is published.
const headers = { origin };

test("a scanned code names the ministry, and links to its published page", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Hill Church", audience: "church" } })).json()).tenantId as string;
  const campaign = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { name: "Welcome Evening", type: "conference" } })).json()).id as string;
  const api = `/api/workspaces/${tenant}/campaigns/${campaign}/connect`;
  const link = await (await page.request.post(`${api}/links`, { headers, data: { label: "Screen A" } })).json() as { id: string; publicCode: string; shortCode: string };
  expect((await page.request.post(`${api}/links/${link.id}/actions`, { headers, data: { action: "publish" } })).ok()).toBe(true);

  const guest = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 640 } });
  const visitor = await guest.newPage();
  await visitor.goto(`/c/${link.publicCode}`, { timeout: 180_000 });
  const host = visitor.locator("[data-ministry-host]");
  await expect(host).toHaveText(/Grace Hill Church/);
  await expect(visitor.getByRole("link", { name: "Grace Hill Church" })).toHaveCount(0);

  const admin = await discoverAdmin();
  const handle = `qr${Date.now().toString(36)}`;
  await publishHost(admin, page, tenant, handle, "Grace Hill Church");
  await visitor.goto(`/c/${link.publicCode}`);
  await expect(host).toHaveAttribute("href", `/@${handle}`);
  expect((await host.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await host.click();
  await expect(visitor.getByRole("heading", { level: 1, name: "Grace Hill Church" })).toBeVisible({ timeout: 60_000 });
  await guest.close();
});
