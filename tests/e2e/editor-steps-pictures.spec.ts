import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The design review's editor steps and member pages: the numbered circles and centred title on a phone, the download's file row and Access step, and
// what someone who already has a download is offered. Pictures for the review go to audit-shots (390 light and dark, 1440); never committed.
const expect = check.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 120_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";

async function picture(page: Page, name: string, width: 390 | 1440) {
  mkdirSync(shots, { recursive: true });
  for (const theme of width === 390 ? (["light", "dark"] as const) : (["light"] as const)) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const html = document.documentElement; html.dataset.theme = value; html.classList.toggle("dark", value === "dark"); }, theme);
    await page.screenshot({ path: `${shots}/${name}-${width}-${theme}.png`, fullPage: true, animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const html = document.documentElement; html.dataset.theme = "light"; html.classList.remove("dark"); });
}

test("editor steps and member pages: what the design review asked for, on a phone and on a desktop", async ({ page }) => {
  test.setTimeout(600_000);
  const email = await signIn(page, `steps-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, slug = `prayer-${Date.now().toString(36)}`, product = randomUUID(), file = randomUUID();
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const owner = (await admin.query<{ id: string }>("select id from users where email = $1", [email])).rows[0].id;
    await admin.query("insert into catalog_items (tenant_id,id,slug,title,kind,state,visibility) values ($1,$2,$3,'Prayer guide for families','download','published','listed')", [tenant, product, slug]);
    await admin.query(`insert into files (tenant_id,id,owner_id,key,name,mime,size,checksum,status) values ($1,$2,$3,$4,'prayer-guide-for-families.pdf','application/pdf',650,repeat('a',64),'ready')`, [tenant, file, owner, `workspaces/${tenant}/files/${file}`]);
    await admin.query("insert into catalog_files (tenant_id,item_id,file_id,position) values ($1,$2,$3,0)", [tenant, product, file]);
    await admin.query("insert into catalog_enrolments (tenant_id,item_id,user_id) values ($1,$2,$3)", [tenant, product, owner]);
    await admin.query("insert into entitlements (tenant_id,user_id,resource_type,resource_id,catalog_item_id,source) values ($1,$2,'product',$3,$3,'free_enrolment')", [tenant, owner, product]);
  } finally { await admin.end(); }

  const rail = page.locator("[data-editor-phone-steps] [data-layout=rail]");
  // Products are edited in the phone builder: the files are its rows, the rest opens from its section rows.
  await page.goto(`${root}/products/${product}`);
  const builder = page.locator("[data-builder-screen]");
  await expect(builder.getByText("prayer-guide-for-families.pdf")).toBeVisible();
  await expect(builder).toContainText("650");
  await picture(page, "download-files", 390);
  await builder.locator('[data-builder-section="access"]').click();
  await expect(page.locator("[data-access-summary]")).toBeVisible();
  await picture(page, "download-access", 390);
  await page.goBack();
  await builder.locator('[data-builder-section="sales"]').click();
  await expect(page.locator("[data-slot=sales-page-editor]")).toBeVisible();
  await picture(page, "download-sales", 390);
  // A step left wanting something is marked on its circle and said to a screen reader. Only a new, unsaved product still has phone steps.
  await page.goto(`${root}/products/new/download`);
  await expect(rail).toBeVisible();
  await expect(rail.locator("[data-slot=stepper-attention]")).toHaveCount(0);
  await expect.poll(() => page.getByRole("textbox", { name: "Title" }).evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  // Nothing is asked for while the person is still filling it in; pressing Create draft without a title is what marks the step.
  await page.locator("[data-slot=sticky-save-bar]").getByRole("button", { name: "Create draft", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveAttribute("aria-invalid", "true");
  await rail.getByRole("button").nth(1).click();
  await expect(rail.getByRole("button").first()).toContainText("Needs attention");
  await expect(rail.getByRole("button").first().locator("[data-slot=stepper-attention]")).toBeVisible();
  await picture(page, "download-attention", 390);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/account/purchases");
  await expect(page.locator("[data-slot=my-purchases] [data-slot=listing-card]")).toHaveCount(1);
  await picture(page, "purchases", 1440);
  await page.goto(`/products/${slug}`);
  // The hero's button and the closing one both go to the files.
  const download = page.locator("[data-slot=catalog-landing]").getByRole("link", { name: "View files", exact: true });
  await expect(download).toHaveCount(2);
  for (const link of await download.all()) await expect(link).toHaveAttribute("href", "#catalog-files");
  await expect(page.getByRole("link", { name: "Get it now" })).toHaveCount(0);
  await picture(page, "download-owned", 1440);
});
