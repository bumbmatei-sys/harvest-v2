import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The Volunteers page as drawn (docs/design/reference/missing-screens, "tvol" and "vol"): day cards, initials, Full and missing, the joined switch.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.VOLUNTEER_SHOTS ?? "audit-shots/volunteers-page";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

test("a week of shifts is a card for each day, on a phone, a tablet and a computer", async ({ page, browser }) => {
  test.setTimeout(480_000);
  await mkdir(shots, { recursive: true });
  await signIn(page, `rota-leader-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const context = await browser.newContext({ baseURL: origin });
  const people: string[] = [];
  try {
    for (const name of ["Ruth Cole", "Daniel Park", "Ana Mendes"]) {
      const person = await context.newPage(), email = `rota-${randomUUID()}@example.invalid`;
      await signIn(person, email);
      expect((await person.request.post("/api/account/onboarding", { headers, data: { action: "save", name, locale: null, cityRegion: null } })).ok()).toBe(true);
      expect((await page.request.put(`${api}/members`, { headers, data: { email, role: "member" } })).ok()).toBe(true);
      people.push((await (await person.request.get("/api/auth/get-session")).json() as { user: { id: string } }).user.id);
      await person.close();
      await context.clearCookies();
    }
  } finally { await context.close(); }
  const post = async (data: Record<string, unknown>) => {
    const response = await page.request.post(`${api}/volunteers`, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return await response.json() as { id: string };
  };
  const roleId = (await post({ action: "role", name: "Welcome team" })).id;
  // A Monday well ahead, so that the week is whole and coming.
  const monday = new Date(Date.now() + 8 * 86_400_000);
  monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7));
  const day = monday.toISOString().slice(0, 10);
  for (const [title, offset, hour, needed, who] of [["Welcome", 0, 9, 2, [0, 1]], ["Worship", 0, 8, 3, [2, 1]], ["Prayer", 2, 19, 1, [0]], ["Food bank", 5, 10, 4, [2, 1, 0]], ["Kids", 6, 9, 2, [2]]] as const) {
    const starts = new Date(monday.getTime() + offset * 86_400_000);
    starts.setUTCHours(hour, 0, 0, 0);
    const slotId = (await post({ action: "slot", roleId, title, needed, startsAt: starts.toISOString(), endsAt: new Date(starts.getTime() + 5_400_000).toISOString() })).id;
    for (const index of who) await post({ action: "assign", slotId, userId: people[index] });
  }
  await page.goto(`/workspaces/${tenant}/volunteers?day=${day}`);
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]] as const) {
    for (const mode of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.reload();
      await expect(page.locator('[data-shift-row="Kids"]')).toBeVisible();
      if (width < 1024) await expect(page.locator("[data-phone-title]")).toContainText("Volunteers");
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/shifts-${width}-${mode}.png` });
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}`).toBe(true);
    }
  }
  await expect(page.locator('[data-shift-row="Welcome"]')).toContainText("Full");
  await expect(page.locator('[data-shift-row="Worship"]')).toContainText("1 missing");
  // Both times in the morning: the half of the day is said once.
  await expect(page.locator('[data-shift-row="Worship"]')).toContainText(/\d:00 to \d{1,2}:30\s[AP]M/);
  // On a computer a shift opens in the middle of the screen.
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  const detail = page.getByRole("dialog", { name: "Worship" });
  await expect(async () => {
    await page.locator('[data-shift-row="Worship"] button').click({ timeout: 2_000 });
    await expect(detail).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  const box = (await detail.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThan(2);
  await page.screenshot({ path: `${shots}/shift-1440-light.png` });
  await page.keyboard.press("Escape");
  // The search stays visible and keeps filtering on narrow screens too.
  await page.getByRole("searchbox", { name: "Search shifts" }).fill("Kids");
  await expect(page.locator("[data-shift-row]")).toHaveCount(1);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.getByRole("searchbox", { name: "Search shifts" })).toBeVisible();
  await expect(page.locator("[data-shift-row]")).toHaveCount(1);
  // Nothing to review and the day to mark, on a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [tab, name] of [["requests", "requests-empty"], ["availability", "away"]] as const) {
    await page.goto(`/workspaces/${tenant}/volunteers?tab=${tab}`);
    await expect(page.locator(tab === "requests" ? "[data-requests]" : "[data-availability]")).toBeVisible();
    await expect(page.locator("[data-phone-title]")).toContainText("Volunteers");
    await settleForAxe(page);
    await page.screenshot({ path: `${shots}/${name}-390-light.png` });
  }
  const mark = (await page.locator("[data-availability-toggle]").boundingBox())!;
  expect(mark.width).toBeGreaterThan(300);
});
