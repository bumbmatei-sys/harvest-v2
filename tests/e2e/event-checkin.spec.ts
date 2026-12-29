import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect as base, test, type Page, type Route } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Event check-in screens and the offline queue. The check-in routes belong to the server PR (contract in the PR body); until it merges they are
// stubbed here with page.route() exactly as the contract describes, so the screens, the device queue and replays are tested against that contract.
// Synthetic people and @example.invalid accounts only; nothing is sent anywhere.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.CHECKIN_SHOTS ?? "/tmp/checkin-shots";
const hour = 3_600_000;

type Rec = { userId: string; name: string; rsvp: "going"; checkedIn: boolean; checkedInAt: string | null; method: "tap" | "qr" | null; version: number };
type Body = { clientActionId: string; action: "check_in" | "undo"; userId?: string; passToken?: string; baseVersion: number; occurredAt: string };

/** The contract's server, in memory: one result per client id, a conflict when the base version is stale, passes by token. */
function fakeServer() {
  const people = ["Andrew Example", "Rebecca Example", "Samuel Example", "Grace Example"].map((name): Rec => ({ userId: randomUUID(), name, rsvp: "going", checkedIn: false, checkedInAt: null, method: null, version: 0 }));
  const records = new Map(people.map((person) => [person.userId, person]));
  const results = new Map<string, Rec>();
  const posts: Body[] = [], applied: string[] = [];
  const control = { hold: false, down: false, lose: new Set<string>() };
  const byName = (name: string) => people.find((person) => person.name === name)!.userId;
  async function route(route: Route) {
    const request = route.request();
    // Routes still answer while the browser context is offline, so the stub refuses too (as the network would).
    if (control.down) return route.abort("internetdisconnected");
    if (request.method() === "GET") {
      const q = (new URL(request.url()).searchParams.get("q") ?? "").toLowerCase();
      const items = [...records.values()].filter((record) => record.name.toLowerCase().includes(q));
      return route.fulfill({ json: { items, counts: { checkedIn: [...records.values()].filter((record) => record.checkedIn).length, going: records.size }, nextCursor: null }, headers: { "cache-control": "private, no-store" } });
    }
    const body = request.postDataJSON() as Body;
    posts.push(body);
    if (control.hold) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    const known = results.get(body.clientActionId);
    if (known) return route.fulfill({ json: { status: "replayed", record: known } });
    let user = body.userId;
    if (body.passToken) {
      if (body.passToken === "PASS-EXPIRED") return route.fulfill({ status: 422, json: { error: "pass_expired" } });
      if (body.passToken !== "PASS-GRACE") return route.fulfill({ status: 422, json: { error: "pass_invalid" } });
      user = byName("Grace Example");
    }
    const current = records.get(user!)!;
    if (body.baseVersion !== current.version) return route.fulfill({ status: 409, json: { status: "conflict", current, attempted: { action: body.action, occurredAt: body.occurredAt } } });
    const next: Rec = { ...current, checkedIn: body.action === "check_in", checkedInAt: body.action === "check_in" ? new Date().toISOString() : null, method: body.action === "check_in" ? (body.passToken ? "qr" : "tap") : null, version: current.version + 1 };
    records.set(next.userId, next); results.set(body.clientActionId, next); applied.push(body.clientActionId);
    if (control.lose.delete(next.userId)) return route.abort("failed"); // applied, but the answer never arrives
    return route.fulfill({ json: { status: "applied", record: next } });
  }
  /** Someone else changed a person on another device. */
  const changeElsewhere = (name: string, checkedIn: boolean) => { const id = byName(name), current = records.get(id)!; records.set(id, { ...current, checkedIn, version: current.version + 2, checkedInAt: checkedIn ? new Date().toISOString() : null }); };
  return { route, posts, applied, control, byName, changeElsewhere, records };
}

/** Axe and no sideways scroll at 1440 and 390, light and dark; one screenshot each. `ready` brings the screen back after each reload. */
async function audit(page: Page, name: string, ready: () => Promise<void>, before: () => Promise<void> = async () => undefined) {
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await before();
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await ready();
    await page.evaluate(() => document.fonts.ready);
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${scheme} ${width} overflow`).toBe(true);
    if (width === 390) expect(await smallTouchTargets(page, { scope: "[data-checkin-view], [role=dialog]", heightOnly: true }), `${name} ${scheme} 44px`).toEqual([]);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true, animations: "disabled" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The rows of the device queue, read straight from IndexedDB (to show what is stored). */
const deviceRows = (page: Page) => page.evaluate(() => new Promise<{ count: number; text: string; extractable: boolean | null }>((resolve) => {
  const open = indexedDB.open("harvest-checkin");
  open.onsuccess = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains("actions")) { db.close(); resolve({ count: 0, text: "", extractable: null }); return; }
    const tx = db.transaction(["actions", "meta"], "readonly");
    const rows = tx.objectStore("actions").getAll(), key = tx.objectStore("meta").get("key");
    tx.oncomplete = () => {
      const text = (rows.result as { data: ArrayBuffer }[]).map((row) => new TextDecoder().decode(new Uint8Array(row.data))).join("|");
      resolve({ count: rows.result.length, text, extractable: key.result ? (key.result as CryptoKey).extractable : null }); db.close();
    };
  };
}));

test("event check-in: roster tap, scan code, offline queue sent once on reconnect, replay after a lost answer, and the version choice", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  owner.on("pageerror", (error) => errors.push(error.message));
  await owner.setViewportSize({ width: 1440, height: 900 });
  await signIn(owner, `checkin-owner-${randomUUID()}@example.invalid`);
  expect((await owner.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Example Church", audience: "church" } })).json()).tenantId as string;
  const slug = `checkin-${Date.now().toString(36)}`, communities = `/api/workspaces/${tenant}/communities`;
  const community = (await (await owner.request.post(communities, { headers: { origin }, data: { name: "Sunday Circle", slug } })).json()) as { id: string };
  let current = (await (await owner.request.get(`${communities}/${community.id}`)).json()) as { version: number };
  current = await (await owner.request.patch(`${communities}/${community.id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${communities}/${community.id}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const eventId = randomUUID(), eventsApi = `/api/workspaces/${tenant}/events/${eventId}`, now = Date.now();
  expect((await owner.request.put(eventsApi, { headers: { origin }, data: { version: 0, title: "Sunday gathering", description: "", timeZone: "UTC", startsAt: new Date(now + hour).toISOString(), endsAt: new Date(now + 3 * hour).toISOString(), capacity: null, reminderMinutes: null, joinUrl: null } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing", [tenant, eventId, community.id]);
  } finally { await admin.end(); }
  expect((await owner.request.patch(eventsApi, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);

  const server = fakeServer();
  await owner.route(`**${eventsApi}/check-ins**`, server.route);
  const network = async (online: boolean) => { server.control.down = !online; await owner.context().setOffline(!online); };
  const roster = `/workspaces/${tenant}/events/${eventId}/roster`;
  const view = owner.locator("[data-checkin-view]");
  const row = (name: string) => view.locator(`[data-person="${server.byName(name)}"]`);
  const counts = view.locator("[data-checkin-counts]");

  await test.step("online: the Check-in tab, counts, tap to check in and undo", async () => {
    await owner.goto(roster);
    await expect(owner.getByRole("tab", { name: "Responses" })).toHaveAttribute("aria-selected", "true");
    await owner.getByRole("tab", { name: "Check-in" }).click();
    await expect(owner).toHaveURL(/view=check-in/);
    await expect(counts).toHaveText("0 of 4 checked in");
    await row("Andrew Example").getByRole("button", { name: "Check in Andrew Example" }).click();
    await expect(row("Andrew Example").getByRole("button", { name: "Undo check-in for Andrew Example" })).toHaveAttribute("aria-pressed", "true");
    await expect(counts).toHaveText("1 of 4 checked in");
    await row("Andrew Example").getByRole("button", { name: /Undo check-in/ }).click();
    await expect(counts).toHaveText("0 of 4 checked in");
    await row("Andrew Example").getByRole("button", { name: "Check in Andrew Example" }).click();
    await expect(counts).toHaveText("1 of 4 checked in");
    await view.getByRole("searchbox", { name: "Search people" }).fill("reb");
    await expect(row("Andrew Example")).toHaveCount(0);
    await expect(row("Rebecca Example")).toBeVisible();
    await view.getByRole("searchbox", { name: "Search people" }).fill("");
    await expect(row("Andrew Example")).toBeVisible();
    expect(server.applied).toHaveLength(3);
    expect(new Set(server.posts.map((post) => post.clientActionId)).size).toBe(3);
    expect((await deviceRows(owner)).count).toBe(0); // online actions are never stored
    await audit(owner, "checkin-roster", async () => { await expect(counts).toHaveText("1 of 4 checked in"); });
  });

  await test.step("scan: the camera is not available here, so the pass code is typed; an expired pass is refused inline", async () => {
    await view.getByRole("button", { name: "Scan pass" }).click();
    const dialog = owner.getByRole("dialog", { name: "Scan a pass" });
    await expect(dialog.locator("[data-camera-off]")).toBeVisible();
    await dialog.getByLabel("Pass code").fill("PASS-EXPIRED");
    await dialog.getByRole("button", { name: "Check in" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("This pass has expired.");
    await dialog.getByLabel("Pass code").fill("PASS-GRACE");
    await dialog.getByRole("button", { name: "Check in" }).click();
    await expect(dialog.getByRole("status")).toHaveText("Grace Example checked in.");
    await owner.screenshot({ path: `${shots}/checkin-scan-1440-light.png`, animations: "disabled" });
    await owner.keyboard.press("Escape");
    await expect(counts).toHaveText("2 of 4 checked in");
    expect(server.posts.at(-1)).toMatchObject({ passToken: "PASS-GRACE", baseVersion: 0, action: "check_in" });
    expect(server.posts.at(-1)!.userId).toBeUndefined();
  });

  await test.step("offline: the action is sealed on the device, marked Waiting, and the bar counts it", async () => {
    await network(false);
    await expect(view.locator("[data-offline-bar]")).toContainText("Offline");
    const before = server.posts.length;
    await row("Rebecca Example").getByRole("button", { name: "Check in Rebecca Example" }).click();
    await expect(row("Rebecca Example").getByText("Waiting", { exact: true })).toBeVisible();
    await expect(view.locator("[data-offline-bar]")).toContainText("Offline · 1 waiting to send");
    await expect(view.getByTestId("waiting-indicator")).toContainText("1");
    await expect(counts).toHaveText("3 of 4 checked in");
    // Offline search filters the people already in memory.
    await view.getByRole("searchbox", { name: "Search people" }).fill("sam");
    await expect(row("Samuel Example")).toBeVisible();
    await expect(row("Andrew Example")).toHaveCount(0);
    await view.getByRole("searchbox", { name: "Search people" }).fill("");
    await view.locator("[data-offline-bar]").getByRole("button", { name: "Show" }).click();
    await expect(view.locator("[data-waiting-list]")).toContainText("Rebecca Example");
    const stored = await deviceRows(owner);
    expect(stored.count).toBe(1);
    expect(stored.extractable).toBe(false);
    expect(stored.text).not.toContain("Rebecca");
    expect(server.posts.length).toBe(before);
    // Each theme needs a reload, which needs the connection: the server answers 503 meanwhile, so the action stays waiting on the device.
    server.control.hold = true;
    await audit(owner, "checkin-offline-waiting", async () => {
      await expect(counts).toHaveText("3 of 4 checked in");
      await network(false);
      await expect(view.locator("[data-offline-bar]")).toContainText("Offline · 1 waiting to send");
      await view.locator("[data-offline-bar]").getByRole("button", { name: "Show" }).click();
      await expect(view.locator("[data-waiting-list]")).toContainText("Rebecca Example");
    }, async () => { await network(true); });
    server.control.hold = false;
  });

  await test.step("back online with a lost answer: sent automatically, retried with the same id, applied once", async () => {
    server.control.lose.add(server.byName("Rebecca Example"));
    await network(true);
    await expect(owner.getByText("1 check-in sent")).toBeVisible({ timeout: 20_000 });
    const rebecca = server.posts.filter((post) => post.userId === server.byName("Rebecca Example"));
    // One id throughout: 503s while held, then applied with the answer lost, then the retry answered "replayed".
    expect(rebecca.length).toBeGreaterThanOrEqual(2);
    expect(new Set(rebecca.map((post) => post.clientActionId)).size).toBe(1);
    expect(server.applied.filter((applied) => applied === rebecca[0].clientActionId)).toHaveLength(1);
    await expect(row("Rebecca Example").getByText("Sent", { exact: true })).toBeVisible();
    await owner.screenshot({ path: `${shots}/checkin-sent-toast-1440-light.png`, animations: "disabled" });
    await expect(view.locator("[data-offline-bar]")).toHaveCount(0);
    expect((await deviceRows(owner)).count).toBe(0);
    await expect(counts).toHaveText("3 of 4 checked in");
  });

  await test.step("offline screen: no list in memory shows the offline state with Try again", async () => {
    await owner.goto(roster);
    await network(false);
    await owner.getByRole("tab", { name: "Check-in" }).click();
    await expect(owner.locator("[data-checkin-offline]")).toBeVisible();
    await expect(owner.locator("[data-checkin-offline]")).toContainText("You are offline");
    await owner.screenshot({ path: `${shots}/checkin-offline-screen-1440-light.png`, fullPage: true, animations: "disabled" });
    await owner.setViewportSize({ width: 390, height: 844 });
    await settleForAxe(owner);
    expect((await new AxeBuilder({ page: owner }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
    await owner.screenshot({ path: `${shots}/checkin-offline-screen-390-light.png`, fullPage: true, animations: "disabled" });
    await owner.setViewportSize({ width: 1440, height: 900 });
    await owner.locator("[data-checkin-offline]").getByRole("button", { name: "Try again" }).click();
    await expect(owner.locator("[data-checkin-offline]")).toBeVisible();
    // Back online, the list loads by itself.
    await network(true);
    await expect(counts).toHaveText("3 of 4 checked in");
  });

  await test.step("conflict: changed on another device while offline, so the version choice is shown; Keep mine sends on the current version", async () => {
    await network(false);
    await row("Samuel Example").getByRole("button", { name: "Check in Samuel Example" }).click();
    await expect(row("Samuel Example").getByText("Waiting", { exact: true })).toBeVisible();
    server.changeElsewhere("Samuel Example", false); // checked in and undone elsewhere: version 2, not checked in
    await network(true);
    const dialog = owner.getByRole("dialog", { name: "Which version to keep?" });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByRole("radio", { name: /Keep mine/ })).toBeChecked();
    await expect(dialog.getByText("Not checked in").first()).toBeVisible();
    // Stored conflicts survive a reload and are asked again; audited in both themes at both widths.
    await audit(owner, "checkin-conflict", async () => { await expect(owner.getByRole("dialog", { name: "Which version to keep?" })).toBeVisible(); });
    const ask = owner.getByRole("dialog", { name: "Which version to keep?" });
    await ask.getByRole("button", { name: "Later" }).click();
    await expect(ask).toHaveCount(0);
    await expect(row("Samuel Example").getByText("Needs a choice", { exact: true })).toBeVisible();
    await view.locator("[data-offline-bar]").getByRole("button", { name: "Show" }).click();
    await view.getByRole("button", { name: "Choose a version for Samuel Example" }).click();
    await expect(ask).toBeVisible();
    const samuelPosts = () => server.posts.filter((post) => post.userId === server.byName("Samuel Example"));
    const sentBefore = samuelPosts().length;
    await ask.getByRole("button", { name: "Keep", exact: true }).click();
    await expect(row("Samuel Example").getByRole("button", { name: "Undo check-in for Samuel Example" })).toBeVisible();
    const last = samuelPosts().at(-1)!;
    expect(samuelPosts().length).toBe(sentBefore + 1);
    expect(last.baseVersion).toBe(2);
    expect(server.records.get(server.byName("Samuel Example"))!.checkedIn).toBe(true);
    expect((await deviceRows(owner)).count).toBe(0);
  });

  await test.step("conflict, keep the current one: the device action is dropped and nothing is sent", async () => {
    await network(false);
    await row("Andrew Example").getByRole("button", { name: "Undo check-in for Andrew Example" }).click();
    server.changeElsewhere("Andrew Example", true);
    const before = server.posts.length;
    await network(true);
    // Andrew is still checked in elsewhere, which is not what the undo asked for: the choice is shown.
    const ask = owner.getByRole("dialog", { name: "Which version to keep?" });
    await expect(ask).toBeVisible({ timeout: 20_000 });
    await ask.getByRole("radio", { name: /Keep the current one/ }).click();
    await ask.getByRole("button", { name: "Keep", exact: true }).click();
    await expect(ask).toHaveCount(0);
    expect(server.posts.length).toBe(before + 1); // only the conflicting send
    await expect(row("Andrew Example").getByRole("button", { name: "Undo check-in for Andrew Example" })).toBeVisible();
    expect((await deviceRows(owner)).count).toBe(0);
  });

  await test.step("member: My pass on an event they are going to", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const member = await context.newPage();
    member.on("pageerror", (error) => errors.push(error.message));
    try {
      await signIn(member, `checkin-member-${randomUUID()}@example.invalid`);
      expect((await member.request.put("/api/account/profile", { headers: { origin }, data: { name: "Andrew Member", locale: null, cityRegion: null } })).ok()).toBe(true);
      await member.goto(`/communities/${slug}`);
      await member.getByRole("button", { name: "Join", exact: true }).click();
      const join = member.getByRole("dialog", { name: "Join Sunday Circle" });
      await join.getByLabel("I confirm I am 18 or older").click();
      await join.getByRole("button", { name: "Join", exact: true }).click();
      await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`));
      await member.route(`**${eventsApi}/pass`, (route) => route.fulfill({ json: { token: `PASS-${"A".repeat(120)}`, expiresAt: new Date(now + 15 * hour).toISOString() } }));
      await member.goto(`/communities/${slug}/events/${eventId}`);
      await expect(member.getByRole("button", { name: "My pass" })).toHaveCount(0);
      await member.getByRole("button", { name: "Going", exact: true }).click();
      await expect(member.getByRole("button", { name: "Going", exact: true })).toHaveAttribute("aria-pressed", "true");
      await member.getByRole("button", { name: "My pass" }).click();
      const pass = member.getByRole("dialog", { name: "Your pass" });
      await expect(pass.getByRole("img", { name: "Pass code for Sunday gathering" })).toBeVisible();
      await expect(pass.getByText(/^Valid until/)).toBeVisible();
      for (const scheme of ["light", "dark"] as const) {
        // The theme follows the system scheme when the page loads.
        await member.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await member.reload();
        await expect(member.locator("html")).toHaveAttribute("data-theme", scheme);
        await member.getByRole("button", { name: "My pass" }).click();
        await expect(pass.getByRole("img", { name: "Pass code for Sunday gathering" })).toBeVisible();
        await settleForAxe(member);
        expect((await new AxeBuilder({ page: member }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => v.id), `pass ${scheme}`).toEqual([]);
        await member.screenshot({ path: `${shots}/member-pass-390-${scheme}.png`, animations: "disabled" });
      }
    } finally { await context.close(); }
  });

  await test.step("sign-out with a check-in still waiting asks first; Cancel keeps it, Sign out deletes the device store", async () => {
    server.control.hold = true;
    await row("Grace Example").getByRole("button", { name: "Undo check-in for Grace Example" }).click();
    await expect(row("Grace Example").getByText("Waiting", { exact: true })).toBeVisible();
    const signOutFromMenu = async () => {
      await owner.getByRole("button", { name: "Account menu" }).first().click();
      await owner.getByRole("menuitem", { name: "Sign out" }).click();
    };
    await signOutFromMenu();
    const ask = owner.getByRole("alertdialog", { name: "1 check-in hasn't been sent yet. Sign out anyway?" });
    await expect(ask).toBeVisible();
    await settleForAxe(owner);
    expect((await new AxeBuilder({ page: owner }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
    await owner.screenshot({ path: `${shots}/checkin-signout-confirm-1440-light.png`, animations: "disabled" });
    await ask.getByRole("button", { name: "Cancel" }).click();
    await expect(ask).toHaveCount(0);
    await expect(owner).toHaveURL(/\/roster/);
    expect((await deviceRows(owner)).count).toBe(1);
    // The sign-out request fails (server error): the person stays signed in and the waiting check-in stays on the device.
    await owner.route("**/api/auth/sign-out", (route) => route.fulfill({ status: 500, json: { message: "unavailable" } }));
    await signOutFromMenu();
    await ask.getByRole("button", { name: "Sign out" }).click();
    await expect(owner.getByText("You are still signed in.")).toBeVisible();
    await expect(owner).toHaveURL(/\/roster/);
    expect((await deviceRows(owner)).count).toBe(1);
    await owner.unroute("**/api/auth/sign-out");
    await signOutFromMenu();
    await ask.getByRole("button", { name: "Sign out" }).click();
    await expect(owner).toHaveURL(/\/sign-in/);
    await expect.poll(async () => {
      try { return (await owner.evaluate(async () => (await indexedDB.databases()).some((item) => item.name === "harvest-checkin"))); }
      catch (error) { if (error instanceof Error && error.message.includes("Execution context was destroyed")) return null; throw error; }
    }).toBe(false);
  });

  expect(errors).toEqual([]);
});
