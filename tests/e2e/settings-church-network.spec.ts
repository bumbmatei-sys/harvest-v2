import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Settings > Church network (F2 screens, 10 Dec 2026): owner A finds B in the verified church directory, is first refused (no published public name),
// then asks; B accepts; A sees B's active outreach campaign count; A unlinks. An admin and a member of A get no section and the routes answer 404.
// 1440 and 390, light and dark, with axe, sideways-scroll and 44px checks. Synthetic data only; nothing is sent. Screenshots go to CHURCH_NETWORK_SHOTS.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.CHURCH_NETWORK_SHOTS ?? "test-results/church-network-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const headers = { origin };
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const panel = (page: Page) => page.locator("[data-church-network-panel]");
const email = (who: string) => `church-${who}-${randomUUID()}@example.invalid`;

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean, scope = "[data-settings-dialog]") {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
async function owner(page: Page, who: string, ministry: string) {
  await signIn(page, email(who));
  expect((await page.request.put("/api/account/profile", { headers, data: { name: `${ministry} Owner`, locale: null, cityRegion: null } })).ok()).toBe(true);
  return (await (await page.request.post("/api/workspaces", { headers, data: { name: ministry, audience: "church" } })).json()).tenantId as string;
}
async function publish(page: Page, tenant: string, name: string, city: string) {
  const response = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: {
    version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Main", address1: "1 Example Road", city, region: "Midlands", country: "GB", primary: true, visibility: "public" }],
  } });
  expect(response.ok(), await response.text()).toBe(true);
}
async function context(browser: Browser, width = 1440, height = 900) {
  return (await browser.newContext({ baseURL: origin, viewport: { width, height }, reducedMotion: "reduce" })).newPage();
}
async function openNetwork(page: Page, base: string) {
  await page.goto(`${base}/crm/people?settings=churchNetwork`);
  await expect(settings(page)).toBeVisible();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('[data-testid="church-network-loading"], [data-church-network-panel] [data-slot="skeleton"]')).toHaveCount(0);
}
async function toast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
}

test("church network: request, refusal without a public name, accept, outreach count, unlink; owners only; 1440 and 390, light and dark", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  const admin = await discoverAdmin();
  try {
    const a = await owner(page, "a", "Grace Fellowship");
    const bPage = await context(browser);
    const b = await owner(bPage, "b", "Hope Chapel");
    const baseA = `/workspaces/${a}`, baseB = `/workspaces/${b}`;
    const hope = `Hope Chapel ${b.slice(0, 6)}`;
    // B: a published public name, listed in the directory and verified (staff verification is an ops step; done here on the privileged connection).
    await publish(bPage, b, hope, "Lincoln");
    expect((await bPage.request.put(`/api/workspaces/${b}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
    await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [b]);
    // One active local outreach campaign in B, plus a draft that does not count.
    const [{ id: bOwner }] = await admin.q<{ id: string }>("select user_id as id from workspace_members where tenant_id = $1 and role_id = 'owner'", [b]);
    await admin.q(`insert into campaigns (tenant_id, owner_user_id, type, status, name, idempotency_key, fingerprint) values
      ($1, $2, 'local_outreach', 'active', 'Neighbourhood outreach', $3, repeat('a', 64)), ($1, $2, 'local_outreach', 'draft', 'Draft outreach', $4, repeat('b', 64))`,
    [b, bOwner, `network-${b}-a`, `network-${b}-b`]);

    // ---- A (1440): empty state; Link a church finds B; the request is refused while A has no published public name ------------------------------
    await openNetwork(page, baseA);
    await expect(settings(page).getByRole("button", { name: "Church network", exact: true }).first()).toHaveAttribute("aria-current", "page");
    await expect(panel(page).getByText("No linked churches")).toBeVisible();
    await audit(page, "network-1440-empty", false);
    await panel(page).locator("[data-link-church-open]").click();
    const dialog = page.getByRole("dialog", { name: "Link a church" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox", { name: "Search churches" }).fill(hope);
    const row = dialog.locator(`[data-directory-church="${hope}"]`);
    await expect(row).toContainText("Lincoln, Midlands");
    await expect(dialog.getByRole("button", { name: "Send request" })).toBeDisabled();
    await row.click();
    await dialog.getByRole("button", { name: "Send request" }).click();
    await expect(dialog.locator("[data-link-error]")).toContainText("Publish your ministry profile with a public name first.");
    await expect(dialog.getByRole("link", { name: "Open the church profile" })).toHaveAttribute("href", "?settings=ministry/church");
    expect(((await (await page.request.get(`/api/workspaces/${a}/church-network`)).json()) as { links: unknown[] }).links).toEqual([]);
    await audit(page, "network-1440-needs-name", false, "[data-link-church-dialog]");

    // ---- A publishes its public name, then asks again: the request is listed as sent ---------------------------------------------------------------
    await publish(page, a, "Grace Fellowship", "Boston");
    await dialog.getByRole("button", { name: "Send request" }).click();
    await toast(page, `Request sent to ${hope}`);
    await expect(dialog).toHaveCount(0);
    const sent = panel(page).locator('[data-church-links="church-requests-out"]');
    await expect(sent.locator(`[data-church-link="${hope}"]`)).toContainText("Waiting for their owner");
    await audit(page, "network-1440-sent", false);
    // The directory now marks B as asked.
    await panel(page).locator("[data-link-church-open]").click();
    await dialog.getByRole("combobox", { name: "Search churches" }).fill(hope);
    await expect(dialog.locator(`[data-directory-church="${hope}"]`)).toContainText("Request pending");
    await expect(dialog.locator(`[data-directory-church="${hope}"]`)).toHaveAttribute("data-disabled", "true");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // ---- B (1440): the incoming request with A's public name; Accept asks first --------------------------------------------------------------------
    await openNetwork(bPage, baseB);
    const incoming = panel(bPage).locator('[data-church-links="church-requests-in"] [data-church-link="Grace Fellowship"]');
    await expect(incoming).toContainText("Wants to see your active outreach campaign count");
    await audit(bPage, "network-1440-incoming", false);
    await incoming.getByRole("button", { name: "Accept the request from Grace Fellowship" }).click();
    const confirm = bPage.getByRole("alertdialog");
    await expect(confirm).toContainText("Grace Fellowship will see how many active outreach campaigns your ministry has.");
    await audit(bPage, "network-1440-accept-confirm", false, "[role=alertdialog]");
    await confirm.getByRole("button", { name: "Accept", exact: true }).click();
    await toast(bPage, "Linked with Grace Fellowship");
    await expect(panel(bPage).locator('[data-church-links="church-linked"] [data-church-link="Grace Fellowship"]')).toContainText("Sees your outreach campaign count");
    // The child reads no count of the parent.
    await expect(panel(bPage).locator("[data-church-outreach]")).toHaveCount(0);

    // ---- A (1440): the linked church and its active outreach campaign count ------------------------------------------------------------------------
    await openNetwork(page, baseA);
    const card = panel(page).locator(`[data-church-outreach="${hope}"]`);
    await expect(card.locator("[data-outreach-count]")).toHaveAttribute("data-outreach-count", "1");
    await expect(card).toContainText("1 campaign");
    await expect(panel(page).locator(`[data-church-links="church-linked"] [data-church-link="${hope}"]`)).toContainText("Shares its outreach campaign count with you");
    await audit(page, "network-1440-linked", false);

    // ---- Phone (390): the same section full screen, the Link a church dialog full screen; A unlinks with a confirm --------------------------------
    await page.setViewportSize({ width: 390, height: 844 });
    await openNetwork(page, baseA);
    await expect(page.getByTestId("settings-back-bar")).toBeVisible();
    await expect(panel(page).locator(`[data-church-outreach="${hope}"] [data-outreach-count]`)).toHaveAttribute("data-outreach-count", "1");
    await audit(page, "network-390-linked", true);
    await panel(page).locator("[data-link-church-open]").click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox", { name: "Search churches" }).fill(hope);
    await expect(dialog.locator(`[data-directory-church="${hope}"]`)).toContainText("Already linked");
    await audit(page, "network-390-link-dialog", true, "[data-link-church-dialog]");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await panel(page).getByRole("button", { name: `Unlink ${hope}` }).click();
    await expect(page.getByRole("alertdialog")).toContainText("The outreach campaign count stops being shared straight away.");
    await audit(page, "network-390-unlink-confirm", true, "[role=alertdialog]");
    await page.getByRole("alertdialog").getByRole("button", { name: "Unlink", exact: true }).click();
    await toast(page, `Unlinked ${hope}`);
    await expect(panel(page).getByText("No linked churches")).toBeVisible();
    await audit(page, "network-390-empty", true);
    // Both sides lose the link and the count.
    expect(((await (await bPage.request.get(`/api/workspaces/${b}/church-network`)).json()) as { links: unknown[] }).links).toEqual([]);

    // ---- An admin and a member of A: no Church network section, and the routes answer 404 ---------------------------------------------------------
    for (const role of ["admin", "member"] as const) {
      const other = await context(browser), mail = email(role);
      await signIn(other, mail);
      expect((await page.request.put(`/api/workspaces/${a}/members`, { headers, data: { email: mail, role } })).status()).toBe(200);
      await other.goto(`${baseA}/crm/people?settings=churchNetwork`);
      await expect(settings(other)).toBeVisible();
      await expect(settings(other).getByRole("button", { name: "Church network", exact: true }), role).toHaveCount(0);
      await expect(other.locator("[data-church-network-panel]")).toHaveCount(0);
      expect((await other.request.get(`/api/workspaces/${a}/church-network`)).status(), `${role} lists links`).toBe(404);
      expect((await other.request.post(`/api/workspaces/${a}/church-network`, { headers, data: { childId: b } })).status(), `${role} requests`).toBe(404);
      await other.context().close();
    }
    await bPage.context().close();
  } finally { await admin.end(); }
  expect(errors).toEqual([]);
});
