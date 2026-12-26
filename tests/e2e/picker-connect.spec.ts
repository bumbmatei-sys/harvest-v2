import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A picker never ends in "none yet" (founder, 23 Dec 2026): the link's form picker and the landing page's community picker make a draft on the spot and
// come back with it chosen, keeping what was typed. Publishing rules are unchanged: a guest gets neither draft.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

/** The reviewers' phone pictures, light and dark (CI uploads audit-shots/). */
async function shots(page: Page, name: string) {
  const paint = (theme: string) => page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, theme);
  for (const theme of ["light", "dark"]) {
    await paint(theme);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `audit-shots/${name}-390-${theme}.png` });
  }
  await paint("light");
}

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const campaign = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Autumn outreach", type: "conference" } })).json()).id as string;
  return { tenant, campaign, api: `/api/workspaces/${tenant}/campaigns/${campaign}/connect` };
}

test("new link: a draft form is made from the picker, and no guest can reach it", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, campaign, api } = await ministry(page);
  await page.goto(`/workspaces/${tenant}/connect/links`);
  await page.getByRole("button", { name: "New link" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New QR code and link" }).or(page.getByRole("dialog").filter({ has: page.locator('input[name="label"]') }));
  await dialog.locator('input[name="label"]').fill("Foyer poster");
  await dialog.getByRole("combobox", { name: "Response form" }).click();
  await page.locator("[data-create-new]").click();
  const named = page.getByRole("dialog", { name: "New form" });
  await named.getByLabel("Form name").fill("Visitor card");
  await named.getByRole("button", { name: "Create form" }).click();
  await expect(named).toHaveCount(0);
  await expect(dialog.getByRole("combobox", { name: "Response form" })).toContainText("Visitor card (draft)");
  await expect(dialog.locator('input[name="label"]')).toHaveValue("Foyer poster");
  const creating = page.waitForResponse((r) => r.url().endsWith("/connect/links") && r.request().method() === "POST");
  await dialog.locator('button[type="submit"]').click();
  const link = (await (await creating).json()) as { id: string; publicCode: string; status: string };
  expect(link.status).toBe("draft");

  // The link cannot go live with a draft form, so a guest gets nothing.
  const publish = await page.request.post(`${api}/links/${link.id}/actions`, { headers: { origin }, data: { action: "publish", expectedCode: link.publicCode, expiresAt: null } });
  expect(publish.status()).toBe(409);
  const guest = await page.context().browser()!.newContext({ baseURL: origin });
  expect((await (await guest.newPage()).goto(`/c/${link.publicCode}`))!.status()).toBe(404);
  await guest.close();

  // "Go live" says what is missing and opens the draft on the form page, where publishing keeps the version the link holds.
  await page.goto(`/workspaces/${tenant}/campaigns/${campaign}/connect`);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByRole("link", { name: "Add the privacy notice and publish the form" }).click();
  await expect(page.getByLabel("Internal form name", { exact: true })).toHaveValue("Visitor card");
  await page.getByLabel("Synthetic notice text", { exact: true }).fill("Synthetic notice");
  await page.getByLabel("Test retention (days)", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Publish test revision", exact: true }).click();
  await expect(page.getByRole("status")).toBeVisible();
  const live = await page.request.post(`${api}/links/${link.id}/actions`, { headers: { origin }, data: { action: "publish", expectedCode: link.publicCode, expiresAt: null } });
  expect(live.status()).toBe(200);
});

test("phone new link: the drawer makes a project from its picker and keeps the typed name", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/connect/links`);
  // With no link yet, the empty screen's own button opens the drawer.
  await page.getByRole("button", { name: "New link" }).filter({ visible: true }).click();
  const drawer = page.locator('[data-slot=phone-sheet][data-quick-create="link"]');
  await drawer.getByLabel("Name", { exact: true }).fill("Foyer poster");
  await expect(drawer.getByLabel("Public title")).toBeHidden();
  await shots(page, "new-qr-link");
  await drawer.getByRole("button", { name: "More details" }).click();
  await shots(page, "new-qr-link-more");
  await drawer.getByRole("button", { name: "More details" }).click();
  const height = (await drawer.boundingBox())!.height;
  await drawer.getByRole("combobox", { name: "Project" }).click();
  await shots(page, "new-qr-link-project-picker");
  // The drawer keeps its own height while the list is open.
  expect(Math.abs((await drawer.boundingBox())!.height - height)).toBeLessThan(2);
  await page.locator("[data-create-new]").click();
  const named = page.getByRole("dialog", { name: "New project" });
  await named.getByLabel("Project name").fill("Autumn outreach");
  await named.getByRole("button", { name: "Create project" }).click();
  await expect(named).toHaveCount(0);
  await expect(drawer.getByRole("combobox", { name: "Project" })).toContainText("Autumn outreach");
  await expect(drawer.getByLabel("Name", { exact: true })).toHaveValue("Foyer poster");
  await drawer.getByRole("button", { name: "Create draft" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator("[data-link-row]")).toHaveCount(1);
});

test("landing page: a draft community is made from the picker, and no guest sees it", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, campaign, api } = await ministry(page);
  const link = (await (await page.request.post(`${api}/links`, { headers: { origin }, data: { label: "Foyer", publicTitle: "Welcome", locale: "en", formVersionId: null } })).json()) as { id: string; publicCode: string };
  await page.goto(`/workspaces/${tenant}/campaigns/${campaign}/connect/${link.id}/landing`);
  await page.getByLabel("Welcome heading (optional)", { exact: true }).fill("Welcome home");
  await page.getByRole("combobox", { name: "Recommended community" }).click();
  await page.locator("[data-create-new]").click();
  const named = page.getByRole("dialog", { name: "New community" });
  await named.getByLabel("Community name").fill("Prayer Circle");
  await named.getByRole("button", { name: "Create community" }).click();
  await expect(named).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Recommended community" })).toContainText("Prayer Circle");
  await expect(page.getByText("Not public yet.")).toBeVisible();
  await expect(page.getByLabel("Welcome heading (optional)", { exact: true })).toHaveValue("Welcome home");
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Draft saved privately." })).toBeVisible();
  await page.getByRole("button", { name: "Publish changes", exact: true }).click();
  await expect(page.getByText("Published without Prayer Circle.")).toBeVisible();

  expect((await page.request.post(`${api}/links/${link.id}/actions`, { headers: { origin }, data: { action: "publish", expectedCode: link.publicCode, expiresAt: null } })).status()).toBe(200);
  const guest = await page.context().browser()!.newContext({ baseURL: origin });
  const visitor = await guest.newPage();
  await visitor.goto(`/c/${link.publicCode}`);
  await expect(visitor.getByRole("heading", { name: "Welcome home" })).toBeVisible();
  await expect(visitor.getByText("Prayer Circle")).toHaveCount(0);
  await guest.close();
});
