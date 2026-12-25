import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Cancelling a volunteer shift and sending its reminder (drawings: docs/design/reference/missing-screens), and what the person on it then sees.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.SHIFT_SHOTS ?? "audit-shots/shift-cancel";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

/** Each open state as a phone and a computer draw it, light and dark. */
async function shot(page: Page, name: string, open: () => Promise<void>) {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    for (const mode of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.reload();
      await open();
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}`).toBe(true);
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  // Nothing stays open for the next step.
  await page.reload();
}

test("a leader sends a reminder and calls a shift off; the person on it is told and still sees it", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page, `shift-leader-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: 2 });
  try {
    const person = await context.newPage();
    const email = await signIn(person, `shift-person-${randomUUID()}@example.invalid`);
    expect((await page.request.put(`${api}/members`, { headers, data: { email, role: "member" } })).ok()).toBe(true);
    const post = async (data: Record<string, unknown>) => {
      const response = await page.request.post(`${api}/volunteers`, { headers, data });
      expect(response.ok(), await response.text()).toBe(true);
      return await response.json() as { id: string };
    };
    expect((await person.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Maria Ochoa", locale: null, cityRegion: null } })).ok()).toBe(true);
    const roleId = (await post({ action: "role", name: "Welcome team" })).id;
    const userId = (await (await person.request.get("/api/auth/get-session")).json() as { user: { id: string } }).user.id;
    const starts = new Date(Date.now() + 3 * 86_400_000);
    starts.setUTCHours(10, 0, 0, 0);
    const slotId = (await post({ action: "slot", roleId, title: "Sunday welcome", needed: 3, startsAt: starts.toISOString(), endsAt: new Date(starts.getTime() + 5_400_000).toISOString() })).id;
    await post({ action: "assign", slotId, userId });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/workspaces/${tenant}/volunteers?day=${starts.toISOString().slice(0, 10)}`);
    const openShift = async () => {
      // A tap before the screen is live does nothing, so it is tried until the sheet is there.
      await expect(async () => {
        await page.getByRole("button", { name: "Sunday welcome", exact: true }).first().click({ timeout: 2_000 });
        await expect(page.locator("[data-shift-sheet]")).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
    };
    const openMenu = async () => {
      await openShift();
      await page.locator("[data-shift-sheet]").getByRole("button", { name: "More actions" }).click();
    };
    const control = (name: string) => (page.viewportSize()?.width ?? 0) < 1024 ? page.locator("[data-shift-actions]").getByRole("button", { name, exact: true }) : page.getByRole("menuitem", { name, exact: true });
    await shot(page, "shift-actions", openMenu);
    await openMenu();
    await control("Send a reminder").click();
    await expect(page.getByText("Reminder sent")).toBeVisible();

    await page.reload();
    const openCancel = async () => {
      await openMenu();
      await control("Cancel shift").click();
      await expect(page.locator("[data-cancel-shift]")).toContainText("Maria gets a notice in the app.");
    };
    await shot(page, "cancel-sheet", openCancel);
    await openCancel();
    const dialog = page.locator("[data-cancel-shift]");
    await dialog.getByLabel("Message Optional").fill("The hall is closed this week.");
    await dialog.getByRole("button", { name: "Cancel shift" }).click();
    await expect(page.getByText("Shift cancelled")).toBeVisible();
    await page.reload();
    await shot(page, "shift-cancelled", openShift);

    // A shift nobody answered is deleted, not cancelled.
    await post({ action: "slot", roleId, title: "Nobody yet", needed: 1, startsAt: starts.toISOString(), endsAt: new Date(starts.getTime() + 3_600_000).toISOString() });
    await page.reload();
    await expect(async () => {
      await page.getByRole("button", { name: "Nobody yet", exact: true }).first().click({ timeout: 2_000 });
      await expect(page.locator("[data-shift-sheet]")).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 60_000 });
    await page.locator("[data-shift-sheet]").getByRole("button", { name: "More actions" }).click();
    await expect(page.locator("[data-shift-actions]").getByRole("button", { name: "Cancel shift" })).toHaveCount(0);
    await page.locator("[data-shift-actions]").getByRole("button", { name: "Delete shift" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete shift" }).click();
    await expect(page.getByRole("button", { name: "Nobody yet", exact: true })).toHaveCount(0);

    // The person: told in the ministry's bell, and the shift stays on Serving with the leader's words and no answer to give.
    const notices = await (await person.request.get(`${api}/notifications`)).json() as { items: { kind: string; subject: string }[] };
    expect(notices.items.map((item) => item.kind)).toContain("volunteer_cancelled");
    expect(notices.items.map((item) => item.kind)).not.toContain("volunteer_reminder");
    await person.goto("/account/serving");
    const openRow = async () => {
      await expect(async () => {
        await person.getByTestId("serving-row").filter({ hasText: "Welcome team" }).first().click({ timeout: 2_000 });
        await expect(person.locator("[data-serving-cancelled]")).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
      await expect(person.locator("[data-serving-cancelled]")).toContainText("The hall is closed this week.");
      await expect(person.getByRole("button", { name: "Can't serve" })).toHaveCount(0);
    };
    await shot(person, "person-cancelled", openRow);
  } finally {
    await context.close();
  }
});
