import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { defaultBrand } from "../../src/lib/email/blocks";

// A date is picked from a calendar and writes the month, day and weekday; words typed earlier stay until a date is picked. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2, timezoneId: "Europe/Bucharest" });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/newsletter-typed-dates";

for (const width of [360, 390, 430]) test(`dates picked for a block and a row, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width, height: 844 });
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error" && !message.text().includes("about:srcdoc")) errors.push(message.text().slice(0, 300)); });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = { version: 2, brand: { ...defaultBrand, address: "12 Main Street" }, blocks: [
    { id: "date0001", type: "saveDate", month: "May", day: "4", weekday: "Sunday", title: "Baptism", line: "", buttonLabel: "Open", url: "" },
    { id: "events01", type: "events", items: [{ front: "date", day: "Soon", title: "Supper", url: "" }] },
  ] };
  const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()).content.blocks as { date?: string; day?: string; month?: string; weekday?: string; items?: { date?: string; day?: string }[] }[];
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  // The clock stands still only once the page is up: before that it would differ from the server's.
  await page.clock.setFixedTime(new Date("2027-01-04T10:00:00Z"));
  const drawer = page.locator('[data-editor-drawer="part"]'), calendar = page.locator('[data-slot="calendar"]');
  const edit = async (type: string) => { await page.locator(`[data-email-canvas] li[data-block-type="${type}"]`).click({ position: { x: 4, y: 4 } }); await page.locator("[data-edit-part]").click(); await expect(drawer).toBeVisible(); };
  const picture = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  };
  const pick = async () => { await drawer.locator("[data-date-field]").click(); await expect(calendar).toBeVisible(); await calendar.getByRole("button", { name: /January 15/ }).click(); await expect(calendar).toHaveCount(0); };

  await edit("saveDate");
  await expect(drawer.getByLabel("Month", { exact: true })).toHaveValue("May");
  await drawer.locator("[data-date-field]").click();
  await picture("calendar");
  await page.keyboard.press("Escape");
  await pick();
  await expect(drawer.getByLabel("Month", { exact: true })).toHaveValue("January");
  await picture("block");
  await expect.poll(async () => { const one = (await stored())[0]!; return [one.date, one.month, one.day, one.weekday]; }).toEqual(["2027-01-15", "January", "15", "Friday"]);
  await drawer.getByRole("button", { name: "Back", exact: true }).click();

  await edit("events");
  await drawer.getByRole("button", { name: "Edit row 1" }).click();
  await pick();
  await picture("row");
  await expect.poll(async () => (await stored())[1]!.items![0]).toMatchObject({ date: "2027-01-15", day: "Fri 15" });
  await page.clock.setSystemTime(new Date());
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await edit("saveDate");
  await expect(drawer.locator('[data-date-field="2027-01-15"]')).toBeVisible();
  expect(errors).toEqual([]);
});
