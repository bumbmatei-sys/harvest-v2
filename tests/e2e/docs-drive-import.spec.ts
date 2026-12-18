import { mkdir } from "node:fs/promises";
import { tapAdd, unifiedNavOn } from "./helpers/unified-nav";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Docs import from a drive: the empty list (Create and Import), the drive picker (server-side search over the person's own documents and spreadsheets),
// importing one file as a new doc that opens from the toast, and a failure that stays in the dialog. The drive is the non-production synthetic provider.
const expect = baseExpect.configure({ timeout: 20000 });
test.use({ actionTimeout: 20000, reducedMotion: "reduce" });
const evidence = process.env.DOCS_IMPORT_SHOTS ?? "docs/screenshots/docs-drive-import";
const sizes = [["desktop", 1280, 900], ["phone", 390, 844]] as const;

/** Each width and scheme: axe (WCAG 2.0 to 2.2 A and AA), no sideways scroll, a screenshot. `show` restores the scene after the reload. */
async function audit(page: Page, name: string, show: () => Promise<void> = async () => {}) {
  for (const scheme of ["light", "dark"] as const) {
    for (const [label, width, height] of sizes) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height });
      await page.reload();
      await expect(page.locator("[data-docs-list]")).toBeVisible();
      await show();
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect(found.map((v) => `${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
}
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });
const picker = (page: Page) => page.getByRole("dialog", { name: "Import from your drive" });
const row = (page: Page, name: string) => picker(page).locator(`[data-drive-file="${name}"]`);

test("empty Docs list offers Create and Import; the drive picker imports one file as a new doc", async ({ page }) => {
  test.setTimeout(300000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const list = `/workspaces/${tenant}/docs`;

  // Without a drive of their own, Import in the empty list is the file chooser and Import from drive is not offered.
  await page.goto(list);
  const empty = page.locator("[data-docs-empty]");
  await expect(empty.getByText("No docs yet")).toBeVisible();
  await expect(empty.getByRole("button", { name: "New doc" })).toBeVisible();
  await expect(empty.getByRole("button", { name: "Import", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import from drive" })).toHaveCount(0);
  expect((await page.request.get(`/api/workspaces/${tenant}/docs/drive-import`)).status()).toBe(404);

  // Connect the person's own drive (synthetic provider: the connect finishes at once).
  const started = await (await post(page, `/api/workspaces/${tenant}/office`, { action: "startConnect", input: { kind: "files", platform: "google", noticeVersion: 1 } })).json();
  expect((await post(page, `/api/workspaces/${tenant}/office`, { action: "finishConnect", input: { attemptId: started.attemptId } })).status()).toBe(200);

  await page.reload();
  await expect(page.getByRole("button", { name: "Import from drive" })).toBeVisible();
  // Both buttons sit side by side in the empty state.
  const create = await empty.getByRole("button", { name: "New doc" }).boundingBox(), importBox = await empty.getByRole("button", { name: "Import", exact: true }).boundingBox();
  expect(Math.abs(create!.y - importBox!.y)).toBeLessThan(4);
  await audit(page, "empty-list");

  // Picker: documents and spreadsheets only (the text file is not offered), with the source mark and the modified date; the search runs on the server.
  const openPicker = async () => { await page.locator("[data-docs-empty]").getByRole("button", { name: "Import", exact: true }).click(); await expect(row(page, "Service plan")).toBeVisible(); };
  await openPicker();
  await expect(row(page, "Volunteer rota")).toBeVisible();
  await expect(picker(page).getByText("Meeting agenda.txt")).toHaveCount(0);
  await expect(row(page, "Service plan")).toContainText("Modified");
  await expect(row(page, "Service plan").locator("[data-source-logo]")).toHaveCount(1);
  await picker(page).getByRole("combobox").fill("rota");
  await expect(row(page, "Service plan")).toHaveCount(0);
  await expect(row(page, "Volunteer rota")).toBeVisible();
  await picker(page).getByRole("combobox").fill("nothing like this");
  await expect(picker(page).getByText("No documents or spreadsheets match.")).toBeVisible();
  await picker(page).getByRole("combobox").fill("");
  await expect(picker(page).getByRole("button", { name: "Import", exact: true })).toBeDisabled();
  await audit(page, "picker", async () => { await openPicker(); await row(page, "Service plan").click(); });

  // A failure stays in the dialog (here the provider answer is replaced by a reconnect state).
  await openPicker();
  await page.route(`**/api/workspaces/${tenant}/docs/drive-import`, (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ state: "reconnect_needed" }) }) : route.continue());
  await row(page, "Service plan").click();
  await picker(page).getByRole("button", { name: "Import", exact: true }).click();
  await expect(picker(page).getByRole("alert")).toHaveText("Reconnect this drive in Files, then try again.");
  await expect(picker(page)).toBeVisible();
  await page.unroute(`**/api/workspaces/${tenant}/docs/drive-import`);

  // Import: a spinner while it runs, then the dialog closes with a toast whose Open goes to the new doc.
  await picker(page).getByRole("button", { name: "Import", exact: true }).click();
  await expect(picker(page)).toHaveCount(0);
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Imported Service plan" });
  await expect(toast).toBeVisible();
  await expect(page.getByRole("link", { name: "Service plan", exact: true })).toBeVisible();
  await toast.getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/docs/[0-9a-f-]{36}`));
  await expect(page.locator(".docs-prose").first()).toContainText("Welcome");

  // Phone: Import from drive is in the More menu and the + menu; the picker is full screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(list);
  await page.locator(unifiedNavOn ? "[data-phone-more]:visible" : "[data-docs-more]").click();
  await expect(page.getByRole(unifiedNavOn ? "button" : "menuitem", { name: "Import from drive" })).toBeVisible();
  await page.keyboard.press("Escape");
  await tapAdd(page);
  await page.getByRole(unifiedNavOn ? "button" : "menuitem", { name: "Import from drive" }).click();
  await expect(row(page, "Volunteer rota")).toBeVisible();
  const box = await picker(page).boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(389);
  for (const target of [row(page, "Volunteer rota"), picker(page).getByRole("button", { name: "Import", exact: true })]) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await row(page, "Volunteer rota").click();
  await picker(page).getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Imported Volunteer rota" })).toBeVisible();
  expect(errors).toEqual([]);
});
