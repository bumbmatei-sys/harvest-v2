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
  const open = async (step: string, heading: string) => {
    await page.goto(`${root}/products/${product}?step=${step}`);
    await expect(page.locator('[data-slot="wizard-heading"]')).toHaveText(heading);
    await expect(rail.locator("[aria-current=step]")).toContainText(heading);
  };
  await open("content", "Files");
  await expect(page.getByText("650 bytes")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actions for prayer-guide-for-families.pdf" })).toBeVisible();
  // The title sits in the middle of the phone's header.
  const pill = (await page.locator("[data-phone-title] [data-title-words]").boundingBox())!;
  expect(Math.abs(pill.x + pill.width / 2 - 195), "title centred").toBeLessThanOrEqual(8);
  await picture(page, "download-files", 390);
  await open("access", "Access");
  await expect(page.locator("[data-access-summary]")).toBeVisible();
  await picture(page, "download-access", 390);
  await open("sales", "Sales page");
  await picture(page, "download-sales", 390);
  await open("publish", "Publish");
  await picture(page, "download-publish", 390);
  // A step left wanting something is marked on its circle and said to a screen reader.
  await open("details", "Details");
  await expect(rail.locator("[data-slot=stepper-attention]")).toHaveCount(0);
  // Typing before the page is live would be thrown away.
  await expect.poll(() => page.getByRole("textbox", { name: "Title" }).evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  await page.getByRole("textbox", { name: "Title" }).fill("");
  await page.locator("[data-slot=sticky-save-bar]").getByRole("button", { name: /^Save/ }).click();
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
  const download = page.locator("[data-slot=catalog-landing]").getByRole("link", { name: "Download", exact: true });
  await expect(download).toHaveCount(2);
  for (const link of await download.all()) await expect(link).toHaveAttribute("href", "#catalog-files");
  await expect(page.getByRole("link", { name: "Get it now" })).toHaveCount(0);
  await picture(page, "download-owned", 1440);
});
