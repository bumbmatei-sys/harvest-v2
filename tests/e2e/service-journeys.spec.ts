import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Journeys of points 48 to 50 (docs/plans/test-site-feedback.md) that no other test walks, with two synthetic accounts and the real routes.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const day = (inDays: number) => new Date(Date.now() + inDays * 86_400_000).toISOString().slice(0, 10);
/** The clock in the ministry's city on that day, which differs between summer and winter. */
const chicago = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }).format(new Date(iso)).split(/\s/)[0]!;
const hydrated = (page: Page) => expect(page.locator("[data-hydrated=true]")).toBeAttached();

async function send(page: Page, method: "post" | "put" | "patch", url: string, data: unknown) {
  const response = await page.request[method](url, { headers: { origin }, data });
  expect(response.ok(), `${url} ${await response.text()}`).toBe(true);
  return response.json();
}
async function account(page: Page, name: string) {
  const email = await signIn(page, `journey-${randomUUID()}@example.invalid`);
  await send(page, "put", "/api/account/profile", { name, locale: null, cityRegion: null });
  return { email, id: ((await (await page.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id };
}
/** A leader, their church in Chicago, and a member who reads the site from Auckland. */
async function pair(leader: Page, browser: Browser) {
  await account(leader, "Grace Owner");
  const tenant = (await send(leader, "post", "/api/workspaces", { name: "Hope Church", audience: "church", timeZone: "America/Chicago" })).tenantId as string;
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", timezoneId: "Pacific/Auckland" });
  const member = await context.newPage(), who = await account(member, "Ruth Cole");
  await send(leader, "put", `/api/workspaces/${tenant}/members`, { email: who.email, role: "member" });
  return { tenant, context, member, userId: who.id };
}

test("a volunteer reads the ministry's time, and an answer from a screen left open never confirms the old time", async ({ page: leader, browser }) => {
  test.setTimeout(600_000);
  const { tenant, context, member, userId } = await pair(leader, browser);
  try {
    const api = `/api/workspaces/${tenant}/volunteers`, services = `/api/workspaces/${tenant}/services`;
    const role = (await send(leader, "post", api, { action: "role", name: "Welcome team" })).id as string;
    const date = day(5), startsAt = `${date}T15:00:00.000Z`;
    const id = (await send(leader, "post", services, { title: "Sunday service", startsAt, from: null })).id as string;
    const slot = (await send(leader, "post", api, { action: "slot", roleId: role, serviceId: id, title: "Sunday service", startsAt, endsAt: `${date}T16:00:00.000Z`, needed: 1 })).id as string;
    await send(leader, "post", api, { action: "assign", slotId: slot, userId });
    await send(leader, "post", `${services}/${id}/share`, { version: 1 });

    await member.goto("/account/serving");
    const row = member.getByTestId("serving-row");
    // The team arrives 45 minutes before 15:00 UTC, read on Chicago's clock; Auckland's own clock would say the next day.
    await expect(row).toContainText(chicago(`${date}T14:15:00.000Z`));
    await row.click();
    const confirm = member.getByRole("button", { name: "I'll be there" });
    await expect(confirm).toBeVisible();

    // The leader moves the service and shares it while that screen is open.
    const moved = await send(leader, "put", `${services}/${id}`, { version: 1, title: "Sunday service", startsAt: `${date}T18:00:00.000Z`, arriveMinutes: 0, parts: [] });
    await send(leader, "post", `${services}/${id}/share`, { version: moved.version });
    await confirm.click();
    await expect(member.getByRole("alert")).toBeVisible();
    await expect(member.getByTestId("serving-row")).toContainText(chicago(`${date}T18:00:00.000Z`));
    await expect(member.getByRole("status").filter({ hasText: "You're coming" })).toHaveCount(0);
  } finally { await context.close(); }
});

test("a reload asks before dropping an open part, and a reordered service shared again is what the volunteer sees", async ({ page: leader, browser }) => {
  test.setTimeout(600_000);
  const { tenant, context, member, userId } = await pair(leader, browser);
  try {
    const volunteers = `/api/workspaces/${tenant}/volunteers`, services = `/api/workspaces/${tenant}/services`;
    const role = (await send(leader, "post", volunteers, { action: "role", name: "Worship" })).id as string;
    await send(leader, "post", volunteers, { action: "volunteer", roleId: role, userId, startDate: day(-1) });
    const startsAt = `${day(5)}T15:00:00.000Z`, id = (await send(leader, "post", services, { title: "Sunday service", startsAt, from: null })).id as string;
    const part = (title: string) => ({ kind: "song", title, minutes: 5, who: "", roleId: role, songKey: null, note: "", noteShared: false, fileId: null });
    const save = async (version: number, titles: string[]) => (await send(leader, "put", `${services}/${id}`, { version, title: "Sunday service", startsAt, arriveMinutes: 45, parts: titles.map(part) })).version as number;
    let version = await save(1, ["First song", "Second song"]);
    const slot = (await send(leader, "post", volunteers, { action: "slot", roleId: role, serviceId: id, title: "Sunday service", startsAt, endsAt: `${day(5)}T16:00:00.000Z`, needed: 1 })).id as string;
    await send(leader, "post", volunteers, { action: "assign", slotId: slot, userId });
    await send(leader, "post", `${services}/${id}/share`, { version });

    await member.goto("/account/serving");
    const order = member.locator("[data-serving-service]");
    const open = async () => { await member.getByTestId("serving-row").first().click(); await member.locator("[data-serving-order]").click(); await expect(order).toBeVisible(); };
    await open();
    await expect(order).toContainText(/First song[\s\S]*Second song/);

    // A part is open with words not yet put on the order: the reload asks, and staying keeps them.
    await leader.goto(`/workspaces/${tenant}/services/${id}`);
    await hydrated(leader);
    await leader.locator("[data-service-part]").first().getByRole("button").first().click();
    const drawer = leader.locator("[data-service-part-drawer]"), title = drawer.getByRole("textbox", { name: "Title" });
    await title.fill("Half written");
    const asked = leader.waitForEvent("dialog");
    void leader.evaluate(() => location.reload());
    const dialog = await asked;
    expect(dialog.type()).toBe("beforeunload");
    await dialog.dismiss();
    await expect(title).toHaveValue("Half written");

    // The same for the name and time, in their own drawer.
    // The part drawer is left unsaved by this: its words are dropped with the page.
    leader.once("dialog", (left) => void left.accept());
    await leader.goto(`/workspaces/${tenant}/services/${id}`);
    await hydrated(leader);
    await leader.locator("[data-service-menu]:visible").first().click();
    await leader.getByRole("button", { name: "Name and time" }).click();
    const name = leader.getByRole("dialog", { name: "Name and time" }).getByRole("textbox", { name: "Name" });
    await name.fill("Evening service");
    const again = leader.waitForEvent("dialog");
    void leader.evaluate(() => location.reload());
    const second = await again;
    expect(second.type()).toBe("beforeunload");
    await second.dismiss();
    await expect(name).toHaveValue("Evening service");

    version = await save(version, ["Second song", "First song"]);
    // Not shared yet: the team still reads the old order.
    await member.reload();
    await open();
    await expect(order).toContainText(/First song[\s\S]*Second song/);
    await send(leader, "post", `${services}/${id}/share`, { version });
    await member.reload();
    await open();
    await expect(order).toContainText(/Second song[\s\S]*First song/);
  } finally { await context.close(); }
});

test("a leader assigns, shares, reorders and shares again on the screen, and the volunteer sees it", async ({ page: leader, browser }) => {
  test.setTimeout(600_000);
  const { tenant, context, member, userId } = await pair(leader, browser);
  try {
    const volunteers = `/api/workspaces/${tenant}/volunteers`, services = `/api/workspaces/${tenant}/services`;
    const role = (await send(leader, "post", volunteers, { action: "role", name: "Worship" })).id as string;
    await send(leader, "post", volunteers, { action: "volunteer", roleId: role, userId, startDate: day(-1) });
    const startsAt = `${day(5)}T15:00:00.000Z`, id = (await send(leader, "post", services, { title: "Sunday service", startsAt, from: null })).id as string;
    const part = (title: string) => ({ kind: "song", title, minutes: 5, who: "", roleId: role, songKey: null, note: "", noteShared: false, fileId: null });
    await send(leader, "put", `${services}/${id}`, { version: 1, title: "Sunday service", startsAt, arriveMinutes: 45, parts: [part("First song"), part("Second song")] });

    await leader.goto(`/workspaces/${tenant}/services/${id}`);
    await hydrated(leader);
    await leader.locator("[data-service-add-team]").click();
    await leader.getByRole("dialog", { name: "Add a team" }).getByRole("button", { name: "Worship" }).click();
    await leader.locator("[data-service-ask]").click();
    await leader.locator("[data-service-ask-drawer]").getByRole("button", { name: "Ruth Cole" }).click();
    await expect(leader.locator("[data-service-person]")).toContainText("Ruth Cole");
    const share = async () => {
      await leader.locator("[data-service-share]:visible").first().click();
      await leader.locator("[data-service-share-confirm]").click();
      // The button says "Shared" only when the server has it.
      await expect(leader.locator("[data-service-share]:visible").first()).toHaveText("Shared");
    };
    await share();

    await member.goto("/account/serving");
    const order = member.locator("[data-serving-service]");
    const open = async () => { await member.getByTestId("serving-row").first().click(); await member.locator("[data-serving-order]").click(); await expect(order).toBeVisible(); };
    await open();
    await expect(order).toContainText(/First song[\s\S]*Second song/);

    await leader.locator("[data-service-part]").nth(1).getByRole("button").first().click();
    const drawer = leader.locator("[data-service-part-drawer]");
    await drawer.getByRole("button", { name: "Move up" }).click();
    await share();
    await member.reload();
    await open();
    await expect(order).toContainText(/Second song[\s\S]*First song/);
  } finally { await context.close(); }
});

test("door check-in against the real server: taken offline, sent once on reconnect", async ({ page: leader, browser }) => {
  test.setTimeout(600_000);
  const { tenant, context, member } = await pair(leader, browser);
  try {
    const communities = `/api/workspaces/${tenant}/communities`, slug = `door-${randomUUID().slice(0, 8)}`;
    const community = (await send(leader, "post", communities, { name: "Sunday Circle", slug })) as { id: string };
    let current = (await (await leader.request.get(`${communities}/${community.id}`)).json()) as { version: number };
    current = await send(leader, "patch", `${communities}/${community.id}`, { version: current.version, visibility: "listed", allowOpen: true });
    await send(leader, "post", `${communities}/${community.id}/publish`, { version: current.version, published: true });
    const eventId = randomUUID(), events = `/api/workspaces/${tenant}/events/${eventId}`, now = Date.now();
    await send(leader, "put", events, { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", startsAt: new Date(now + 3_600_000).toISOString(), endsAt: new Date(now + 10_800_000).toISOString(), capacity: null, reminderMinutes: null, joinUrl: null });
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try { await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]); } finally { await admin.end(); }
    await send(leader, "patch", events, { action: "publish", version: 1 });
    await member.goto(`/communities/${slug}`);
    await member.getByRole("button", { name: "Join", exact: true }).click();
    const join = member.getByRole("dialog", { name: "Join Sunday Circle" });
    await join.getByLabel("I confirm I am 18 or older").click();
    await join.getByRole("button", { name: "Join", exact: true }).click();
    await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`));
    await send(member, "put", `${events}/rsvp`, { state: "going", expectedVersion: 0 });

    await leader.goto(`/workspaces/${tenant}/events/${eventId}/roster?view=check-in`);
    const view = leader.locator("[data-checkin-view]"), counts = view.locator("[data-checkin-counts]");
    await expect(counts).toHaveText("0 of 1 checked in");
    let sent = 0;
    leader.on("requestfinished", (request) => { if (request.method() === "POST" && /\/check-ins$/.test(new URL(request.url()).pathname)) sent += 1; });
    const server = async () => (await (await leader.request.get(`${events}/check-ins`)).json()) as { counts: { checkedIn: number } };
    await leader.context().setOffline(true);
    await view.getByRole("button", { name: "Check in Ruth Cole" }).click();
    await expect(view.locator("[data-offline-bar]")).toContainText("1 waiting to send");
    expect((await server()).counts.checkedIn).toBe(0);
    await leader.context().setOffline(false);
    await expect.poll(async () => (await server()).counts.checkedIn).toBe(1);
    await expect(counts).toHaveText("1 of 1 checked in");
    await expect(view.locator("[data-offline-bar]")).toHaveCount(0);
    // Nothing is left to send, and a later look finds no second send.
    await leader.waitForTimeout(3_000);
    expect(sent).toBe(1);
  } finally { await context.close(); }
});
