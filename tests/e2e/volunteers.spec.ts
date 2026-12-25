import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { expectFullWidthShell } from "./helpers/layout";
import { smallTouchTargets } from "./helpers/touch-targets";
import { tabNames, unifiedNavOn } from "./helpers/unified-nav";
import { phoneListOrderProblems } from "./helpers/phone-list-order";

// Ministry > Volunteers (ministry administration screens, 5 Dec 2026): the rota by day, the week grid, teams, requests and availability at 1280, 390
// and 360, light and dark, with axe, sideways-scroll and 44px checks. Staff make a team, add a member, create an open shift, assign someone marked
// unavailable (a warning) and edit it; only staff assign; a member says they can't serve and staff approve; staff invite someone to a team; a member marks a day
// unavailable; a viewer gets the neutral access state and a refused change. Synthetic data only. Screenshots go to VOL_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const dir = process.env.VOL_SHOTS ?? "test-results/vol-shots";
// CI uploads audit-shots/ for the review of the new team form and team search (390 and 1440, dark and light).
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main [data-volunteers-tabs] a"); return !!field && Object.keys(field).some((key) => key.startsWith("__react")); });

/** The gap between the unified phone's search field and what follows it (the header band takes the first 12px). */
const belowSearch = async (page: Page, selector: string) => {
  const field = (await page.locator('[data-phone-list-head] [data-phone-slot="lead"]').boundingBox())!, next = (await page.locator(selector).boundingBox())!;
  return next.y - (field.y + field.height);
};

const between = async (page: Page, above: string, below: string) => {
  const a = (await page.locator(above).boundingBox())!, b = (await page.locator(below).boundingBox())!;
  return b.y - (a.y + a.height);
};

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean, modes: readonly ("light" | "dark")[] = ["light", "dark"]) {
  for (const mode of modes) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function person(browser: Browser, owner: Page, tenant: string, name: string, role: "admin" | "member" | "viewer", viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 1024 ? 2 : 1, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role } })).status()).toBe(200);
  return page;
}
// Sees the toast, then moves the pointer off it (a hovered toast stays) and waits for it to go, so it never covers the next control.
async function toast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
}
async function rowMenu(page: Page, title: string, item: string) {
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test("volunteers: rota, teams, requests and availability; desktop and phone, light and dark; staff, members and a viewer", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 60)}`));
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`, base = `/workspaces/${tenant}/volunteers`;
  // The Sunday of next week (7 to 13 days ahead), so "Sunday welcome" falls on a Sunday and sits in one week view whatever today is.
  const ahead = new Date(Date.now() + 7 * 86_400_000);
  const day = new Date(ahead.getTime() + ((7 - ahead.getUTCDay()) % 7) * 86_400_000).toISOString().slice(0, 10);
  const ana = await person(browser, page, tenant, "Ana Pop", "member");
  const ben = await person(browser, page, tenant, "Ben Stone", "member");
  const cara = await person(browser, page, tenant, "Cara Lind", "member");
  expect((await cara.request.post(api, { headers: { origin }, data: { action: "availability", date: day, unavailable: true } })).ok()).toBe(true);

  // Empty rota and teams first (the shared empty states).
  await page.goto(base);
  await hydrated(page);
  await expectFullWidthShell(page);
  await expect(page.locator("main").getByText("No shifts this week").first()).toBeVisible();
  await audit(page, "vol-1280-empty", false);

  // Staff: a team with a member in it.
  await page.goto(`${base}?tab=teams`);
  await hydrated(page);
  await page.locator("[data-volunteers-add]").click();
  const roleDialog = page.getByRole("dialog", { name: "New team" });
  await roleDialog.getByLabel("Name").fill("Welcome team");
  await roleDialog.getByLabel("Department").selectOption({ label: "Volunteers" });
  await roleDialog.getByLabel("Description").fill("Doors, greeting and seating.");
  await roleDialog.getByRole("button", { name: "Save" }).click();
  await expect(roleDialog).toBeHidden();
  await page.locator('[data-team-row="Welcome team"]').click();
  const teamSheet = page.locator("[data-team-sheet]");
  await teamSheet.locator("[data-team-add]").click();
  await page.getByRole("menuitem", { name: "Ana Pop" }).click();
  await toast(page, "Saved");
  await expect(teamSheet.getByText("Ana Pop")).toBeVisible();
  await scheme(page, "dark"); await page.screenshot({ path: `${dir}/vol-1280-team-dark.png` });
  await scheme(page, "light"); await page.screenshot({ path: `${dir}/vol-1280-team-light.png` });
  await page.keyboard.press("Escape");
  await audit(page, "vol-1280-teams", false);

  // Staff: a second team made with its first person, found by search, then that person stopped: the count follows at once.
  await page.locator("[data-volunteers-add]").click();
  await roleDialog.getByLabel("Name").fill("Parking team");
  await roleDialog.locator("[data-team-add]").click();
  await page.getByRole("menuitem", { name: "Cara Lind" }).click();
  await roleDialog.locator("[data-team-add]").click();
  await expect(page.getByRole("menuitem", { name: "Cara Lind" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(roleDialog.locator("[data-new-team-people]").getByText("Cara Lind")).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `audit-shots/volunteers-new-team-${width}-${mode}.png` }); }
  }
  await scheme(page, "light");
  expect(await smallTouchTargets(page, { scope: "[data-role-dialog]", heightOnly: true })).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await roleDialog.getByRole("button", { name: "Save" }).click();
  await expect(roleDialog).toBeHidden();
  const parking = page.locator('[data-team-row="Parking team"]'), welcome = page.locator('[data-team-row="Welcome team"]');
  await expect(parking.locator("[data-team-count]")).toHaveText("1 volunteer");
  const search = page.getByRole("searchbox", { name: "Search teams" });
  await search.fill("cara");
  await expect(parking).toBeVisible();
  await expect(welcome).toHaveCount(0);
  await search.fill("welc");
  await expect(welcome).toBeVisible();
  await expect(parking).toHaveCount(0);
  await search.fill("nobody at all");
  await expect(page.locator("main").getByText("No teams match")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await audit(page, "vol-1440-teams", false);
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `audit-shots/volunteers-teams-1440-${mode}.png` }); }
  await scheme(page, "light");
  await page.setViewportSize({ width: 1280, height: 900 });
  await parking.click();
  await teamSheet.getByRole("button", { name: "Stop serving: Cara Lind" }).click();
  await expect(teamSheet.getByText("No volunteers in this team yet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(parking.locator("[data-team-count]")).toHaveText("No volunteers");

  // Staff: an open shift for three people, then Cara assigned although she marked the day unavailable (saved with a warning), then an edit.
  await page.goto(`${base}?tab=rota&day=${day}`);
  await hydrated(page);
  await page.locator("[data-volunteers-add]").click();
  const shiftDialog = page.getByRole("dialog", { name: "New shift" });
  // Grey until what is required is filled.
  await expect(shiftDialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await shiftDialog.getByLabel("Title").fill("Sunday welcome");
  // The day is the shared date field (already the rota's day); only the times are typed.
  await shiftDialog.getByLabel("Start time").fill("09:00");
  await shiftDialog.getByLabel("End time").fill("11:00");
  await shiftDialog.getByLabel("People needed").fill("3");
  await expect(shiftDialog.getByLabel("Open sign-up")).toHaveCount(0);
  await scheme(page, "dark"); await page.screenshot({ path: `${dir}/vol-1280-shift-form-dark.png` });
  await scheme(page, "light"); await page.screenshot({ path: `${dir}/vol-1280-shift-form-light.png` });
  await shiftDialog.getByRole("button", { name: "Save" }).click();
  await expect(shiftDialog).toBeHidden();
  await expect(page.locator('[data-shift-row="Sunday welcome"]')).toBeVisible();
  await rowMenu(page, "Sunday welcome", "Assign people");
  const assign = page.getByRole("dialog", { name: "Assign people" });
  await assign.getByRole("button", { name: "Assign Cara Lind" }).click();
  await toast(page, "Saved with a warning: Marked unavailable that day");
  await expect(assign.getByText("Assigned")).toBeVisible();
  await assign.getByRole("button", { name: "Done" }).click();
  await rowMenu(page, "Sunday welcome", "Edit");
  const edit = page.getByRole("dialog", { name: "Edit shift" });
  await expect(edit.getByLabel("Title")).toHaveValue("Sunday welcome");
  await edit.getByLabel("People needed").fill("4");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  await expect(page.locator("main").getByText("1 of 4")).toBeVisible();

  // Only a leader assigns (founder, 22 Dec 2026): staff put Ana and Ben on the shift. Ana cannot open the roster or put herself on anything.
  await rowMenu(page, "Sunday welcome", "Assign people");
  for (const name of ["Ana Pop", "Ben Stone"]) { await assign.getByRole("button", { name: `Assign ${name}` }).click(); await expect(assign.getByRole("button", { name: `Assign ${name}` })).toHaveCount(0); }
  await assign.getByRole("button", { name: "Done" }).click();
  await ana.goto(`${base}?tab=rota&day=${day}`);
  await expect(ana.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  await expect(ana.getByRole("link", { name: "Volunteers" })).toHaveCount(0);
  const shifts = await (await page.request.get(`${api}?from=${day}&to=${day}`)).json() as { slots: { id: string }[] };
  expect((await ana.request.post(api, { headers: { origin }, data: { action: "signup", slotId: shifts.slots[0]!.id } })).ok()).toBe(false);
  // Ana says she can't serve; staff approve the request.
  expect((await ana.request.post(api, { headers: { origin }, data: { action: "decline", slotId: shifts.slots[0]!.id } })).ok()).toBe(true);
  await page.goto(`${base}?tab=requests`);
  await hydrated(page);
  await audit(page, "vol-1280-requests", false);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-requests] [data-slot=data-table-cards]")).toBeVisible();
  await expect(page.locator("[data-requests] nav")).toBeVisible();
  expect(await between(page, "[data-requests] > *:first-child", "[data-requests] [data-slot=data-table-results]"), "request chips above the cards").toBeGreaterThanOrEqual(15);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("main").getByRole("button", { name: "Approve" }).click();
  await expect(page.locator("main").getByText("No pending requests").first()).toBeVisible();

  // The rota with people on it: the list by day and the week grid, light and dark.
  await page.goto(`${base}?tab=rota&day=${day}`);
  await hydrated(page);
  await expect(page.locator('[data-shift-row="Sunday welcome"]')).toBeVisible();
  await audit(page, "vol-1280-rota", false);
  await page.getByRole("radio", { name: "Week" }).click();
  await expect(page.locator("[data-rota-week]")).toBeVisible();
  await audit(page, "vol-1280-week", false);
  await page.getByRole("radio", { name: "List" }).click();
  await page.locator('[data-shift-row="Sunday welcome"] button').click();
  const sheet = page.locator("[data-shift-sheet]");
  await expect(sheet.getByText("Ben Stone")).toBeVisible();
  await expect(sheet.getByText("Cara Lind")).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/vol-1280-shift-${mode}.png` }); }
  await scheme(page, "light");
  await page.keyboard.press("Escape");

  // Availability: staff mark a day of their own and take it back, and see who else is away.
  expect((await ana.request.post(api, { headers: { origin }, data: { action: "availability", date: day, unavailable: true } })).ok()).toBe(true);
  await page.goto(`${base}?tab=availability&day=${day}`);
  await hydrated(page);
  await page.locator(`[data-day="${day}"] button`).click();
  await expect(page.locator("[data-availability-day]").getByText("Ana Pop")).toBeVisible();
  await page.locator("[data-availability-toggle]").click();
  await toast(page, "Saved");
  await expect(page.locator("[data-availability-toggle]")).toHaveText("Mark available");
  await audit(page, "vol-1280-availability", false);
  await page.locator("[data-availability-toggle]").click();
  await expect(page.locator("[data-availability-toggle]")).toHaveText("Mark unavailable");

  // Phone (390 and 360): no visible title, nothing in the top bar, the four pills in full, search then pills then count; 44px targets.
  const phone = await (await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" })).newPage();
  phone.on("pageerror", (error) => errors.push(`phone ${phone.url()} ${error.message.slice(0, 60)}`));
  for (const width of [390, 360]) {
    await phone.setViewportSize({ width, height: 844 });
    await phone.goto(`${base}?tab=rota&day=${day}`);
    await hydrated(phone);
    expect((await phone.getByRole("heading", { name: "Volunteers", level: 1 }).boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
    await expect(phone.locator("[data-shell-header-page] button")).toHaveCount(0);
    if (unifiedNavOn) {
      // The unified phone has no second tab row: the four views are pages of the Volunteers dropdown.
      await expect(phone.locator("[data-volunteers-tabs]")).toBeHidden();
      expect((await tabNames(phone)).filter((name) => ["Rota", "Teams", "Requests", "Availability"].includes(name))).toEqual(["Rota", "Teams", "Requests", "Availability"]);
    } else {
      await expect(phone.locator("[data-volunteers-tabs] a")).toHaveCount(4);
      expect(await phone.locator("[data-volunteers-tabs] a").evaluateAll((pills) => pills.filter((pill) => { const r = pill.getBoundingClientRect(), list = pill.closest("ul")!.getBoundingClientRect(); return r.left < list.left - 0.5 || r.right > list.right + 0.5 || pill.scrollWidth > pill.clientWidth + 1; }).map((pill) => pill.textContent)), `${width} truncated pills`).toEqual([]);
      expect(await phoneListOrderProblems(phone), `${width} list order`).toEqual([]);
    }
    if (unifiedNavOn) expect(await belowSearch(phone, "[data-volunteers-period]"), `${width} week row below the search band`).toBeGreaterThanOrEqual(27);
    await audit(phone, `vol-${width}-rota`, true, width === 360 ? ["light"] : ["light", "dark"]);
  }
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(`${base}?tab=rota&day=${day}`);
  await hydrated(phone);
  if (unifiedNavOn) expect(await between(phone, "[data-volunteers-period]", "[data-rota-list]"), "week row above the shifts").toBeGreaterThanOrEqual(15);
  await phone.locator('[data-shift-row="Sunday welcome"] button').click();
  const phoneSheet = phone.locator("[data-shift-sheet]");
  await expect(phoneSheet).toBeVisible();
  expect((await phoneSheet.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  // Nothing in the sheet shows a focus ring when it opens (focus goes to the sheet itself), so the shots are taken before the menu is used.
  await expect(phoneSheet).toBeFocused();
  for (const mode of ["light", "dark"] as const) { await scheme(phone, mode); await phone.screenshot({ path: `${dir}/vol-390-shift-${mode}.png` }); }
  await scheme(phone, "light");
  await phoneSheet.getByRole("button", { name: "More actions" }).click();
  await expect(phone.locator("[data-shift-actions]").getByRole("button", { name: "Assign people" })).toBeVisible();
  await phone.keyboard.press("Escape");
  for (const tab of ["teams", "requests", "availability"]) {
    await phone.goto(`${base}?tab=${tab}&day=${day}`);
    await hydrated(phone);
    await audit(phone, `vol-390-${tab}`, true);
    if (unifiedNavOn && tab === "availability") expect(await between(phone, "[data-volunteers-period]", "[data-availability]"), "month row above the calendar").toBeGreaterThanOrEqual(15);
    if (unifiedNavOn && tab === "teams") expect(await belowSearch(phone, "[data-teams]"), "teams list below the search band").toBeGreaterThanOrEqual(27);
    if (tab === "teams") for (const mode of ["light", "dark"] as const) { await scheme(phone, mode); await phone.screenshot({ path: `audit-shots/volunteers-teams-390-${mode}.png` }); }
  }
  await phone.context().close();

  // A member on a phone has no roster at all.
  const anaPhone = await (await browser.newContext({ storageState: await ana.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" })).newPage();
  await anaPhone.goto(`${base}?tab=teams`);
  await expect(anaPhone.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  await anaPhone.context().close();

  // A coming shift of the Welcome team, to offer with the invitation.
  const teams = await (await page.request.get(`${api}?from=${day}&to=${day}`)).json() as { roles: { id: string; name: string }[] };
  expect((await page.request.post(api, { headers: { origin }, data: { action: "slot", roleId: teams.roles.find((role) => role.name === "Welcome team")!.id, title: "Welcome doors", needed: 2, startsAt: `${day}T14:00:00Z`, endsAt: `${day}T15:00:00Z` } })).ok()).toBe(true);
  // Invite to serve: from the team page, by address. It waits as "Invited", and a withdrawn one reads "Not accepted".
  await page.goto(`${base}?tab=teams`);
  await hydrated(page);
  await page.locator('[data-team-row="Welcome team"]').click();
  // The phone names the button as the desktop does, and the three add buttons stay inside the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(teamSheet.locator("[data-team-add]")).toHaveText("Add person");
  expect(await teamSheet.locator("[data-team-add], [data-team-contact], [data-team-invite]").evaluateAll((buttons) => buttons.filter((button) => button.scrollWidth > button.clientWidth + 1 || button.getBoundingClientRect().right > window.innerWidth).length)).toBe(0);
  await page.screenshot({ path: "audit-shots/serving-team-buttons-390.png" });
  await scheme(page, "dark"); await page.screenshot({ path: "audit-shots/serving-team-buttons-390-dark.png" }); await scheme(page, "light");
  await page.setViewportSize({ width: 1280, height: 900 });
  await teamSheet.locator("[data-team-invite]").click();
  const invite = page.getByRole("dialog", { name: "Invite" });
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(invite.getByText("Enter an email address")).toBeVisible();
  // A member and a coming shift picked (the shift is next week, not the week the page shows).
  await invite.getByLabel("Or choose a member").selectOption({ label: "Ben Stone" });
  await invite.getByRole("checkbox").first().check();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `audit-shots/serving-invite-member-390-${mode}.png` }); }
  await scheme(page, "light");
  await page.setViewportSize({ width: 1280, height: 900 });
  await invite.getByRole("checkbox").first().uncheck();
  await invite.getByLabel("Member", { exact: true }).selectOption("");
  await invite.getByLabel("Email").fill("new.helper@example.invalid");
  const views = async (name: string) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `audit-shots/serving-${name}-${width}-${mode}.png` }); }
    }
    await scheme(page, "light");
  };
  await views("invite-dialog");
  expect(await smallTouchTargets(page, { scope: "[data-invite-dialog]", heightOnly: true })).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  // No mail leaves while delivery is off, so nothing says "sent" and the leader passes the link on.
  await expect(invite.getByText("No email is sent. You share the link yourself.")).toBeVisible();
  await expect(invite.getByLabel("Invitation link")).toHaveValue(`${origin}/account/serving`);
  await expect(page.getByText(/invitation sent/i)).toHaveCount(0);
  await views("invite-shared");
  await page.setViewportSize({ width: 1280, height: 900 });
  await invite.getByRole("button", { name: "Done" }).click();
  await expect(invite).toBeHidden();
  const invitations = teamSheet.locator("[data-team-invitations]");
  await expect(invitations.getByText("new.helper@example.invalid")).toBeVisible();
  await expect(invitations.getByText("Invited")).toBeVisible();
  await views("team-invited");
  await page.setViewportSize({ width: 1280, height: 900 });
  await invitations.getByRole("button", { name: "Actions for new.helper@example.invalid" }).click();
  await page.getByRole("menuitem", { name: "Withdraw" }).click();
  await expect(invitations.getByText("Not accepted")).toBeVisible();
  await expect(invitations.getByText("new.helper@example.invalid")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A project's team shows here read only, with the way to its project.
  const drafts = `/api/workspaces/${tenant}/campaigns/drafts`;
  const draft = await (await page.request.post(drafts, { headers: { origin, "Idempotency-Key": "volunteers-project-team" }, data: { type: "local_outreach" } })).json();
  let version = draft.version as number;
  for (const [step, data] of [["basics", { name: "Synthetic Spring Outreach", description: null, mission: null }], ["place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" }], ["leaders", { departments: ["prayer_intercession"] }]] as const)
    version = (await (await page.request.patch(`${drafts}/${draft.id}`, { headers: { origin }, data: { version, step, data } })).json()).version;
  const campaignId = (await (await page.request.post(`${drafts}/${draft.id}/finish`, { headers: { origin }, data: { version } })).json()).campaignId as string;
  await page.goto(`${base}?tab=teams`);
  await hydrated(page);
  await page.locator("[data-team-row]").filter({ hasText: "Prayer" }).click();
  await expect(teamSheet.locator("[data-team-project]")).toHaveAttribute("href", `/workspaces/${tenant}/campaigns/${campaignId}?tab=team`);
  await expect(teamSheet.locator("[data-team-add]")).toHaveCount(0);
  await expect(teamSheet.getByRole("button", { name: /^Actions for/ })).toHaveCount(0);
  await expect(teamSheet.getByRole("link", { name: "Open project" })).toBeVisible();
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `audit-shots/volunteers-project-team-1280-${mode}.png` }); }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `audit-shots/volunteers-project-team-390-${mode}.png` }); }
  await page.keyboard.press("Escape");

  // A viewer: no menu entry, the neutral access state and a refused change.
  const viewer = await person(browser, page, tenant, "Vic Viewer", "viewer");
  await viewer.goto(base);
  await expect(viewer.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  await expect(viewer.getByRole("link", { name: "Volunteers" })).toHaveCount(0);
  expect((await viewer.request.post(api, { headers: { origin }, data: { action: "availability", date: day, unavailable: true } })).status()).toBe(404);
  await viewer.screenshot({ path: `${dir}/vol-1280-viewer-light.png` });
  for (const other of [viewer, ana, ben, cara]) await other.context().close();
  expect(errors).toEqual([]);
});
