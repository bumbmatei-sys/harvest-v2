import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Pictures for review (never committed) of the desktop lists' controls: Events, Inbox, Reports and Files at 1440, light and dark.
test("desktop lists: Events, Inbox, Reports and Files pictures", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, `lists-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const [name, path] of [["events", "events"], ["inbox", "social/inbox"], ["reports", "crm/reports"], ["files", "files"]] as const) {
    await page.goto(`/workspaces/${tenant}/${path}`);
    await expect(page.locator("main h1").first()).toBeAttached();
    // The Inbox draws its search once an account is connected; the others always do.
    if (name !== "inbox") await expect(page.getByRole("searchbox").filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]').filter({ visible: true })).toHaveCount(0);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      await page.screenshot({ path: `audit-shots/desktop-lists/${name}-1440-${scheme}.png`, animations: "disabled" });
    }
  }
});
