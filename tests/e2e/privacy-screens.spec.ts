import { mkdir, readFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Missing screens `requests`, `request`, `consent`: the privacy request register, one request, Record permission and Do not contact.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const evidence = "audit-shots/privacy";

/** Phone, tablet and computer in both themes: axe clean, nothing wider than the screen, 44px targets below a computer, and the picture. */
async function look(page: Page, name: string, scope: string, open?: () => Promise<void>) {
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload();
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await page.setViewportSize({ width, height });
    await open?.();
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width < 1024) expect(await page.locator(scope).locator("a:visible, button:visible").evaluateAll((all) => all.filter((item) => item.getBoundingClientRect().height < 44 && !item.matches("[role=switch]")).map((item) => item.outerHTML.slice(0, 120)))).toEqual([]);
    await page.screenshot({ path: `${evidence}/${name}-${width}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
}

test("privacy requests, record permission and do not contact: owners have them, members see nothing", async ({ page, browser }) => {
  test.setTimeout(600000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const ids: Record<string, string> = {};
  for (const name of ["Paul Stone", "Lena Koch", "James Turner", "Maria Ochoa"]) ids[name] = (await (await page.request.post(`${api}/contacts`, { headers: { origin }, data: { name, email: `${name.split(" ")[0]!.toLowerCase()}@example.test` } })).json()).id as string;
  const made = async (name: string, kind: string, daysAgo = 0) => (await (await page.request.post(`${api}/rights-requests`, { headers: { origin }, data: { kind, contactId: ids[name], ...(daysAgo ? { receivedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString() } : {}) } })).json()) as { id: string; version: number };
  const done = await made("James Turner", "correction");
  expect((await page.request.patch(`${api}/rights-requests`, { headers: { origin }, data: { id: done.id, version: done.version, verification: "verified", outcome: "fulfilled" } })).ok()).toBe(true);
  // Due in a few days, so the urgent label is in the pictures.
  await made("Paul Stone", "erasure", 27);

  await page.setViewportSize({ width: 390, height: 844 });
  const screen = page.locator("[data-privacy-requests]"), drawer = page.locator("[data-privacy-drawer]");
  await page.goto(`/workspaces/${tenant}/crm/privacy-requests`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  // A new request from the drawer.
  await screen.locator("[data-privacy-new]:visible").click();
  const adding = page.locator("[data-privacy-new-drawer]");
  await adding.locator("[data-privacy-person]").click();
  await page.getByPlaceholder("Search people").fill("Lena");
  await page.getByRole("option", { name: "Lena Koch" }).click();
  await adding.getByRole("button", { name: "Add", exact: true }).click();
  await expect(adding).toHaveCount(0);
  await expect(screen.getByRole("region", { name: "Open" }).locator("[data-privacy-request]")).toHaveCount(2);
  await expect(screen.getByRole("region", { name: "Done" })).toContainText("James Turner");
  await look(page, "requests", "[data-privacy-requests]");

  const openLena = async () => { await screen.locator('[data-privacy-request="Lena Koch"]').click(); await expect(drawer).toBeVisible(); };
  await openLena();
  // Nothing is handed out or closed before the person is checked.
  await expect(drawer.getByRole("button", { name: "Download the copy" })).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Mark as done" })).toBeDisabled();
  await drawer.getByRole("switch").click();
  await expect(drawer.getByRole("button", { name: "Download the copy" })).toBeEnabled();
  await look(page, "request", "[data-privacy-drawer]", openLena);
  await openLena();
  const download = page.waitForEvent("download");
  await drawer.getByRole("button", { name: "Download the copy" }).click();
  expect(await readFile(await (await download).path(), "utf8")).toContain("harvest-contact-data");
  await drawer.getByRole("button", { name: "Mark as done" }).click();
  await expect(drawer.getByRole("button", { name: "Mark as done" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(screen.getByRole("region", { name: "Done" })).toContainText("Lena Koch");
  // The most urgent is on top.
  await expect(screen.getByRole("region", { name: "Open" }).locator("[data-privacy-request]").first()).toContainText("Paul Stone");
  await screen.locator('[data-privacy-request="Paul Stone"]').click();
  // Closing a deletion request deletes nothing, and the screen says so; the button leads to the erase question.
  await expect(drawer).toContainText("Nothing has been deleted");
  await expect(drawer.getByRole("button", { name: "Delete their data" })).toBeDisabled();
  await drawer.getByRole("switch").click();
  await drawer.getByRole("link", { name: "Delete their data" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("permanently", { timeout: 30000 });
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await page.goto(`/workspaces/${tenant}/crm/privacy-requests`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await screen.locator('[data-privacy-request="Paul Stone"]').click();
  await drawer.getByRole("button", { name: "Can’t do this" }).click();
  await drawer.getByRole("button", { name: "A legal exception applies" }).click();
  await expect(drawer).toContainText("Refused");
  await page.keyboard.press("Escape");

  // Record permission from a person's permission row.
  const person = `/workspaces/${tenant}/crm/people/${ids["Maria Ochoa"]}`, permission = page.locator("[data-record-permission]");
  await page.goto(person);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const openPermission = async () => {
    await page.getByRole("button", { name: "Record permission for Newsletter" }).filter({ visible: true }).click();
    await expect(permission).toBeVisible();
  };
  await openPermission();
  await expect(permission).toContainText("Maria said yes to");
  await look(page, "consent", "[data-record-permission]", openPermission);
  await openPermission();
  await permission.getByLabel(/What was said/).fill("Said yes after the service");
  await permission.getByRole("button", { name: "Save" }).click();
  await expect(permission).toHaveCount(0);
  const stored = (await (await page.request.get(`${api}/contacts/${ids["Maria Ochoa"]}`)).json()) as { consents: { purpose: string; status: string; channel: string; source?: string; evidence?: string }[] };
  expect(stored.consents).toEqual([expect.objectContaining({ purpose: "newsletter", status: "granted", channel: "email", source: "In person", evidence: "Said yes after the service" })]);

  // A yes dated before a "no" is not saved, and the drawer says why.
  expect((await page.request.post(`${api}/contacts/${ids["Maria Ochoa"]}/consents`, { headers: { origin }, data: { channel: "email", status: "withdrawn", purpose: "newsletter", noticeVersion: "notice-v1", source: "Phone", evidence: "Said no" } })).status()).toBe(201);
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await openPermission();
  await expect(permission).not.toContainText("They said no");
  await permission.locator("#permission-when").click();
  await expect(page.locator('[data-slot="calendar"]')).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(permission).toContainText("They said no");
  await expect(permission.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // The way here from the People list names it, and People stays marked.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/crm/privacy-requests`);
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText(/Connect\s*\/\s*People\s*\/\s*Privacy requests/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(person);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();

  // Do not contact: the switch holds after a reload.
  const flag = page.locator("[data-do-not-contact]").getByRole("switch", { name: "Do not contact" }).filter({ visible: true });
  const saved = page.waitForResponse((response) => response.url().endsWith("/restriction") && response.request().method() === "PUT");
  await flag.click();
  expect((await saved).status()).toBe(200);
  await expect(flag).toBeChecked();
  await page.reload();
  await expect(flag).toBeChecked();
  await page.locator("[data-do-not-contact]").filter({ visible: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${evidence}/do-not-contact-390-light.png` });

  // A member sees neither the screen, the way in, nor the switch.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const member = await context.newPage();
  const email = await signIn(member);
  expect((await page.request.put(`${api}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
  await member.goto(`/workspaces/${tenant}/crm/people`);
  await expect(member.getByText("Maria Ochoa").filter({ visible: true }).first()).toBeVisible();
  // On the computer the way in is inside Filters (founder, point 56.2), so the member's Filters is opened before looking for it.
  await member.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(member.getByRole("button", { name: "Columns" })).toBeVisible();
  await expect(member.locator("[data-privacy-requests-link]")).toHaveCount(0);
  await member.goto(`/workspaces/${tenant}/crm/privacy-requests`);
  await expect(member.locator("[data-privacy-requests]")).toHaveCount(0);
  await member.goto(person);
  await expect(member.getByRole("heading", { name: "Maria Ochoa" }).first()).toBeAttached();
  await expect(member.locator("[data-do-not-contact]")).toHaveCount(0);
  await context.close();
});
