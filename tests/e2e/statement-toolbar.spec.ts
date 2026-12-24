import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

test.use({ viewport: { width: 320, height: 720 }, reducedMotion: "reduce" });

test("the yearly statement's buttons show their whole words on the narrowest phone", async ({ page }) => {
  await signIn(page, `statement-${randomUUID()}@example.invalid`);
  const post = async (path: string, data: unknown) => (await page.request.post(path, { headers: { origin, "idempotency-key": randomUUID() }, data })).json();
  const tenant = (await post("/api/workspaces", { name: "Synthetic Statement Church", audience: "church" })).tenantId as string;
  const fund = await post(`/api/workspaces/${tenant}/fundraising`, { title: "General giving", goalCents: "500000", currency: "EUR" });
  const contact = await post(`/api/workspaces/${tenant}/contacts`, { name: "Synthetic Donor" });
  await post(`/api/workspaces/${tenant}/fundraising/${fund.id}/gifts`, { amountCents: "2500", giftDate: "2026-11-21", confirmed: true, contactId: contact.id });
  await page.goto(`/workspaces/${tenant}/crm/people/${contact.id}/statements/2026`);
  // While the page streams in there is a hidden copy for a moment: take the button that is on screen.
  const pdf = page.locator("[data-receipt-pdf]").filter({ visible: true });
  await expect(pdf).toBeVisible();
  // Nothing inside the button is wider than the button, and it stays on the screen.
  expect(await pdf.evaluate((node) => node.scrollWidth <= node.clientWidth && node.getBoundingClientRect().right <= innerWidth)).toBe(true);
});
