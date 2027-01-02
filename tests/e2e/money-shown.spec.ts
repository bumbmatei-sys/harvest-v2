import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Money is shown as it is: the public Give follows the ways that are switched on, and a project's money stands in its own currencies, never added together.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
async function picture(page: Page, name: string) {
  await mkdir(shots, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
    await page.screenshot({ path: `${shots}/${name}-${scheme}.png`, animations: "disabled" });
  }
}
async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`/api/workspaces/${tenant}${path}`, { headers: { origin, "Idempotency-Key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return response.json();
  };
  return { tenant, post };
}
async function publishBio(page: Page, tenant: string, handle: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByLabel("Short bio (one line)").fill("Gathering every week.");
  // A plain synthetic mark as the ministry's picture.
  const picture = Buffer.from((await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 600;
    const paint = canvas.getContext("2d")!;
    paint.fillStyle = "#2f6f4f"; paint.fillRect(0, 0, 600, 600); paint.fillStyle = "#ffffff"; paint.font = "600 240px sans-serif"; paint.textAlign = "center"; paint.textBaseline = "middle"; paint.fillText("GC", 300, 310);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64");
  await page.locator('[data-testid="cover-input"]').nth(1).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByText("Photo updated.").first()).toBeVisible({ timeout: 90_000 });
  const step = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`) }).first();
  await step("Links and blocks").click();
  await page.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByLabel("Label").first().fill("Watch services");
  await page.getByLabel("Link", { exact: true }).first().fill("https://example.org/watch");
  await step("Publish").click();
  await page.getByLabel("Address name").fill(handle);
  await expect(page.getByText("Available.")).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.").first()).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });
}

test("the public page offers Give only while a way is switched on, with no Give block on it", async ({ page, browser }) => {
  test.setTimeout(400_000);
  const { tenant, post } = await ministry(page);
  const handle = `give-${Date.now().toString(36)}`;
  await publishBio(page, tenant, handle);
  const visitor = await (await browser.newContext({ baseURL: origin, reducedMotion: "reduce", viewport: { width: 390, height: 844 } })).newPage();
  const give = visitor.getByRole("link", { name: "Give", exact: true });
  await expect(async () => { expect((await visitor.goto(`/@${handle}`))?.status()).toBe(200); }).toPass();
  await expect(give).toHaveCount(0);
  await visitor.goto(`/@${handle}/ministry`);
  await expect(visitor.getByRole("heading", { name: "Grace Community Church", level: 1 })).toBeVisible();
  await expect(give).toHaveCount(0);
  await post("/giving/methods", { kind: "paypal", label: "PayPal", url: "https://paypal.me/gracesynthetic", enabled: true });
  await visitor.goto(`/@${handle}`);
  await expect(give.first()).toBeVisible();
  await picture(visitor, "give-button-page");
  await visitor.goto(`/@${handle}/ministry`);
  await give.first().click();
  await expect(visitor.locator("[data-ways-to-give]")).toContainText("PayPal");
  await picture(visitor, "give-ways");
});

test("a project's money stands per currency: the other one where its own has nothing, both once both have", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { tenant, post } = await ministry(page);
  const project = (await post("/campaigns", { name: "Roof repairs", type: "local_outreach" })).id as string;
  const gift = (amountCents: string, currency: string, supporterName: string) => post("/giving/gifts", { amountCents, giftDate: "2026-12-10", supporterName, methodLabel: "Bank transfer", currency, campaignId: project, confirmed: true });
  await gift("37500", "EUR", "Synthetic friend");
  await page.goto(`/workspaces/${tenant}/giving/ledger?tab=budget&project=${project}`);
  const stat = (index: number) => page.locator(`[data-money-stat="${index}"]:visible`), list = page.locator("[data-money-list]:visible button");
  await expect(stat(0)).toHaveText("\u20ac375");
  await expect(stat(1)).toHaveText("\u20ac0");
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("\u20ac375");
  await picture(page, "money-one-currency");
  await gift("5000", "USD", "Synthetic neighbour");
  await page.reload();
  await expect(stat(0).locator("span")).toHaveText(["\u20ac375", "$50"]);
  await expect(list).toHaveCount(2);
  await picture(page, "money-two-currencies");
});
