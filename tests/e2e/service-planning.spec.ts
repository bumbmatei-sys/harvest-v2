import { pickDay } from "./helpers/date-field";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Service planning (U03-15): the services list, a new service, its order with times worked out from the start, moving and removing parts, saved orders
// and a change made somewhere else. Synthetic @example.invalid people only.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const expect = baseExpect.configure({ timeout: 30000 });
const shots = process.env.SERVICE_SHOTS ?? "audit-shots/services";
const sizes = [["phone", 390, 844], ["desktop", 1440, 900]] as const;

/** Phone and desktop, light and dark: axe, no sideways scroll, 44px targets on the phone, and a picture. Leaves the phone size. */
async function shoot(page: Page, name: string, prepare?: () => Promise<void>, touch = "body") {
  for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await page.waitForTimeout(500);
    await prepare?.();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${label} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label} sideways scroll`).toBe(true);
    if (label === "phone") expect(await smallTouchTargets(page, { scope: touch }), `${name} 44px`).toEqual([]);
    await page.screenshot({ path: `${shots}/${name}-${label}-${scheme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
const parts = [["Song", "Great is the light", "5"], ["Other", "Welcome", "5"], ["Reading", "Isaiah 9", "5"], ["Message", "The light has come", "25"], ["Prayer", "For our town", "5"]] as const;

test("Services: plan an order, move parts, keep it as a saved order and start the next from it", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `services-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Pastor Grace", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;

  await page.goto(`/workspaces/${tenant}/services`);
  await expect(page.getByText("No services yet")).toBeVisible();
  await page.locator("[data-service-new]").locator("visible=true").click();
  const drawer = page.locator("[data-service-new-drawer]");
  // The start is already a Sunday at ten; only a missing name or time stops Create.
  await expect(drawer.getByLabel("Starts, time")).toHaveValue("10:00");
  await drawer.getByLabel("Name").fill("");
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(drawer.getByRole("alert")).toHaveText("Give it a name and a start time.");
  await drawer.getByLabel("Name").fill("Sunday service");
  await pickDay(drawer.getByLabel("Starts", { exact: true }), "2027-01-10");
  await drawer.getByLabel("Starts, time").fill("09:00");
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/services/[0-9a-f-]+$`));
  const url = page.url(), id = url.split("/").at(-1)!;
  const stored = async () => (await (await page.request.get(`/api/workspaces/${tenant}/services/${id}`)).json()) as { service: { version: number; parts: { title: string }[] } };
  const titles = async () => (await stored()).service.parts.map((part) => part.title);

  const part = page.locator("[data-service-part-drawer]");
  for (const [kind, title, minutes] of parts) {
    await page.locator("[data-service-add]").click();
    await part.getByRole("radio", { name: kind, exact: true }).click();
    await part.getByRole("textbox", { name: "Title" }).fill(title);
    await part.getByRole("spinbutton", { name: "Minutes" }).fill(minutes);
    if (kind === "Song") { await part.getByLabel("Who").fill("Worship team"); await part.getByLabel("Key").fill("G"); }
    await part.getByRole("button", { name: "Add to the service" }).click();
    await expect(part).toHaveCount(0);
  }
  const times = page.locator("[data-service-part-time]"), natural = parts.map(([, title]) => title);
  await expect(times).toHaveText([/9:00/, /9:05/, /9:10/, /9:15/, /9:40/]);
  await expect(page.locator("[data-service-span]")).toContainText(/Ends 9:45/);
  await expect.poll(titles).toEqual(natural);

  // Move up from the part's drawer: every time after it follows. Down again, then remove, and undo.
  const openRow = (index: number) => page.locator("[data-service-part]").nth(index).getByRole("button").first().click();
  await openRow(3);
  await part.getByRole("button", { name: "Move up" }).click();
  await expect(times).toHaveText([/9:00/, /9:05/, /9:10/, /9:35/, /9:40/]);
  await openRow(2);
  await part.getByRole("button", { name: "Move down" }).click();
  await expect.poll(titles).toEqual(natural);
  await openRow(4);
  await part.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.locator("[data-service-part]")).toHaveCount(4);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-service-part]")).toHaveCount(5);
  await expect.poll(titles).toEqual(natural);
  // The handle moves it too, from the keyboard.
  const handle = page.getByRole("button", { name: "Drag Great is the light to reorder" });
  for (const [arrow, first] of [["ArrowDown", "Welcome"], ["ArrowUp", "Great is the light"]] as const) {
    await handle.focus();
    await page.keyboard.press("Space"); await page.waitForTimeout(200);
    await page.keyboard.press(arrow); await page.waitForTimeout(200);
    await page.keyboard.press("Space");
    await expect.poll(async () => (await titles())[0]).toBe(first);
  }
  await shoot(page, "order");
  // No team yet: sharing says so and offers to make one, and the new team is on the service at once.
  const share = () => page.locator("[data-service-share]").locator("visible=true").click();
  const sharing = page.locator("[data-service-share-drawer]"), form = page.locator("[data-role-dialog]");
  const openSharing = async () => { await share(); await expect(sharing).toBeVisible(); };
  await openSharing();
  await expect(sharing).toContainText("No teams yet.");
  await shoot(page, "share-no-team", openSharing, "[data-service-share-drawer]");
  await page.reload();
  await openSharing();
  await sharing.locator("[data-service-new-team]").click();
  await form.getByLabel("Name").fill("Worship");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-service-slot="Worship"]')).toBeVisible();
  // The switch is whole on a phone without scrolling, above the docked button, in the fullest drawer (a song, with a team to choose).
  await page.reload();
  await page.locator("[data-service-part]").first().getByRole("button").first().click();
  const visibility = part.getByRole("switch", { name: "Team can see the note" });
  await expect(visibility).toBeInViewport({ ratio: 1 });
  // The drawer draws its fields once more right as it opens, so a field measured in that instant has no box: measure until all three answer.
  await expect(async () => {
    const switchBox = (await visibility.boundingBox())!, done = (await part.getByRole("button", { name: "Done", exact: true }).boundingBox())!;
    expect(switchBox.y + switchBox.height).toBeLessThanOrEqual(done.y);
    // So is the row that moves or removes the part, clear of the fade over the docked button.
    const actions = (await part.locator("[data-service-part-actions]").boundingBox())!;
    expect(actions.y + actions.height).toBeLessThanOrEqual(done.y - 20);
  }).toPass();
  await page.reload();
  const openPart = async () => { await page.locator("[data-service-part]").first().getByRole("button").first().click(); await expect(part).toBeVisible(); };
  await shoot(page, "part-drawer", openPart, "[data-service-part-drawer]");
  await page.reload();

  // Saved as an order to start from again.
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  await page.getByLabel("Name of the order").fill("Usual Sunday");
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();

  // A change made somewhere else is never written over.
  const before = (await stored()).service.version;
  expect((await page.request.put(`/api/workspaces/${tenant}/services/${id}`, { headers: { origin }, data: { version: before, title: "Sunday service", startsAt: "2027-01-10T09:00:00.000Z", arriveMinutes: 45, parts: [] } })).ok()).toBe(true);
  await page.locator("[data-service-add]").click();
  await part.getByRole("textbox", { name: "Title" }).fill("Late notice");
  await part.getByRole("button", { name: "Add to the service" }).click();
  await expect(page.getByText("Someone else changed this service.")).toBeVisible();
  expect(await titles()).toEqual([]);
  await page.getByRole("button", { name: "Load their version" }).click();
  await expect(page.locator("[data-service-part]")).toHaveCount(0);

  // Three people in two teams: the pastor and Ruth sing, Daniel welcomes (a second team, made from the service).
  const volunteers = async (data: object) => expect((await page.request.post(`/api/workspaces/${tenant}/volunteers`, { headers: { origin }, data })).ok()).toBe(true);
  const roles = async () => ((await (await page.request.get(`/api/workspaces/${tenant}/volunteers?from=2027-01-01&to=2027-01-31`)).json()) as { roles: { id: string; name: string }[] }).roles;
  const member = async (name: string) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), own = await context.newPage();
    const email = await signIn(own);
    expect((await own.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
    return { page: own, id: ((await (await own.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id };
  };
  const ruth = await member("Ruth Cole"), daniel = await member("Daniel Park");
  const userId = ((await (await page.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id;
  const worship = (await roles()).find((role) => role.name === "Worship")!;
  for (const id of [userId, ruth.id]) await volunteers({ action: "volunteer", roleId: worship.id, userId: id, startDate: "2026-12-01" });
  // The order again, so the team and the volunteer see a full service.
  const full = parts.map(([kind, title, minutes]) => ({ kind: kind.toLowerCase(), title, minutes: Number(minutes), who: kind === "Song" ? "Worship team" : "", roleId: kind === "Song" ? worship.id : null, songKey: kind === "Song" ? "G" : null, note: "", noteShared: false }));
  const save = async (startsAt: string) => expect((await page.request.put(`/api/workspaces/${tenant}/services/${id}`, { headers: { origin }, data: { version: (await stored()).service.version, title: "Sunday service", startsAt, arriveMinutes: 45, parts: full } })).ok()).toBe(true);
  await save("2027-01-10T09:00:00.000Z");
  await page.goto(url);
  await page.locator("[data-service-add-team]").click();
  await page.getByRole("button", { name: "New team" }).click();
  await form.getByLabel("Name").fill("Welcome");
  await form.getByRole("button", { name: "Save" }).click();
  const welcomeSlot = page.locator('[data-service-slot="Welcome"]');
  await expect(welcomeSlot).toBeVisible();
  await volunteers({ action: "volunteer", roleId: (await roles()).find((role) => role.name === "Welcome")!.id, userId: daniel.id, startDate: "2026-12-01" });
  await page.reload();
  const slot = page.locator('[data-service-slot="Worship"]'), asking = page.locator("[data-service-ask-drawer]");
  const ask = async (where: typeof slot, name: string) => {
    await where.locator("[data-service-ask]").click();
    await asking.getByRole("button", { name }).click();
    await expect(asking).toHaveCount(0);
  };
  await ask(slot, "Pastor Grace");
  await slot.locator("[data-service-ask]").click();
  await asking.getByRole("button", { name: "One more place" }).click();
  await expect(slot).toContainText("1 of 2");
  await asking.getByRole("button", { name: "Ruth Cole" }).click();
  await ask(welcomeSlot, "Daniel Park");
  await expect(slot.locator("[data-service-person]")).toHaveCount(2);
  await expect(welcomeSlot.locator("[data-service-person]")).toContainText("Asked");
  await shoot(page, "team");
  // Share: the drawer says who hears of it, never the planner, and what the team sees is what was shared.
  await openSharing();
  await expect(sharing.locator('[data-service-reach="reachNotice"] li')).toHaveText([/Daniel Park/, /Ruth Cole/]);
  await expect(sharing).not.toContainText("Pastor Grace");
  await shoot(page, "share-drawer", openSharing, "[data-service-share-drawer]");
  await page.reload();
  await openSharing();
  await sharing.locator("[data-service-share-confirm]").click();
  await expect(page.locator("[data-service-told]")).toHaveText("Notified 2.");
  await expect(page.locator("[data-service-share]").locator("visible=true")).toBeDisabled();
  // Ruth, still asked: both answers wait at the bottom of the order.
  const order = ruth.page.locator("[data-serving-service]"), answer = order.locator("[data-serving-answer]");
  const openOrder = async () => { await ruth.page.getByTestId("serving-row").first().click(); await ruth.page.locator("[data-serving-order]").click(); await expect(order).toBeVisible(); };
  await ruth.page.goto("/account/serving");
  await openOrder();
  await expect(answer.getByRole("button", { name: "I can't" })).toBeVisible();
  await expect(order.locator("[data-serving-service-team=\"Worship\"]")).toContainText("Pastor Grace");
  await expect(order.locator("[data-serving-service-team=\"Welcome\"]")).toContainText("Daniel Park");
  await expect(order).not.toContainText("Ruth Cole");
  await shoot(ruth.page, "volunteer-asked", openOrder, "[data-serving-service]");
  await ruth.page.reload();
  await openOrder();
  await answer.getByRole("button", { name: "I'll be there" }).click();
  await expect(answer).toContainText("You're coming");
  await shoot(ruth.page, "volunteer", openOrder, "[data-serving-service]");
  // "Change" offers both again.
  await ruth.page.reload();
  await openOrder();
  await answer.getByRole("button", { name: "Change" }).click();
  await expect(answer.getByRole("button", { name: "I can't" })).toBeVisible();
  // The service moves to another day. It was shared, so nobody hears until it is shared again; then Ruth is asked again.
  await save("2027-01-09T11:00:00.000Z");
  await page.reload();
  await openSharing();
  await sharing.locator("[data-service-share-confirm]").click();
  await expect(page.locator("[data-service-told]")).toHaveText("Notified 2.");
  await ruth.page.goto("/account/serving");
  await ruth.page.getByTestId("serving-row").first().click();
  const moved = async () => expect(ruth.page.getByRole("status").filter({ hasText: "New date" })).toBeVisible();
  await moved();
  await shoot(ruth.page, "new-date", async () => { await ruth.page.getByTestId("serving-row").first().click(); await moved(); });
  // A new time on the same day keeps her answer.
  await ruth.page.getByRole("button", { name: "I'll be there" }).first().click();
  await expect(ruth.page.getByText("You're coming").first()).toBeVisible();
  await save("2027-01-09T12:00:00.000Z");
  await page.reload();
  await openSharing();
  await sharing.locator("[data-service-share-confirm]").click();
  await expect(page.locator("[data-service-told]")).toHaveText("Notified 2.");
  await ruth.page.goto("/account/serving");
  await ruth.page.getByTestId("serving-row").first().click();
  const later = async () => { await expect(ruth.page.getByRole("status").filter({ hasText: "Time changed" })).toBeVisible(); await expect(ruth.page.getByRole("status").filter({ hasText: "You're coming" })).toBeVisible(); };
  await later();
  await shoot(ruth.page, "time-changed", async () => { await ruth.page.getByTestId("serving-row").first().click(); await later(); });
  await page.goto(url);
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Delete service" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete service" }).click();
  await expect(page.getByText("Take the team off this service first.")).toBeVisible();
  await page.keyboard.press("Escape");
  for (const [where, name] of [[slot, "Pastor Grace"], [slot, "Ruth Cole"], [welcomeSlot, "Daniel Park"]] as const) {
    await where.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("button", { name: "Take off" }).click();
    await expect(where.locator("[data-service-person]").filter({ hasText: name })).toHaveCount(0);
  }

  // The list, and a new service from the saved order.
  await page.goto(`/workspaces/${tenant}/services`);
  await expect(page.locator("[data-service-next]")).toContainText("Sunday service");
  await page.locator("[data-service-order]").click();
  await pickDay(drawer.getByLabel("Starts", { exact: true }), "2027-01-17");
  await drawer.getByLabel("Starts, time").fill("09:00");
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.locator("[data-service-part]")).toHaveCount(5);
  await page.goto(`/workspaces/${tenant}/services`);
  await expect(page.locator("[data-service-row]")).toHaveCount(1);
  await shoot(page, "services");
  await page.locator("[data-service-new]").locator("visible=true").click();
  await shoot(page, "new-service", async () => { await page.locator("[data-service-new]").locator("visible=true").click(); }, "[data-service-new-drawer]");

  // Delete asks first.
  await page.goto(url);
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Delete service" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete service" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/services$`));
  expect((await page.request.get(`/api/workspaces/${tenant}/services/${id}`)).status()).toBe(404);
  expect(errors).toEqual([]);
});
