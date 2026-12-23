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

test("Services: plan an order, move parts, keep it as a saved order and start the next from it", async ({ page }) => {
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
  await expect(drawer.getByLabel("Starts")).toHaveValue(/T10:00$/);
  await drawer.getByLabel("Name").fill("");
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(drawer.getByRole("alert")).toHaveText("Give it a name and a start time.");
  await drawer.getByLabel("Name").fill("Sunday service");
  await drawer.getByLabel("Starts").fill("2027-01-10T09:00");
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
  // The switch is whole on a phone without scrolling, above the docked button, in the fullest drawer (a song, with a team to choose).
  expect((await page.request.post(`/api/workspaces/${tenant}/volunteers`, { headers: { origin }, data: { action: "role", name: "Worship" } })).ok()).toBe(true);
  await page.reload();
  await page.locator("[data-service-part]").first().getByRole("button").first().click();
  const visibility = part.getByRole("switch", { name: "Team can see this" });
  await expect(visibility).toBeInViewport({ ratio: 1 });
  const switchBox = (await visibility.boundingBox())!, done = (await part.getByRole("button", { name: "Done", exact: true }).boundingBox())!;
  expect(switchBox.y + switchBox.height).toBeLessThanOrEqual(done.y);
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

  // A team: add it, ask someone, and the service can't go while they are on it.
  const me = ((await (await page.request.get(`/api/workspaces/${tenant}/volunteers?from=2027-01-01&to=2027-01-31`)).json()) as { roles: { id: string; name: string }[] }).roles.find((role) => role.name === "Worship")!;
  const userId = ((await (await page.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id;
  expect((await page.request.post(`/api/workspaces/${tenant}/volunteers`, { headers: { origin }, data: { action: "volunteer", roleId: me.id, userId, startDate: "2026-12-01" } })).ok()).toBe(true);
  // The order again, so the team and the volunteer see a full service.
  const full = parts.map(([kind, title, minutes]) => ({ kind: kind.toLowerCase(), title, minutes: Number(minutes), who: kind === "Song" ? "Worship team" : "", roleId: kind === "Song" ? me.id : null, songKey: kind === "Song" ? "G" : null, note: "", noteShared: false }));
  expect((await page.request.put(`/api/workspaces/${tenant}/services/${id}`, { headers: { origin }, data: { version: (await stored()).service.version, title: "Sunday service", startsAt: "2027-01-10T09:00:00.000Z", arriveMinutes: 45, parts: full } })).ok()).toBe(true);
  await page.goto(url);
  await page.locator("[data-service-add-team]").click();
  await page.getByRole("button", { name: "Worship", exact: true }).click();
  const slot = page.locator('[data-service-slot="Worship"]');
  await slot.locator("[data-service-ask]").click();
  await page.locator("[data-service-ask-drawer]").getByRole("button", { name: "Pastor Grace" }).click();
  await expect(slot.locator("[data-service-person]")).toContainText("Pastor Grace");
  await expect(slot.locator("[data-service-person]")).toContainText("Asked");
  await shoot(page, "team");
  // Share: what the team sees is what was shared; the pastor, who is also on the team, hears nothing about their own share.
  await page.locator("[data-service-share]").locator("visible=true").click();
  await expect(page.locator("[data-service-told]")).toHaveText("Shared.");
  await expect(page.locator("[data-service-share]").locator("visible=true")).toBeDisabled();
  await page.goto("/account/serving");
  await page.getByTestId("serving-row").first().click();
  await page.getByRole("button", { name: "I'll be there" }).click();
  await expect(page.getByText("You're coming")).toBeVisible();
  await page.locator("[data-serving-order]").click();
  const order = page.locator("[data-serving-service]");
  await expect(order.locator("[data-serving-service-team=\"Worship\"]")).toContainText("Pastor Grace");
  await shoot(page, "volunteer", async () => { await page.getByTestId("serving-row").first().click(); await page.locator("[data-serving-order]").click(); await expect(order).toBeVisible(); }, "[data-serving-service]");
  await page.goto(url);
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Delete service" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete service" }).click();
  await expect(page.getByText("Take the team off this service first.")).toBeVisible();
  await page.keyboard.press("Escape");
  await slot.getByRole("button", { name: "Actions for Pastor Grace" }).click();
  await page.getByRole("button", { name: "Take off" }).click();
  await expect(slot.locator("[data-service-person]")).toHaveCount(0);

  // The list, and a new service from the saved order.
  await page.goto(`/workspaces/${tenant}/services`);
  await expect(page.locator("[data-service-next]")).toContainText("Sunday service");
  await page.locator("[data-service-order]").click();
  await drawer.getByLabel("Starts").fill("2027-01-17T09:00");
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
