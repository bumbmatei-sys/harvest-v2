import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { addMember, seedFollowUp } from "./helpers/follow-up";
import { database } from "./helpers/reading-plans";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// U07: one list of everything waiting for an answer. Synthetic records only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

test("waiting shows each open question and invitation, opens it, and filters by kind", async ({ page, browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
  test.setTimeout(400_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `waiting-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const { tenantId, root, apiRoot, cases } = await seedFollowUp(page, browser, ["Esther Nkem"]);
  // A member to ask to serve, and a follow-up question for the person who wrote in.
  const member = await addMember(page, browser, "member", apiRoot);
  expect((await member.page.request.put("/api/account/profile", { headers, data: { name: "Maria Ochoa", locale: null, cityRegion: null } })).ok()).toBe(true);
  const team = (await (await page.request.post(`${apiRoot}/volunteers`, { headers, data: { action: "role", name: "Welcome" } })).json()).id as string;
  await database(async (admin) => {
    const id = (await admin.query("select u.id from users u where u.email = $1", [member.email])).rows[0].id as string;
    expect((await page.request.post(`${apiRoot}/volunteers/invitations`, { headers, data: { roleId: team, userId: id, slotIds: [] } })).ok()).toBe(true);
    await admin.query("alter table connect_response_subjects disable trigger user");
    try { await admin.query("insert into connect_response_subjects (tenant_id, response_id, user_id) select c.tenant_id, c.response_id, $2 from followup_cases c where c.id = $1", [cases[0].id, id]); }
    finally { await admin.query("alter table connect_response_subjects enable trigger user"); }
    await admin.query("insert into communities (tenant_id, slug, name, status, visibility, pricing) values ($1, $2, 'Morning Fellowship', 'published', 'listed', 'free')", [tenantId, `morning-${randomUUID().slice(0, 8)}`]);
  });
  await member.context.close();
  const community = (await database((admin) => admin.query("select id from communities where tenant_id = $1", [tenantId]))).rows[0].id as string;
  expect((await page.request.post(`${apiRoot}/followup-cases/${cases[0].id}/offers`, { headers, data: { kind: "community", targetId: community } })).ok()).toBe(true);
  expect((await page.request.post(`${apiRoot}/invitations`, { headers, data: { email: "lena.koch@example.invalid", role: "member" } })).ok()).toBe(true);

  const rows = page.locator("[data-waiting-rows] li");
  for (const [width, scheme] of [[390, "light"], [390, "dark"], [1440, "light"], [1440, "dark"]] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(`${root}/connect/waiting`);
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("lena.koch@example.invalid");
    await expect(rows.nth(0)).toContainText("Member, since");
    await expect(rows.nth(1)).toContainText("Esther Nkem");
    await expect(rows.nth(2)).toContainText("Maria Ochoa");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) expect(await smallTouchTargets(page, { scope: "[data-builder-screen]", heightOnly: true })).toEqual([]);
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-waiting-${width}-${scheme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`${root}/connect/waiting`);
  await expect(async () => { await page.locator("[data-waiting-menu]").filter({ visible: true }).click({ timeout: 2_000 }); await expect(page.locator("[data-waiting-filters]")).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 60_000 });
  await page.screenshot({ path: `${dir}/u07-waiting-filter-390.png` });
  await page.locator("[data-waiting-filters]").getByRole("link", { name: "Serving" }).click();
  await expect(rows).toHaveCount(1);
  // A kind with nothing says so, with the way back.
  await page.goto(`${root}/connect/waiting?kind=referral`);
  await expect(page.getByText("Nothing of this kind is waiting")).toBeVisible();
  await page.getByRole("link", { name: "Show all" }).click();
  await expect(rows).toHaveCount(3);
  await page.goto(`${root}/connect/waiting?kind=serving`);
  // A serving row opens its team.
  await rows.getByRole("link").click();
  await expect(page.locator("[data-team-sheet] [data-team-invitations]")).toContainText("Maria Ochoa");
});

test("with nothing asked, waiting says so", async ({ page }) => {
  test.setTimeout(200_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `waiting-empty-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/connect/waiting`);
  await expect(page.getByText("Nobody is waiting")).toBeVisible();
  await expect(page.locator('[data-slot="empty"] svg[data-illustration="emptyWaiting"]')).toBeVisible();
  await settleForAxe(page);
  await page.screenshot({ path: `${dir}/u07-waiting-empty-390.png` });
});
