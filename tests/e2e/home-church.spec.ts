import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06: a church's page and the person's one home church. 390 px screenshots go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}-390-${scheme}.png`, fullPage: true, animations: "disabled" });
}

for (const scheme of ["light", "dark"] as const) {
  test(`a person chooses a home church, replaces it after a question and removes it, ${scheme}`, async ({ page, browser }) => {
    // Three sign-ins and first-time page compiles on a fresh dev server.
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: scheme });
    const admin = await discoverAdmin();
    const churches: { id: string; name: string }[] = [];
    try {
      for (const name of [`Grace Chapel ${randomUUID().slice(0, 6)}`, `Hope Chapel ${randomUUID().slice(0, 6)}`]) {
        const context = await browser.newContext({ baseURL: origin });
        const owner = await context.newPage();
        await signIn(owner, `hc-${randomUUID()}@example.invalid`);
        const id = (await (await owner.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
        const saved = await owner.request.put(`/api/workspaces/${id}/profile`, { headers, data: { version: 0, published: true,
          fields: { name: { value: name, visibility: "public" }, website: { value: "https://church.example.invalid", visibility: "public" }, description: { value: "A synthetic church.", visibility: "public" } },
          locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", serviceTimes: ["Sunday 10:00"], primary: true, visibility: "public" }] } });
        expect(saved.ok(), await saved.text()).toBe(true);
        expect((await owner.request.put(`/api/workspaces/${id}/church-directory`, { headers, data: { optedIn: true } })).ok()).toBe(true);
        await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [id]);
        churches.push({ id, name });
        await context.close();
      }
    } finally { await admin.end(); }

    await signIn(page, `hc-${randomUUID()}@example.invalid`);
    const home = async () => (await (await page.request.get("/api/account/home-church")).json()).homeChurch?.id ?? null;
    await page.goto(`/account/churches/${churches[0].id}`);
    const screen = page.locator("[data-church-page]");
    await expect(screen.getByRole("heading", { name: churches[0].name })).toBeVisible();
    await expect(screen.getByRole("link", { name: /1 Example Road/ })).toContainText("Sunday 10:00");
    await expect(screen.getByRole("heading", { name: "Serving" })).toHaveCount(0);
    await screen.getByRole("button", { name: "Set as my home church" }).click();
    await expect.poll(home).toBe(churches[0].id);
    await expect(screen.getByRole("button", { name: "Remove as home church" })).toBeVisible();
    expect((await screen.getByRole("button", { name: "Remove as home church" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await audit(page, "church-page", scheme);

    await page.goto(`/account/churches/${churches[1].id}`);
    await screen.getByRole("button", { name: "Set as my home church" }).click();
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText(churches[0].name);
    await question.getByRole("button", { name: "Replace" }).click();
    await expect.poll(home).toBe(churches[1].id);
    await screen.getByRole("button", { name: "Remove as home church" }).click();
    await expect.poll(home).toBeNull();
  });
}
