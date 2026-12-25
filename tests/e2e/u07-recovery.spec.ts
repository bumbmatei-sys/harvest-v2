import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import type { Page, Route } from "@playwright/test";
import { expect as base, test } from "./helpers/test";
import { addMember, api as call, seedFollowUp } from "./helpers/follow-up";
import { dir, look, send } from "./helpers/journey";
import { database } from "./helpers/reading-plans";
import { signIn } from "./helpers/session";

// U07-07: recovery around the handoffs. A save the connection drops is said to be not saved and counts once when pressed again; a permission or an
// invitation taken away between opening and pressing is refused and changes nothing. Synthetic records; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
// No service worker, or a save meant to be lost could get past page.route.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", serviceWorkers: "block" });

/** Loses the next `method` request to `url`: before it arrives, or (with `arrived`) after the server has done it and before the answer is back. */
async function loseOnce(page: Page, url: string, method: string, arrived = false) {
  const lost = { count: 0 };
  const handler = async (route: Route) => {
    if (route.request().method() !== method || lost.count) return route.fallback();
    lost.count += 1;
    if (arrived) expect((await route.fetch()).ok()).toBe(true);
    await route.abort("connectionfailed");
  };
  await page.route(url, handler);
  return lost;
}
const caseOf = async (page: Page, apiRoot: string, id: string) => {
  const found = await (await page.request.get(`${apiRoot}/followup-cases/${id}`)).json() as { case?: { version: number; assigneeId: string | null }; version?: number; assigneeId?: string | null };
  const one = found.case ?? found;
  return { version: one.version, assigneeId: one.assigneeId };
};
const userId = (email: string) => database(async (admin) => (await admin.query("select id from users where email = $1", [email])).rows[0].id as string);
const press = (page: Page) => page.locator("form").filter({ has: page.locator("#follow-up-assignee") }).filter({ visible: true }).getByRole("button", { name: /^(Assign|Reassign)$/ });
/** The case page with its assignee control open. */
async function openAssign(page: Page, url: string) {
  await page.goto(url);
  const picker = page.locator("#follow-up-assignee").filter({ visible: true });
  await expect(async () => {
    // Unassigned, the page has an Assign button; assigned, the row of who looks after it opens the same control.
    if (await picker.count() === 0) await page.locator("button[data-case-assignee]:visible").or(page.getByRole("button", { name: "Assign", exact: true })).first().click({ timeout: 2_000 });
    await expect(picker).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  return picker;
}

for (const width of [390, 1440]) {
  const size = { width, height: width === 390 ? 844 : 900 };

  test(`a follow-up assigned over a dropped connection says so and counts once, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize(size);
    await signIn(page, `recovery-${randomUUID()}@example.invalid`);
    const { root, apiRoot, cases } = await seedFollowUp(page, browser, ["Synthetic Visitor"]);
    const one = await addMember(page, browser, "member", apiRoot), two = await addMember(page, browser, "member", apiRoot);
    const first = await userId(one.email), second = await userId(two.email);
    await one.context.close(); await two.context.close();
    const url = `${root}/connect/follow-up/${cases[0].id}`;

    // The request never arrives: nothing is saved, and the next press saves once.
    let picker = await openAssign(page, url);
    const before = await caseOf(page, apiRoot, cases[0].id);
    expect(before.assigneeId).toBeNull();
    let lost = await loseOnce(page, "**/followup-cases/*", "PATCH");
    await picker.selectOption(first);
    await press(page).click();
    await expect.poll(() => lost.count).toBe(1);
    await expect(page.getByRole("alert").filter({ hasText: /connect/i }).first()).toBeVisible();
    await look(page, "u07-recovery-assign", width);
    expect(await caseOf(page, apiRoot, cases[0].id)).toEqual(before);
    await press(page).click();
    await expect.poll(async () => (await caseOf(page, apiRoot, cases[0].id)).assigneeId).toBe(first);
    expect((await caseOf(page, apiRoot, cases[0].id)).version).toBe(before.version! + 1);

    // The answer is lost after the save: pressing again is refused as out of date, and it has still counted once.
    await page.unrouteAll();
    picker = await openAssign(page, url);
    lost = await loseOnce(page, "**/followup-cases/*", "PATCH", true);
    await picker.selectOption(second);
    await press(page).click();
    await expect.poll(() => lost.count).toBe(1);
    await expect(page.getByRole("alert").filter({ hasText: /connect/i }).first()).toBeVisible();
    await press(page).click();
    await expect(page.getByRole("alert").filter({ hasText: /changed|reload/i }).first()).toBeVisible();
    expect(await caseOf(page, apiRoot, cases[0].id)).toEqual({ assigneeId: second, version: before.version! + 2 });
  });

  test(`a serving invitation answered over a dropped connection says so and counts once, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(400_000);
    await page.setViewportSize(size);
    await signIn(page, `recovery-${randomUUID()}@example.invalid`);
    const tenant = (await send(page, "post", "/api/workspaces", { name: "Grace Community Church", audience: "church" })).tenantId as string;
    const volunteers = `/api/workspaces/${tenant}/volunteers`;
    const team = (await send(page, "post", volunteers, { action: "role", name: "Welcome team" })).id as string;
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const shift = (await send(page, "post", volunteers, { action: "slot", roleId: team, title: "Sunday welcome", needed: 2, startsAt: `${day}T07:00:00Z`, endsAt: `${day}T09:00:00Z` })).id as string;
    const taken = () => database(async (admin) => (await admin.query("select count(*)::int as n from volunteer_assignments where slot_id = $1", [shift])).rows[0].n as number);

    for (const arrived of [false, true]) {
      const email = `recovery-helper-${randomUUID()}@example.invalid`;
      const context = await browser.newContext({ viewport: size, reducedMotion: "reduce", serviceWorkers: "block" }), helper = await context.newPage();
      try {
        await signIn(helper, email);
        await send(page, "post", `${volunteers}/invitations`, { roleId: team, email, slotIds: [shift] });
        await helper.goto("/account/serving");
        const card = helper.locator('[data-serving-invitation="Welcome team"]'), had = await taken();
        await card.getByRole("checkbox").check();
        const lost = await loseOnce(helper, "**/api/account/serving/invitations", "POST", arrived);
        await card.getByRole("button", { name: "Accept", exact: true }).click();
        await expect.poll(() => lost.count).toBe(1);
        await expect(helper.locator("[data-sonner-toast]").filter({ hasText: /connect/i }).first()).toBeVisible();
        if (!arrived) {
          expect(await taken()).toBe(had);
          await card.getByRole("button", { name: "Accept", exact: true }).click();
        }
        // Whether it was lost on the way or on the way back, the shift is theirs, once, and nothing is left to answer.
        await expect(helper.locator('[data-serving-shift="Sunday welcome"]')).toBeVisible();
        await expect(card).toHaveCount(0);
        expect(await taken()).toBe(had + 1);
      } finally { await context.close(); }
    }
  });

  test(`what is taken away between opening and pressing is refused and changes nothing, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(400_000);
    await page.setViewportSize(size);
    await signIn(page, `recovery-${randomUUID()}@example.invalid`);
    const { tenantId, root, apiRoot, cases } = await seedFollowUp(page, browser, ["Synthetic Visitor"]);

    // An admin has the case open; their role becomes viewer; then they press Assign.
    const admin = await addMember(page, browser, "admin", apiRoot, size);
    const member = await addMember(page, browser, "member", apiRoot);
    const picked = await userId(member.email);
    await member.context.close();
    try {
      const picker = await openAssign(admin.page, `${root}/connect/follow-up/${cases[0].id}`);
      await picker.selectOption(picked);
      const before = await caseOf(page, apiRoot, cases[0].id);
      expect((await call(page, "put", `${apiRoot}/members`, { email: admin.email, role: "viewer" })).status).toBe(200);
      const answered = admin.page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes("/followup-cases/"));
      await press(admin.page).click();
      expect([403, 404]).toContain((await answered).status());
      await expect(admin.page.getByRole("alert").filter({ visible: true }).first()).toBeVisible();
      expect(await caseOf(page, apiRoot, cases[0].id)).toEqual(before);
      for (const where of ["follow-up", "waiting"]) {
        await admin.page.goto(`${root}/connect/${where}`);
        await expect(admin.page.getByText("Synthetic Visitor")).toHaveCount(0);
      }
    } finally { await admin.context.close(); }

    // A person has an invitation to serve open; the leader withdraws it; then they press Accept.
    const volunteers = `/api/workspaces/${tenantId}/volunteers`;
    const team = (await send(page, "post", volunteers, { action: "role", name: "Welcome team" })).id as string;
    const email = `recovery-helper-${randomUUID()}@example.invalid`;
    const context = await browser.newContext({ viewport: size, reducedMotion: "reduce" }), helper = await context.newPage();
    try {
      await signIn(helper, email);
      const invitation = (await send(page, "post", `${volunteers}/invitations`, { roleId: team, email, slotIds: [] }));
      await helper.goto("/account/serving");
      const card = helper.locator('[data-serving-invitation="Welcome team"]');
      await card.getByRole("checkbox").check();
      await page.goto(`${root}/connect/waiting?kind=serving`);
      await expect(page.locator("[data-waiting-rows] li")).toHaveCount(1);
      const id = invitation.id ?? (await (await page.request.get(`${volunteers}/invitations?roleId=${team}`)).json()).invitations[0].id;
      await send(page, "put", `${volunteers}/invitations`, { action: "withdraw", id });
      await card.getByRole("button", { name: "Accept", exact: true }).click();
      await expect(helper.locator("[data-sonner-toast]").first()).toBeVisible();
      await expect(card).toHaveCount(0);
      expect(await database(async (admin) => (await admin.query("select status from volunteer_invitations where id = $1", [id])).rows[0].status)).toBe("revoked");
      expect(await database(async (admin) => (await admin.query("select count(*)::int as n from volunteers where role_id = $1", [team])).rows[0].n)).toBe(0);
      await page.goto(`${root}/connect/waiting?kind=serving`);
      await expect(page.getByText("Nothing of this kind is waiting").or(page.getByText("Nobody is waiting"))).toBeVisible();
    } finally { await context.close(); }
  });
}
