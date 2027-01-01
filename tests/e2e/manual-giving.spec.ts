import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { tabItem, unifiedNavOn } from "./helpers/unified-nav";

// Manual giving screens (founder approval 10 Dec 2026): Gifts (record, correct and refund a general gift), the printable receipt and yearly statement
// with their PDFs, the person's Giving tab (profile-block6), Recurring gifts (add, not recorded yet, settle by recording, the bell), the bank statement
// import (upload, map, confirm, discard, no duplicates on a second upload) and the refusal for a plain member. 1440 and 390, light and dark, axe,
// sideways scroll and 44px taps on phones. Synthetic data only (example.invalid). Screenshots go to GIVING_SHOTS (default under test-results); never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.GIVING_SHOTS ?? "test-results/giving-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const email = (tag: string) => `giving-${tag}-${randomUUID().slice(0, 8)}@example.invalid`;
const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) => page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });
const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const thisYear = new Date().getUTCFullYear();

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function setup(page: Page) {
  await signIn(page, email("owner"));
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const campaign = await post(page, `/api/workspaces/${tenant}/campaigns`, { name: "Winter outreach", type: "conference" }, { "Idempotency-Key": randomUUID() });
  expect(campaign.status()).toBe(201);
  const person = async (name: string) => {
    const response = await post(page, `/api/workspaces/${tenant}/contacts`, { name, email: email("donor") });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  };
  return { tenant, campaignId: (await campaign.json()).id as string, ana: await person("Ana Popescu"), maria: await person("Maria Ionescu"), giving: `/api/workspaces/${tenant}/giving` };
}
async function phoneContext(browser: Browser, owner: Page) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}
async function choosePerson(page: Page, dialogName: string, name: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByRole("button", { name: "Choose person" }).click();
  await page.getByPlaceholder("Search people").fill(name.split(" ")[0]);
  await page.getByRole("option", { name }).click();
  await expect(dialog.locator("[data-gift-person]")).toHaveText(name);
}

test("gifts: record, correct and refund a general gift; receipt and statement with PDFs; the person's Giving tab", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { tenant, campaignId, ana, giving } = await setup(page);
  // Two more gifts from Ana by API: EUR for the campaign this year, USD last year (two statement years, two currencies).
  for (const gift of [{ amountCents: "2500", currency: "EUR", giftDate: `${thisYear}-05-01`, campaignId, contactId: ana }, { amountCents: "3000", currency: "USD", giftDate: `${thisYear - 1}-12-24`, fundName: "Missions", contactId: ana, methodLabel: "Cash" }]) {
    expect((await post(page, `${giving}/gifts`, { ...gift, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  }

  // Receipts footer (Giving > Receipts).
  await page.goto(`/workspaces/${tenant}/giving/receipt-settings`);
  await expect(page.getByRole("heading", { name: "Receipts", level: 1 })).toBeVisible();
  await hydrated(page);
  await page.getByRole("textbox", { name: "Receipt footer" }).fill("Registered charity 000-SYNTHETIC. Thank you for your support.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved").first()).toBeVisible();
  await audit(page, "receipts-1440", false);

  // Gifts: the sidebar entries, then Record gift through the form (person from the CRM picker, a fund name, the method).
  await page.goto(`/workspaces/${tenant}/giving/gifts`);
  await expect(page.getByRole("heading", { name: "Gifts", level: 1 })).toBeVisible();
  await hydrated(page);
  const sidebar = page.locator("[data-sidebar=sidebar]").first();
  // With the unified menu these are tabs of Manage's Finance section.
  for (const name of ["Gifts", "Recurring gifts", "Import statement", "Receipts"]) await expect(unifiedNavOn ? await tabItem(page, name) : sidebar.getByRole("link", { name, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Record gift" }).first().click();
  const record = page.getByRole("dialog", { name: "Record gift" });
  await record.getByLabel("Currency").selectOption("USD");
  await record.getByLabel(/^Amount/).fill("50");
  await choosePerson(page, "Record gift", "Ana Popescu");
  // With projects to choose from, a fund is typed by name under More details.
  await record.getByRole("button", { name: "More details" }).click();
  await record.getByLabel("Fund", { exact: true }).fill("Building fund");
  await record.getByLabel("Method").selectOption("transfer");
  await record.getByLabel("Our ministry confirmed this gift outside Harvest.").check();
  await page.screenshot({ path: `${dir}/gifts-1440-record-light.png` });
  await record.getByRole("button", { name: "Record gift" }).click();
  await expect(record).toBeHidden();
  const table = page.getByRole("list", { name: "Gifts", exact: true });
  await expect(table.getByRole("listitem").filter({ hasText: "Building fund" })).toContainText("$50");
  await expect(table.getByRole("listitem").filter({ hasText: "Winter outreach" })).toContainText("€25");

  // Correct the $50 gift to $60: the original is reversed, a correction and a new gift follow.
  await table.getByRole("listitem").filter({ hasText: "Building fund" }).filter({ hasText: "$50" }).getByRole("button", { name: /^Actions for Ana Popescu/ }).click();
  await page.getByRole("menuitem", { name: "Correct" }).click();
  const correct = page.getByRole("dialog", { name: "Correct a gift" });
  await correct.getByLabel("Correct amount").fill("60");
  await correct.getByLabel("Our ministry confirmed the corrected details.").check();
  await correct.getByRole("button", { name: "Record correction" }).click();
  await expect(correct).toBeHidden();
  await expect(table.getByRole("listitem").filter({ hasText: "Gift correction" })).toContainText("-$50");
  await expect(table.getByRole("listitem").filter({ hasText: "$50" }).filter({ hasText: "Voided" })).toHaveCount(1);
  await expect(table.getByRole("listitem").filter({ hasText: "$60" })).not.toContainText("Voided");

  // Refund the EUR gift: confirm, then it shows reversed with its correction row.
  await table.getByRole("listitem").filter({ hasText: "Winter outreach" }).filter({ hasText: "€25" }).getByRole("button", { name: /^Actions for Ana Popescu/ }).click();
  await page.getByRole("menuitem", { name: "Refund" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Refund" }).click();
  await expect(table.getByRole("listitem").filter({ hasText: "-€25" })).toHaveCount(1);
  await expect(table.getByRole("listitem").filter({ hasText: "€25", hasNotText: "-€25" })).toContainText("Voided");
  await audit(page, "gifts-1440", false);

  // Export: the list as searched, and a year by donor.
  await page.locator("[data-gifts-export]").click();
  await expect(page.getByRole("menuitem", { name: `Donor totals ${new Date().getUTCFullYear()}` })).toBeVisible();
  await page.screenshot({ path: `${dir}/gifts-1440-export-light.png` });
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export gifts" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("gifts.csv");
  const saved = await readFile(await file.path(), "utf8");
  expect(saved).toContain("Date,Donor,Email,Amount,Currency");
  expect(saved).toContain("Ana Popescu");

  // The detail sheet: a reversed gift keeps only its receipt.
  await table.getByRole("listitem").filter({ hasText: "$60" }).getByRole("button", { name: /^(?!Actions)/ }).click();
  const sheet = page.locator("[data-ledger-entry]");
  await expect(sheet.getByRole("button", { name: "Refund" })).toBeVisible();
  await page.screenshot({ path: `${dir}/gifts-1440-detail-light.png` });
  await sheet.getByRole("link", { name: "Receipt" }).click();

  // Receipt (order detail page): number, ministry, donor, footer, total; the PDF downloads.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Receipt #\d+$/);
  const number = (await page.getByRole("heading", { level: 1 }).textContent())!.replace(/\D/g, "");
  await expect(page.locator("[data-receipt-ministry]")).toHaveText("Grace Community Church");
  await expect(page.locator("[data-receipt-donor]")).toHaveText("Ana Popescu");
  await expect(page.locator("[data-receipt-footer]")).toContainText("000-SYNTHETIC");
  await expect(page.locator('[data-receipt-total="USD"]')).toContainText("$60.00");
  const pdf = await page.request.get((await page.locator("[data-receipt-pdf]").getAttribute("href"))!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["content-disposition"]).toContain(`gift-receipt-${number}.pdf`);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const receiptUrl = page.url();
  // Reopening keeps the number.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Receipt #${number}`);
  await audit(page, "receipt-1440", false);
  await page.emulateMedia({ media: "print" });
  await page.screenshot({ path: `${dir}/receipt-1440-print.png`, fullPage: true });
  await page.emulateMedia({ media: "screen" });

  // The person's Giving tab: totals per currency (net of the correction and the refund), real gifts only, first and last gift, statements per year.
  await page.goto(`/workspaces/${tenant}/crm/people/${ana}`);
  await hydrated(page);
  await page.getByRole("tab", { name: "Giving" }).click();
  const card = page.locator("[data-donor-giving]");
  await expect(card.locator('[data-donor-total="USD"]')).toContainText("$90.00");
  await expect(card.locator('[data-donor-total="EUR"]')).toContainText("€0.00");
  await expect(card.locator("[data-donor-count]")).toHaveText("2");
  await expect(card.locator('[data-donor-gift="refunded"]')).toHaveCount(1);
  await expect(card.locator('[data-donor-gift="corrected"]')).toHaveCount(1);
  await expect(card.getByRole("link", { name: `Statement ${thisYear - 1}` })).toBeVisible();
  await card.getByRole("combobox", { name: "Filter by status" }).click();
  await page.getByRole("option", { name: "Refunded" }).click();
  await expect(card.locator("[data-donor-gift]")).toHaveCount(1);
  await card.getByRole("combobox", { name: "Filter by status" }).click();
  await page.getByRole("option", { name: "All" }).click();
  await audit(page, "person-giving-1440", false);
  await card.getByRole("link", { name: `Statement ${thisYear}` }).click();

  // Yearly statement: one numbered statement per currency; the PDF downloads.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Giving statement ${thisYear}`);
  await expect(page.locator("[data-receipt-donor]")).toHaveText("Ana Popescu");
  await expect(page.locator('[data-receipt-total="USD"]')).toContainText("$60.00");
  await expect(page.locator('[data-receipt-total="EUR"]')).toContainText("€0.00");
  const statement = await page.request.get((await page.locator("[data-receipt-pdf]").getAttribute("href"))!);
  expect(statement.status()).toBe(200);
  expect(statement.headers()["content-disposition"]).toContain(`giving-statement-${thisYear}.pdf`);
  await audit(page, "statement-1440", false);

  // Phone (390): Gifts with the search and the round add button, a gift full screen with its actions in the More menu; the receipt; the Giving tab.
  const phone = await phoneContext(browser, page);
  await phone.goto(`/workspaces/${tenant}/giving/gifts`);
  await expect(phone.locator("[data-ledger-phone-rows]")).toBeVisible();
  await expect(phone.locator("[data-phone-count]")).toHaveText("6 gifts");
  await audit(phone, "gifts-390", true);
  if (await phone.locator("[data-phone-more]:visible").count()) {
    await phone.locator("[data-phone-more]:visible").click();
    // A button, not a page link: it asks the download limit first, then hands the file to the browser.
    await expect(phone.getByRole("button", { name: "Export gifts" })).toBeVisible();
    await audit(phone, "gifts-390-export", true);
    const [file] = await Promise.all([phone.waitForEvent("download"), phone.getByRole("button", { name: "Export gifts" }).click()]);
    expect(file.url()).toMatch(/\/giving\/gifts\/export$/);
  }
  await phone.locator("[data-ledger-row]").filter({ hasText: "+$60.00" }).click();
  await expect(phone.getByTestId("phone-detail-header")).toBeVisible();
  await phone.getByRole("button", { name: "Entry actions" }).click();
  await expect(phone.getByRole("menuitem", { name: "Receipt" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(phone, mode); await phone.screenshot({ path: `${dir}/gifts-390-detail-${mode}.png` }); }
  await scheme(phone, "light");
  await phone.keyboard.press("Escape");
  await phone.goto(`${receiptUrl}`);
  await expect(phone.locator("[data-receipt-pdf]")).toBeVisible();
  await audit(phone, "receipt-390", true);
  // No card runs off the side of the receipt on a phone.
  const right = await phone.locator("[data-print-document] [data-slot=card]").evaluateAll((cards) => Math.max(...cards.map((card) => card.getBoundingClientRect().right)));
  expect(right).toBeLessThanOrEqual(390);
  await phone.goto(`/workspaces/${tenant}/crm/people/${ana}`);
  await phone.getByRole("navigation", { name: "Record sections" }).getByRole("button", { name: "Giving" }).click();
  await expect(phone.locator("[data-donor-giving]")).toBeVisible();
  await audit(phone, "person-giving-390", true);
  await phone.goto(`/workspaces/${tenant}/giving/gifts?create=gift`);
  await expect(phone.getByRole("dialog", { name: "Record gift" })).toBeVisible();
  await phone.screenshot({ path: `${dir}/gifts-390-record-light.png` });
  await phone.context().close();
  expect(errors).toEqual([]);
});

test("recurring gifts: add, not recorded yet, settle by recording, the bell; statement import with no duplicates; members get nothing", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { tenant, ana, maria, giving } = await setup(page);
  // Ana gives €20 monthly since 70 days ago: at least two due dates are past their seven grace days with no gift.
  const startsOn = isoDaysAgo(70);
  expect((await post(page, `${giving}/recurrences`, { contactId: ana, amountCents: "2000", currency: "EUR", frequency: "monthly", startsOn })).ok()).toBe(true);

  await page.goto(`/workspaces/${tenant}/giving/recurring`);
  await expect(page.getByRole("heading", { name: "Recurring gifts", level: 1 })).toBeVisible();
  await hydrated(page);
  const expectedRows = page.locator("[data-expected-row]");
  const before = await expectedRows.count();
  expect(before).toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-recurring-total="expected"]')).toHaveText(String(before));

  // Add a recurring gift by name through the form (monthly from today).
  await page.getByRole("button", { name: "Add recurring gift" }).first().click();
  const add = page.getByRole("dialog", { name: "Add a recurring gift" });
  await add.getByLabel("Name", { exact: true }).fill("Daniel Synthetic");
  await add.getByLabel("Amount").fill("40");
  await add.getByRole("button", { name: "Add recurring gift" }).click();
  await expect(add).toBeHidden();
  const table = page.getByRole("table", { name: "Recurring gifts", exact: true });
  await expect(table.getByRole("row").filter({ hasText: "Daniel Synthetic" })).toContainText("$40.00");
  await audit(page, "recurring-1440", false);

  // The bell lists the not-recorded due dates and opens Recurring gifts.
  await page.goto(`/workspaces/${tenant}/giving/gifts`);
  await hydrated(page);
  await page.getByRole("button", { name: /^Notifications/ }).first().click();
  await expect(page.locator("[data-giving-reminder]").first()).toBeVisible();
  await page.screenshot({ path: `${dir}/bell-1440-light.png` });
  await page.locator("[data-giving-reminder]").first().click();
  await expect(page).toHaveURL(/\/giving\/recurring$/);
  await expect(page.getByRole("heading", { name: "Recurring gifts", level: 1 })).toBeVisible();
  await hydrated(page);

  // Record the oldest due gift (the form opens prefilled): that due date is settled.
  const first = expectedRows.first(), dueOn = await first.getAttribute("data-expected-row");
  await first.getByRole("button", { name: /^Record gift for Ana Popescu/ }).click();
  const record = page.getByRole("dialog", { name: "Record gift" });
  await expect(record.getByLabel(/^Amount/)).toHaveValue("20.00");
  await expect(record.locator("[data-gift-person]")).toHaveText("Ana Popescu");
  await record.getByLabel("Our ministry confirmed this gift outside Harvest.").check();
  await record.getByRole("button", { name: "Record gift" }).click();
  await expect(record).toBeHidden();
  await expect(page.locator(`[data-expected-row="${dueOn}"]`)).toHaveCount(0);
  await expect(expectedRows).toHaveCount(before - 1);
  await expect(table.getByRole("row").filter({ hasText: "Ana Popescu" }).locator("[data-recurring-settled]")).toHaveAttribute("data-recurring-settled", "1");

  // End Daniel's schedule today.
  await table.getByRole("button", { name: "Actions for Daniel Synthetic" }).click();
  await page.getByRole("menuitem", { name: "End today" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "End today" }).click();
  await expect(table.getByRole("row").filter({ hasText: "Daniel Synthetic" })).toContainText("Until");

  // Phone (390): the recurring page.
  const phone = await phoneContext(browser, page);
  await phone.goto(`/workspaces/${tenant}/giving/recurring`);
  // The phone list header (phone batch 1): search with the round add button, the status pills, the count (read out, not drawn, on the unified phone); the desktop totals are dropped.
  await expect(phone.locator("main [data-phone-count]")).toHaveText("2 recurring givers");
  await expect(phone.locator("[data-recurring-summary]")).toBeHidden();
  await audit(phone, "recurring-390", true);

  // Statement import: upload, map (guessed from the headers), import; one person match, one new gift, an outgoing payment left out.
  const csv = Buffer.from([
    "Booked on,Amount,Currency,Description,Payer name",
    `${isoDaysAgo(3)},15.00,EUR,Monthly gift,Maria Ionescu`,
    `${isoDaysAgo(2)},12.50,USD,Gift,Unknown Synthetic Payer`,
    `${isoDaysAgo(2)},-40.00,USD,Rent,Hall Landlord`,
  ].join("\n"));
  const upload = async (target: Page) => {
    await target.getByRole("button", { name: "Choose a statement" }).filter({ visible: true }).click();
    await target.locator("#statement-file").setInputFiles({ name: "statement.csv", mimeType: "text/csv", buffer: csv });
    await target.getByRole("button", { name: "Upload", exact: true }).click();
    await expect(target.getByRole("dialog", { name: "Columns and dates" })).toBeVisible();
  };
  await page.goto(`/workspaces/${tenant}/giving/import`);
  await expect(page.getByRole("heading", { name: "Bank statement", level: 1 })).toBeVisible();
  await hydrated(page);
  await audit(page, "import-1440-upload", false);
  await upload(page);
  const columns = page.getByRole("dialog", { name: "Columns and dates" });
  await expect(columns.getByLabel("Field for Payer name")).toHaveValue("counterpartyName");
  await audit(page, "import-1440-map", false);
  await columns.getByRole("button", { name: "Done" }).click();
  const counts = page.locator("[data-screen-counts]");
  await expect(counts).toContainText("2New");
  await expect(counts).toContainText("0Recorded");
  await expect(counts).toContainText("1Going out");
  const review = page.getByRole("list", { name: "Payments to review" });
  await expect(review.getByRole("listitem").filter({ hasText: "Maria Ionescu" })).toContainText("Matched");
  await expect(review.getByRole("listitem").filter({ hasText: "Unknown Synthetic Payer" })).toContainText("Who is this?");
  await audit(page, "import-1440-review", false);
  // The one button records what is matched; the other payment stays.
  await page.getByRole("button", { name: /^Record 1 gift, / }).filter({ visible: true }).click();
  await expect(page.locator("[data-statement-notice]")).toHaveText("1 gift recorded");
  await expect(counts).toContainText("1Recorded");
  await review.getByRole("button", { name: /Unknown Synthetic Payer/ }).click();
  // Nothing is chosen for an unmatched payment; "Without a name" lets it be recorded without a person.
  const unknown = page.getByRole("dialog", { name: "Unknown Synthetic Payer" });
  await expect(unknown.getByRole("button", { name: "Confirm" })).toBeDisabled();
  await unknown.getByRole("button", { name: "Without a name" }).click();
  await expect(unknown.getByRole("button", { name: "Confirm" })).toBeEnabled();
  await unknown.getByRole("button", { name: "Discard" }).click();
  await expect(page.locator("[data-statement-notice]")).toHaveText("1 payment discarded");
  await expect(page.getByText("Nothing to review").locator("visible=true")).toBeVisible();

  // The same file again: the mapping comes back, Maria's recorded payment is not staged again (the discarded one is).
  await page.locator("[data-screen-menu]").filter({ visible: true }).click();
  await page.getByRole("button", { name: "Upload another statement" }).click();
  await page.locator("#statement-file").setInputFiles({ name: "statement.csv", mimeType: "text/csv", buffer: csv });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await columns.getByRole("button", { name: "Done" }).click();
  await expect(counts).toContainText("1New");
  await expect(counts).toContainText("1Recorded");
  await expect(review.getByRole("listitem").filter({ hasText: "Maria Ionescu" })).toHaveCount(0);
  // Maria's gift is on her Giving tab.
  const history = await (await page.request.get(`${giving}/donors/${maria}/history`)).json();
  expect(history.count).toBe(1);
  expect(history.totals).toEqual([{ currency: "EUR", amountCents: "1500" }]);

  await phone.goto(`/workspaces/${tenant}/giving/import`);
  await expect(phone.locator("[data-statement-row]").first()).toBeVisible();
  await audit(phone, "import-390-review", true);
  await phone.context().close();

  // A plain member: no Giving entries, the access state on every page, no Giving tab, and refused APIs.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }), member = await context.newPage();
  const memberEmail = await signIn(member, email("member"));
  expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email: memberEmail, role: "member" } })).status()).toBe(200);
  for (const path of ["gifts", "recurring", "import", "receipt-settings"]) {
    await member.goto(`/workspaces/${tenant}/giving/${path}`);
    await expect(member.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  }
  for (const name of ["Gifts", "Recurring gifts", "Import statement", "Receipts"]) await expect(member.getByRole("link", { name, exact: true })).toHaveCount(0);
  await member.goto(`/workspaces/${tenant}/crm/people/${ana}`);
  await expect(member.getByRole("tab", { name: "Giving" })).toHaveCount(0);
  await member.goto(`/workspaces/${tenant}/crm/people/${ana}/statements/${thisYear}`);
  await expect(member.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  await member.screenshot({ path: `${dir}/member-1440-light.png` });
  for (const url of [`${giving}/recurrences`, `${giving}/statements`, `${giving}/receipt-settings`, `${giving}/donors/${ana}/history`]) expect((await member.request.get(url)).status(), url).toBe(403);
  await context.close();
  expect(errors).toEqual([]);
});
