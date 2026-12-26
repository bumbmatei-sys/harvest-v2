import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Statement import, Change match (PR #491's choose_person and choose_recurring): staff confirm a payment with another person and one of that person's
// live recurring gifts in the payment's currency (ended schedules and other currencies are not offered); confirming again records nothing new.
// 1440 and 390, light and dark, axe, 44px taps on phones, no sideways scroll. Synthetic data only (example.invalid). Screenshots go to
// IMPORT_SHOTS (default under test-results); never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.IMPORT_SHOTS ?? "test-results/import-choose-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const email = (tag: string) => `import-${tag}-${randomUUID().slice(0, 8)}@example.invalid`;
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

async function audit(page: Page, name: string, phone: boolean, scope = "body") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("statement import: change the match to another person and schedule, confirm once; 1440 and 390", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page, email("owner"));
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, giving = `${api}/giving`;
  const person = async (name: string) => { const response = await post(page, `${api}/contacts`, { name, email: email("donor") }); expect(response.status()).toBe(201); return (await response.json()).id as string; };
  const ana = await person("Ana Popescu"), maria = await person("Maria Ionescu");
  const schedule = async (data: Record<string, unknown>) => { const response = await post(page, `${giving}/recurrences`, { contactId: ana, frequency: "monthly", ...data }); expect(response.ok()).toBe(true); return (await response.json()).id as string; };
  const live = await schedule({ amountCents: "2500", currency: "EUR", startsOn: isoDaysAgo(40) });
  await schedule({ amountCents: "9900", currency: "USD", startsOn: isoDaysAgo(40) });
  const ended = await schedule({ amountCents: "1000", currency: "EUR", startsOn: isoDaysAgo(90) });
  expect((await page.request.patch(`${giving}/recurrences/${ended}`, { headers: { origin }, data: { endsOn: isoDaysAgo(30) } })).ok()).toBe(true);

  // A statement with a payment from a name nobody has, and one that names Maria.
  const csv = Buffer.from(["Booked on,Amount,Currency,Description,Payer name", `${isoDaysAgo(3)},25.00,EUR,Monthly gift,Unknown Synthetic Payer`,
    `${isoDaysAgo(2)},10.00,EUR,Gift,Maria Ionescu`].join("\n"));
  await page.goto(`/workspaces/${tenant}/giving/import`);
  await page.getByRole("button", { name: "Choose a statement" }).filter({ visible: true }).click();
  await page.locator("#statement-file").setInputFiles({ name: "statement.csv", mimeType: "text/csv", buffer: csv });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await page.getByRole("dialog", { name: "Columns and dates" }).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("[data-screen-counts]")).toContainText("2New");
  const review = page.getByRole("list", { name: "Payments to review" });
  await expect(review.getByRole("listitem").filter({ hasText: "Unknown Synthetic Payer" })).toContainText("Who is this?");
  const rows = (await (await page.request.get(`${giving}/statements?page=1`)).json()).rows as { id: string; counterpartyName: string }[];
  const unknownRow = rows.find((row) => row.counterpartyName === "Unknown Synthetic Payer")!.id, mariaRow = rows.find((row) => row.counterpartyName === "Maria Ionescu")!.id;

  // ---- 1440: Change match → Ana → her live EUR schedule (the ended one and the USD one are not offered) → Confirm.
  await review.getByRole("button", { name: /Unknown Synthetic Payer/ }).click();
  const payment = page.getByRole("dialog", { name: "Unknown Synthetic Payer" });
  await expect(payment.getByRole("button", { name: "Confirm" })).toBeDisabled();
  await payment.getByRole("button", { name: "Choose a person" }).click();
  const dialog = page.getByRole("dialog", { name: "Change match" });
  await expect(dialog.locator("[data-statement-schedules]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Choose person" }).click();
  await page.getByPlaceholder("Search people").fill("Ana");
  await page.getByRole("option", { name: "Ana Popescu" }).click();
  await expect(dialog.locator("[data-gift-person]")).toHaveText("Ana Popescu");
  await expect(dialog.locator("[data-schedule-option]")).toHaveCount(2);
  await expect(dialog.locator(`[data-schedule-option="${live}"]`)).toContainText("€25.00 · Monthly");
  await expect(dialog.locator(`[data-schedule-option="${ended}"]`)).toHaveCount(0);
  await dialog.locator(`[data-schedule-option="${live}"]`).click();
  await audit(page, "change-match-1440", false);
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("[data-statement-notice]")).toHaveText("1 gift recorded");
  await expect(review.getByRole("listitem").filter({ hasText: "Unknown Synthetic Payer" })).toHaveCount(0);
  // The gift is Ana's and settles her schedule's due date; confirming again (even with another pick) records nothing new.
  const anaHistory = async () => (await (await page.request.get(`${giving}/donors/${ana}/history`)).json()) as { count: number };
  expect((await anaHistory()).count).toBe(1);
  const again = await post(page, `${giving}/statements/review`, { action: "confirm", rows: [{ id: unknownRow, match: { kind: "choose_person", contactId: maria } }] });
  expect(again.ok()).toBe(true);
  expect((await anaHistory()).count).toBe(1);
  expect(((await (await page.request.get(`${giving}/donors/${maria}/history`)).json()) as { count: number }).count).toBe(0);
  const recurring = (await (await page.request.get(`${giving}/recurrences`)).json()) as { occurrences: { recurrenceId: string; status: string }[] };
  expect(recurring.occurrences.some((occurrence) => occurrence.recurrenceId === live && occurrence.status === "settled")).toBe(true);
  await audit(page, "review-1440", false);

  // ---- 390: the dialog is full screen; Maria's payment goes to Ana with no schedule.
  const phoneContext = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const phone = await phoneContext.newPage();
  phone.on("pageerror", (error) => errors.push(error.message));
  await phone.goto(`/workspaces/${tenant}/giving/import`);
  await expect(phone.locator(`[data-statement-row="${mariaRow}"]`)).toBeVisible();
  await audit(phone, "review-390", true, "[data-shell-content]");
  await phone.locator(`[data-statement-row="${mariaRow}"]`).click();
  await phone.getByRole("dialog", { name: "Maria Ionescu" }).getByRole("button", { name: "Change match" }).click();
  const sheet = phone.getByRole("dialog", { name: "Change match" });
  // The suggestion's person comes in first; staff change it.
  await expect(sheet.locator("[data-gift-person]")).toHaveText("Maria Ionescu");
  expect((await sheet.boundingBox())!.width).toBe(390);
  await sheet.getByRole("button", { name: "Change person" }).click();
  await phone.getByPlaceholder("Search people").fill("Ana");
  await phone.getByRole("option", { name: "Ana Popescu" }).click();
  await expect(sheet.locator("[data-schedule-option]")).toHaveCount(2);
  await expect(sheet.getByRole("radio", { name: "No recurring gift" })).toBeChecked();
  await audit(phone, "change-match-390", true, '[role="dialog"]');
  await sheet.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(phone.locator("[data-statement-notice]")).toHaveText("1 gift recorded");
  expect((await anaHistory()).count).toBe(2);
  expect((await post(page, `${giving}/statements/review`, { action: "confirm", rows: [{ id: mariaRow, match: { kind: "choose_person", contactId: ana } }] })).ok()).toBe(true);
  expect((await anaHistory()).count).toBe(2);
  await phoneContext.close();
  expect(errors).toEqual([]);
});
