import { mkdir } from "node:fs/promises";
import { pressHidden, tapAdd, unifiedNavOn } from "./helpers/unified-nav";
import { expect as base, test, type Browser, type Page, type Route } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Office Mail screens against the real Office routes with the non-production fake provider (synthetic sample mailbox only). This production build keeps sending off,
// so against the real routes the composer is exercised up to its disabled Send and no review or send request is made. The send, reply all, forward and undo screens
// run against stubbed answers; the server side of sending is covered by tests/integration/office-connections.test.ts. Failure, partial and paging states are answered by the
// test through route interception, with a stub connection.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.OFFICE_MAIL_SHOTS ?? "docs/screenshots/office-mail";
const off = process.env.HARVEST_SHELL_MODES === "disabled";
/** The demo mailbox can send only on the development server; every production build keeps Send off. */
const sends = process.env.E2E_SERVER !== "production";
const subject = "Planning tomorrow’s meeting";
/** Conversations in the synthetic demo inbox. */
const inbox = 22;

async function ministry(page: Page, name: string) {
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name, audience: "church" } });
  expect(response.status()).toBe(201);
  return (await response.json()).tenantId as string;
}
async function guest(browser: Browser) {
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  const email = await signIn(page);
  return { context, page, email };
}

/** Every scene is checked at 1280, 768 and 360 in both schemes, once loaded: WCAG 2.2 AA through axe, no horizontal overflow, and a screenshot. */
async function audit(page: Page, name: string, ready: () => Promise<void>, restore: () => Promise<void> = async () => {}) {
  const session = await page.context().newCDPSession(page);
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1280, 900], [768, 900], [360, 800]] as const) {
    if (width === 1280) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" }); await page.setViewportSize({ width, height }); await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme); await restore();
    }
    await page.setViewportSize({ width, height });
    await session.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
    await page.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    await ready();
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]'), `${name} ${scheme} ${width} still loading`).toHaveCount(0);
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${scheme} ${width} overflow`).toBe(true);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true, animations: "disabled" });
  }
  await session.send("Emulation.clearDeviceMetricsOverride");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
}

/** Opens the folder pane wherever it lives: always visible at 1280, the shell drawer in the shell-modes layout, the sheet without it (on phones, from the folder name). */
async function folderPane(page: Page) {
  const pane = page.getByTestId("folder-pane");
  const button = page.getByRole("button", { name: "Folders", exact: true }).or(page.getByTestId("phone-folder-picker"));
  const trigger = page.locator('[data-shell-header] [data-sidebar="trigger"]');
  // After a viewport change the layout settles a moment later (media queries, shell drawer). Wait for the layout to show the pane or a control that opens it
  // before toggling, so a click against the old layout cannot close what the new one shows. The final assertion is unchanged.
  await expect.poll(async () => (await pane.isVisible()) || (await button.isVisible()) || (await trigger.isVisible())).toBe(true);
  // The layout can still swap the control between the visibility check and the click (CI flake: the Folders button left the page and the click waited 30s).
  // Retry the whole step with a short click timeout instead; it still ends only when the pane is visible.
  await expect(async () => {
    if (!(await pane.isVisible())) { if (await button.isVisible()) await button.click({ timeout: 2_000 }); else await trigger.click({ timeout: 2_000 }); }
    await expect(pane).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  return pane;
}
async function closeFolderPane(page: Page) {
  if (await page.getByTestId("folder-pane").isVisible() && (page.viewportSize()?.width ?? 1280) < 1024) await page.keyboard.press("Escape");
}

/** Records every Office action the page sends, so a test can prove which were never made. */
function recordActions(page: Page) {
  const actions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/api\/workspaces\/[^/]+\/office$/.test(new URL(request.url()).pathname)) actions.push((request.postDataJSON() as { action: string }).action);
  });
  return actions;
}

async function connectGmail(page: Page) {
  await page.getByTestId("connect-gmail").click();
  await expect(page.getByTestId("mail")).toBeVisible();
  await expect(page.getByTestId("row").first()).toBeVisible();
}

test("office mail: connect, list, search, thread, markers, person link, drafts, disabled send, disconnect and keyboard", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const actions = recordActions(page);
  await signIn(page);
  const tenant = await ministry(page, "Grace Community Church");
  const api = `/api/workspaces/${tenant}`, mail = `/workspaces/${tenant}/mail`;
  const rows = page.getByTestId("row");

  // ---- Not connected: the notice and one button per provider, never an inbox ------------------------------------------------------------------------
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await expect(page.getByRole("heading", { level: 1, name: "Email" })).toBeVisible();
  const connect = page.getByTestId("mail-connect");
  await expect(connect).toHaveAttribute("data-state", "connect");
  await expect(page.getByTestId("connect-notice")).toContainText("Only you can access this connection in Harvest");
  await expect(connect.getByRole("button", { name: "Connect Gmail" })).toBeVisible();
  await expect(connect.getByRole("button", { name: "Connect Outlook" })).toBeVisible();
  await expect(page.getByTestId("mail")).toHaveCount(0);
  await audit(page, "connect", async () => { await expect(connect).toBeVisible(); });

  // ---- Connect (the fake provider finishes at once) --------------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await connectGmail(page);
  expect(actions).toEqual(expect.arrayContaining(["startConnect", "finishConnect"]));
  await expect(rows).toHaveCount(inbox);
  await expect(rows.first()).toContainText(subject);
  await expect(rows.first()).toHaveAttribute("data-unread", "true");
  const overview = await (await page.request.get(`${api}/office`)).json() as { connections: { id: string; kind: string; platform: string; health: string; send?: string }[] };
  const connection = overview.connections.find((item) => item.kind === "mail")!;
  expect(connection).toMatchObject({ platform: "google", health: "healthy", send: sends ? "available" : "disabled" });

  // ---- Folders, the contextual sidebar and the back arrow -------------------------------------------------------------------------------------------
  const pane = await folderPane(page);
  await expect(pane.getByTestId("folder-inbox")).toHaveAttribute("aria-current", "true");
  await expect(pane.getByTestId("folder-archive")).toBeVisible();
  await expect(pane.getByTestId("folder-drafts")).toBeVisible();
  // The mailbox by name and address; which service it is, and Disconnect, sit behind its More button.
  await expect(pane.getByTestId("account-chip")).toContainText("Grace Community Church");
  await expect(pane.getByTestId("account-address")).toHaveText("recipient@example.test");
  await pane.getByTestId("account-more").click();
  await expect(page.locator("[data-provider-logo='gmail']")).toHaveCount(1);
  await page.keyboard.press("Escape");
  if (off) {
    await expect(page.getByRole("group", { name: "Email folders" })).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "Folders" })).toBeVisible();
  } else {
    const side = page.getByRole("group", { name: "Email folders" });
    await expect(side).toBeVisible();
    const back = side.getByRole("link", { name: /^Back to / });
    await expect(back).toBeVisible();
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(35);
    await expect(page.getByTestId("mail").getByTestId("folder-pane")).toHaveCount(0);
  }
  await pane.getByTestId("folder-trash").click();
  await expect(page.getByTestId("list-empty")).toBeVisible();
  await pane.getByTestId("folder-inbox").click();
  await expect(rows).toHaveCount(inbox);
  await closeFolderPane(page);

  // ---- Search goes to the mailbox; an empty result is explained and clears ---------------------------------------------------------------------------
  const search = page.getByRole("searchbox", { name: "Search email" }).or(page.getByRole("textbox", { name: "Search email" }));
  await search.fill("zzz-no-match"); await search.press("Enter");
  await expect(page.getByTestId("list-empty")).toContainText("No messages match");
  await page.getByTestId("list-empty").getByRole("button", { name: "Clear search" }).click();
  await expect(rows).toHaveCount(inbox);
  await search.fill("agenda");
  await expect(rows).toHaveCount(1);
  expect(page.url()).not.toContain("agenda");
  await search.fill("");
  await expect(rows).toHaveCount(inbox);

  // ---- Open the thread by keyboard: read live, marked read in the mailbox -----------------------------------------------------------------------------
  await rows.first().focus(); await page.keyboard.press("Enter");
  const thread = page.getByTestId("thread");
  await expect(thread).toBeVisible();
  await expect(thread.getByTestId("thread-subject")).toHaveText(subject);
  await expect(thread.getByTestId("message-body")).toContainText("review the agenda");
  await expect(thread.getByTestId("message-from")).toHaveText("Sam Sender");
  await expect(rows.first()).toHaveAttribute("data-unread", "false");
  await expect.poll(async () => ((await (await page.request.post(`${api}/office`, { headers: { origin }, data: { action: "threads", connectionId: connection.id, input: {} } })).json()) as { data: { items: { unread: boolean }[] } }).data.items[0].unread).toBe(false);

  // ---- Star and read are the mailbox's flags and survive a reload -------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 1280, height: 900 });
  const choose = async (item: "star-toggle" | "read-toggle") => { await page.getByTestId("thread-actions").click(); await page.getByTestId(item).click(); };
  await expect(thread.getByTestId("starred-marker")).toHaveCount(0);
  await choose("star-toggle");
  await expect(thread.getByTestId("starred-marker")).toBeVisible();
  await expect(rows.first().getByTestId("starred-marker")).toBeVisible();
  await page.getByTestId("thread-actions").click();
  await expect(page.getByTestId("read-toggle")).toHaveText("Mark as unread");
  const markedUnread = page.waitForResponse((response) => {
    const request = response.request();
    if (request.method() !== "POST" || new URL(request.url()).pathname !== `${api}/office`) return false;
    const data = request.postDataJSON();
    return data.action === "updateThread" && data.input.unread === true;
  });
  await page.getByTestId("read-toggle").click();
  expect((await markedUnread).ok()).toBe(true);
  await expect(rows.first()).toHaveAttribute("data-unread", "true");
  await expect.poll(async () => ((await (await page.request.post(`${api}/office`, { headers: { origin }, data: { action: "threads", connectionId: connection.id, input: {} } })).json()) as { data: { items: { unread: boolean }[] } }).data.items[0].unread).toBe(true);
  await page.reload();
  await expect(page.getByTestId("thread").getByTestId("starred-marker")).toBeVisible();
  await expect(rows.first().getByTestId("starred-marker")).toBeVisible();
  await choose("star-toggle"); await expect(page.getByTestId("thread").getByTestId("starred-marker")).toHaveCount(0);

  // The responsive audit reloads the page, so run it after testing markers on the originally opened thread.
  await audit(page, "thread", async () => { await expect(thread).toBeVisible(); await expect(thread.getByTestId("message")).toBeVisible(); });

  // ---- Link the thread to a CRM person (an explicit reference, nothing created) ----------------------------------------------------------------------
  const person = await (await page.request.post(`${api}/contacts`, { headers: { origin }, data: { name: "Synthetic Grace Okafor", email: "grace.okafor@example.test" } })).json() as { id: string };
  await page.getByTestId("person-link").click();
  await page.getByPlaceholder("Search people").fill("Okafor");
  await page.getByRole("option", { name: /Synthetic Grace Okafor/ }).click();
  const chip = page.getByTestId("person-chip");
  await expect(chip).toContainText("Synthetic Grace Okafor in People");
  await expect(rows.first().getByTestId("linked-marker")).toBeVisible();
  await expect(chip.getByRole("link")).toHaveAttribute("href", `/workspaces/${tenant}/crm/people/${person.id}`);
  await page.reload();
  await expect(page.getByTestId("person-chip")).toContainText("Synthetic Grace Okafor");
  await page.getByTestId("person-unlink").click();
  await expect(page.getByTestId("person-link")).toBeVisible();
  await expect(rows.first().getByTestId("linked-marker")).toHaveCount(0);
  const contacts = await (await page.request.get(`${api}/contacts`)).json() as { total: number };
  expect(contacts.total).toBe(1);

  // ---- Reply opens a draft prefilled for the sender; saving, reopening and deleting it work; sending never happens -----------------------------------
  await page.getByTestId("reply").click();
  const composer = page.getByTestId("composer");
  await expect(composer).toBeVisible();
  await expect(composer.getByTestId("recipient")).toHaveAttribute("data-address", "sender@example.test");
  await expect(composer.locator("#mail-subject")).toHaveValue(`Re: ${subject}`);
  const message = composer.getByRole("textbox", { name: "Message" });
  await expect(message).toBeFocused();
  await message.fill("Yes, the agenda works for me.");
  if (sends) await expect(page.getByTestId("send")).toBeEnabled();
  else {
    await expect(page.getByTestId("send")).toBeDisabled();
    await expect(page.getByTestId("send")).toHaveAccessibleDescription(/Sending is not switched on yet/);
  }
  await page.locator("#mail-subject").press("Control+s");
  await expect(page.getByTestId("delete-draft")).toBeVisible();
  await audit(page, "composer", async () => { await expect(composer).toBeVisible(); }, async () => {
    // The page was just reloaded: the compose button is hidden behind the floating button on the unified phone (a script click, no actionability wait), so wait for hydration
    // and retry the click until the composer shows (a click before hydration does nothing).
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await expect(async () => {
      if (!(await composer.isVisible())) { if ((page.viewportSize()?.width ?? 1280) < 1024 && unifiedNavOn) await tapAdd(page); else await pressHidden(page.getByTestId("compose-new")); }
      await expect(composer).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  });

  // Invalid recipients are refused before any request.
  await page.setViewportSize({ width: 1280, height: 900 });
  // The layout keeps the phone composer while it has unsaved text, so wait for the desktop composer before typing into it.
  await expect(page.getByTestId("composer-close")).toBeVisible();
  // Both layouts have the X: only the desktop one writes its Cc, Bcc button out, so this waits for the change of layout to have happened.
  await expect(composer.getByTestId("show-copies")).toHaveText(/\S/);
  await composer.getByLabel("To", { exact: true }).fill("not-an-address");
  await page.locator("#mail-subject").press("Control+s");
  await expect(page.getByTestId("composer-error")).toContainText("not-an-address is not a valid email address");
  await composer.getByRole("button", { name: "Remove not-an-address" }).click();
  await page.getByTestId("composer-close").click();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(composer).toHaveCount(0);
  // The saved answer stays with its conversation.
  await expect(page.getByTestId("thread-draft")).toContainText("Yes, the agenda works for me.");

  const pane2 = await folderPane(page);
  await pane2.getByTestId("folder-drafts").click(); await closeFolderPane(page);
  const draftRows = page.getByTestId("draft-row");
  await expect(draftRows).toHaveCount(1);
  await expect(draftRows.first()).toContainText(`Re: ${subject}`);
  await draftRows.first().click();
  await expect(page.getByTestId("composer")).toBeVisible();
  const draftBody = page.getByTestId("composer").getByRole("textbox", { name: "Message" });
  await expect(draftBody).toHaveText("Yes, the agenda works for me.");
  await draftBody.fill("Yes, the agenda works. See you tomorrow.");
  await page.locator("#mail-subject").press("Control+s");
  await expect(page.getByTestId("draft-saved")).toBeVisible();
  await expect(draftRows).toHaveCount(1);
  await page.getByTestId("delete-draft").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("list-empty")).toContainText("No drafts");
  await pressHidden(page.getByTestId("compose-new"));
  await expect(page.getByTestId("composer").getByLabel("To", { exact: true })).toBeFocused();
  await page.getByTestId("composer-close").click();
  await expect(page.getByTestId("composer")).toHaveCount(0);
  expect(actions.filter((action) => ["reviewMail", "sendMail", "createEvent", "updateEvent", "deleteEvent"].includes(action))).toEqual([]);

  // ---- Disconnect returns to the connect state; the markers go with the connection ------------------------------------------------------------------
  const side = await folderPane(page);
  await side.getByTestId("account-more").click();
  await page.getByTestId("disconnect").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByTestId("mail-connect")).toBeVisible();
  await expect(page.getByTestId("mail")).toHaveCount(0);
  expect(((await (await page.request.get(`${api}/office`)).json()) as { connections: unknown[] }).connections).toHaveLength(0);
  expect(errors).toEqual([]);
});

test("office mail: another admin never sees this admin's connection; members and strangers get the neutral answer", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = await ministry(page, "Grace Community Church"), api = `/api/workspaces/${tenant}`, mail = `/workspaces/${tenant}/mail`;
  const admin = await guest(browser), member = await guest(browser), stranger = await guest(browser);
  expect((await page.request.put(`${api}/members`, { headers: { origin }, data: { email: admin.email, role: "admin" } })).status()).toBe(200);
  expect((await page.request.put(`${api}/members`, { headers: { origin }, data: { email: member.email, role: "member" } })).status()).toBe(200);

  await page.goto(mail); await connectGmail(page);
  const mine = ((await (await page.request.get(`${api}/office`)).json()) as { connections: { id: string }[] }).connections[0].id;

  // The second admin has no connection of their own: the connect state, an empty overview, and a neutral 404 for the first admin's connection id.
  await admin.page.goto(mail);
  await expect(admin.page.getByTestId("mail-connect")).toBeVisible();
  await expect(admin.page.getByTestId("mail")).toHaveCount(0);
  await expect(admin.page.getByText(subject)).toHaveCount(0);
  expect(((await (await admin.page.request.get(`${api}/office`)).json()) as { connections: unknown[] }).connections).toHaveLength(0);
  const foreign = await admin.page.request.post(`${api}/office`, { headers: { origin }, data: { action: "threads", connectionId: mine, input: {} } });
  expect(foreign.status()).toBe(404);
  expect((await admin.page.request.post(`${api}/office`, { headers: { origin }, data: { action: "thread", connectionId: mine, input: { threadRef: "sample-thread" } } })).status()).toBe(404);
  // And the first admin still has theirs.
  await page.reload(); await expect(page.getByTestId("mail")).toBeVisible();

  // A member and a stranger reach no mail screen and no Office data.
  for (const person of [member, stranger]) {
    await person.page.goto(mail);
    await expect(person.page.getByTestId("mail")).toHaveCount(0);
    await expect(person.page.getByTestId("mail-connect")).toHaveCount(0);
    await expect(person.page.getByRole("heading", { name: /workspace|available|access|ministry/i }).first()).toBeVisible();
    expect((await person.page.request.get(`${api}/office`)).status()).toBe(404);
  }
  await member.page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(member.page.getByRole("link", { name: "Email", exact: true })).toHaveCount(0);
  await Promise.all([admin.context.close(), member.context.close(), stranger.context.close()]);
});

// ---- Stubbed states: paging, partial pages, failures, reconnect and attention ---------------------------------------------------------------------------
type Stub = { overview: unknown; handle: (action: string, body: Record<string, unknown>) => unknown };
async function stubOffice(page: Page, stub: Stub) {
  await page.route(/\/api\/workspaces\/[^/]+\/office$/, async (route: Route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stub.overview) });
    const body = request.postDataJSON() as { action: string; input: Record<string, unknown> };
    const result = stub.handle(body.action, body.input);
    if (typeof result === "number") return route.fulfill({ status: result, contentType: "application/json", body: JSON.stringify({ error: "stub" }) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
  });
}
const caps = { threads: "available", thread: "available", folders: "available", labels: "available", drafts: "available", draft: "available", createDraft: "available", updateDraft: "available", deleteDraft: "available" };
const conn = (health = "healthy", platform: string | null = "microsoft", grants = 1) => ({ id: "11111111-1111-4111-8111-111111111111", kind: "mail", platform, health, grants, noticeVersion: 1, capabilities: caps, send: "disabled" });
const overview = (...connections: unknown[]) => ({ notice: { key: "Office.personalConnectionNotice", version: 1 }, connections });
const marker = (ref: string, extra = {}) => ({ ref, read: false, starred: false, contactId: null, ...extra });
const summary = (n: number) => ({ ref: `t${n}`, subject: `Synthetic thread ${n}`, snippet: `Snippet ${n}`, latestMessageReceivedAt: "2026-11-20T10:00:00.000Z", marker: marker(`t${n}`) });

test("office mail: paging, partial page, failures, drafts conflict, reconnect and attention states (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const state = { threadsFail: false, partial: true, draftConflict: false, thread404: false, health: "healthy" as string };
  await stubOffice(page, {
    get overview() { return overview(conn(state.health, "microsoft", state.health === "reconnect_needed" ? 0 : 1)); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }, { ref: "sent", name: "Sent items" }, { ref: "projects", name: "Projects" }] } };
        case "threads": {
          if (state.threadsFail) return { state: "temporarily_unavailable" };
          if (input.folderRef === "projects") return { state: "available", data: { items: [], nextCursor: null } };
          if (input.cursor === "page2") return { state: "available", data: { items: [summary(4), summary(5), summary(3)], nextCursor: null } };
          return { state: "available", data: { items: [summary(1), summary(2), summary(3)], nextCursor: "page2", partial: state.partial } };
        }
        case "thread": return state.thread404 ? 404 : { state: "available", data: { ref: input.threadRef, subject: "Synthetic thread", messages: [{ ref: "m1", subject: "Synthetic thread", body: "", from: "Pat <pat@example.test>", to: ["me@example.test"], bodyUnavailable: true }], marker: marker(String(input.threadRef)) } };
        case "marker": return { state: "available", data: marker(String(input.threadRef), input) };
        case "drafts": return { state: "available", data: { items: [{ ref: "d1", subject: "Stub draft", to: [], body: "" }] } };
        case "draft": return { state: "available", data: { ref: "d1", version: "v1", subject: "Stub draft", to: ["pat@example.test"], body: "Hello" } };
        case "updateDraft": return state.draftConflict ? 409 : { state: "available", data: { ref: "d1", version: "v2", subject: "Stub draft", to: ["pat@example.test"], body: "Hello" } };
        default: return 404;
      }
    },
  });
  const rows = page.getByTestId("row");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);

  // Paging: the cursor is followed, rows are not duplicated, and the partial notice is shown.
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId("partial-notice")).toBeVisible();
  await expect(page.getByTestId("account-chip")).toContainText("Outlook");
  await expect(page.getByTestId("folder-sent")).toContainText("Sent items");
  await page.getByTestId("load-more").click();
  await expect(rows).toHaveCount(5);
  await expect(page.getByTestId("load-more")).toHaveCount(0);
  await audit(page, "list-partial", async () => { await expect(rows.first()).toBeVisible(); });

  // An HTML-only message says so instead of showing nothing; a missing thread is a neutral state.
  await page.setViewportSize({ width: 1280, height: 900 });
  await rows.first().click();
  await expect(page.getByTestId("body-unavailable")).toContainText("not available");
  state.thread404 = true;
  await rows.nth(1).click();
  await expect(page.getByText("This message is no longer available")).toBeVisible();
  state.thread404 = false;
  await page.goto(mail); await expect(rows).toHaveCount(3);

  // A failed refresh shows an error with retry, then recovers.
  state.threadsFail = true;
  await page.getByTestId("refresh").click();
  await expect(page.getByTestId("list-error")).toBeVisible();
  await audit(page, "list-error", async () => { await expect(page.getByTestId("list-error")).toBeVisible(); });
  state.threadsFail = false;
  await page.getByTestId("list-error").getByRole("button", { name: "Try again" }).click();
  await expect(rows).toHaveCount(3);

  // Empty folder.
  const pane = await folderPane(page);
  await pane.getByTestId("folder-projects").click(); await closeFolderPane(page);
  await expect(page.getByTestId("list-empty")).toBeVisible();
  await audit(page, "list-empty", async () => { await expect(page.getByTestId("list-empty")).toBeVisible(); });

  // A stale draft version is reported, not overwritten.
  await page.setViewportSize({ width: 1280, height: 900 });
  const drawer = await folderPane(page);
  await drawer.getByTestId("folder-drafts").click(); await closeFolderPane(page);
  await page.getByTestId("draft-row").click();
  const stubBody = page.getByTestId("composer").getByRole("textbox", { name: "Message" });
  await expect(stubBody).toHaveText("Hello");
  state.draftConflict = true;
  await stubBody.fill("Hello again");
  await page.locator("#mail-subject").press("Control+s");
  await expect(page.getByTestId("save-conflict")).toBeVisible();

  // Reconnect needed: the connect state names the provider and offers one button; no mailbox is shown.
  state.health = "reconnect_needed";
  await page.goto(mail);
  const connect = page.getByTestId("mail-connect");
  await expect(connect).toHaveAttribute("data-state", "reconnect");
  await expect(connect.getByRole("button", { name: "Reconnect Outlook" })).toBeVisible();
  await expect(connect.getByRole("button", { name: /Gmail/ })).toHaveCount(0);
  await expect(page.getByTestId("mail")).toHaveCount(0);
  await audit(page, "reconnect", async () => { await expect(connect).toBeVisible(); });

  // Needs attention: a check-again action and Disconnect.
  state.health = "unavailable";
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await expect(connect).toHaveAttribute("data-state", "attention");
  await expect(page.getByTestId("check-again")).toBeVisible();
  await expect(connect.getByTestId("disconnect")).toBeVisible();
  await audit(page, "attention", async () => { await expect(connect).toBeVisible(); });
});

test("office mail: reply all, forward, send and undo where the mailbox can send (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const sent: { action: string; input: Record<string, unknown> }[] = [];
  let loseNext = false, loseReview = false, kept: Record<string, unknown> | null = null;
  const lost: Record<string, unknown>[] = [];
  const message = { ref: "m1", subject: "Retreat", body: "Rooms are confirmed.", from: "Pat <pat@example.test>", fromName: "Pat", to: ["me@example.test", "sam@example.test"], cc: ["kim@example.test"],
    attachments: [{ ref: "f1", name: "Rooms.pdf", mimeType: "application/pdf", size: 2048 }] };
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" }, send: "available" }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Retreat", messages: [message], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: kept ? [kept] : [] } };
        case "draft": return { state: "available", data: input.draftRef === "d2" && kept ? kept : { ref: "d9", version: "v1", subject: "Re: Retreat", to: ["pat@example.test"], body: "Thank you." } };
        case "createDraft": kept = { ...(input.content as Record<string, unknown>), ref: "d2", version: "v1" }; return { state: "available", data: kept };
        case "deleteDraft": kept = null; return { state: "available", data: { deleted: true } };
        case "reviewMail": if (loseReview) { loseReview = false; return 500; } return { state: "available", data: { reviewToken: "22222222-2222-4222-8222-222222222222" } };
        case "sendMail": if (loseNext) { loseNext = false; lost.push(input); return 500; } sent.push({ action, input }); return { state: "available", data: { ref: "s1", threadRef: "t1", pending: true } };
        case "cancelSend": sent.push({ action, input }); return { state: "available", data: { draftRef: "d9" } };
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  const composer = page.getByTestId("composer"), chips = composer.getByTestId("recipient");

  // On a phone, Reply all stands in the quiet row when more than one person would get it. A forward's files follow the text, with no hole between.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("reply-row").getByTestId("reply-all")).toBeVisible();
  await page.getByTestId("forward").click();
  const toRow = () => composer.getByLabel("To", { exact: true }).locator("xpath=ancestor::div[contains(@class,'border-b')][1]");
  await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
  await expect(chips).toHaveCount(1);
  await expect(composer.getByLabel("To", { exact: true })).toBeFocused();
  expect((await toRow().boundingBox())!.height, "one recipient, one row").toBeLessThanOrEqual(57);
  const text = (await composer.getByRole("textbox", { name: "Message" }).boundingBox())!, file = (await composer.getByTestId("compose-attachment").boundingBox())!;
  expect(text.height).toBeGreaterThanOrEqual(120);
  expect(file.y - (text.y + text.height)).toBeLessThanOrEqual(24);
  await composer.getByTestId("composer-close").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click().catch(() => undefined);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();

  // Reply all leaves out the mailbox's own address.
  await page.getByTestId("reply-all").click();
  await expect.poll(() => chips.evaluateAll((all) => all.map((chip) => chip.getAttribute("data-address")))).toEqual(["pat@example.test", "sam@example.test", "kim@example.test"]);
  await composer.getByTestId("composer-close").click();

  // Forward keeps the files and needs a recipient.
  await page.getByTestId("forward").click();
  await expect(composer.locator("#mail-subject")).toHaveValue("Fwd: Retreat");
  await expect(composer.getByTestId("compose-attachment")).toContainText("Rooms.pdf");
  await composer.getByTestId("send").click();
  await expect(composer.getByTestId("composer-error")).toContainText("recipient");
  await composer.getByLabel("To", { exact: true }).fill("lee@example.test");
  await composer.getByLabel("To", { exact: true }).press("Enter");
  await composer.getByRole("button", { name: "Cc, Bcc" }).click();
  await composer.getByLabel("Bcc", { exact: true }).fill("ana@example.test,");
  await audit(page, "compose-forward", async () => { await expect(composer).toBeVisible(); }, async () => {
    // The conversation is still open after the reload (it is in the address).
    await page.getByTestId("forward").click();
    await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  // No answer the first time: the second press carries the same send id, so the mailbox delivers once (done-twice A5).
  loseNext = true;
  await composer.getByTestId("send").click();
  await expect(composer.getByTestId("composer-error")).toContainText("No answer came back");
  await composer.getByTestId("send").click();
  await expect(composer).toHaveCount(0);
  expect(sent[0].input.sendKey).toBe(lost[0]!.sendKey);
  expect(sent[0].input).toMatchObject({ content: { to: ["lee@example.test"], subject: "Fwd: Retreat", mode: "forward", messageRef: "m1", attachments: [{ sourceRef: "f1" }], sendAt: expect.any(String) } });

  // Undo takes the message back and reopens it as a draft.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(composer).toBeVisible();
  await expect(chips).toHaveAttribute("data-address", "pat@example.test");
  expect(sent.at(-1)).toEqual({ action: "cancelSend", input: { scheduledRef: "s1" } });

  // A half-typed address is never left out: a wrong one is named and nothing leaves, a right one goes with the message.
  await composer.getByTestId("composer-close").click();
  await page.getByTestId("forward").click();
  await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
  await composer.getByRole("button", { name: "Cc, Bcc" }).click();
  await composer.getByLabel("Cc", { exact: true }).fill("kim-at-example");
  await composer.getByTestId("send").click();
  await expect(composer.getByTestId("composer-error")).toContainText("kim-at-example is not a valid email address");
  expect(sent.filter((entry) => entry.action === "sendMail")).toHaveLength(1);
  await composer.getByRole("button", { name: "Remove kim-at-example" }).click();
  await composer.getByLabel("Cc", { exact: true }).fill("kim@example.test");
  await composer.getByTestId("send").click();
  await expect(composer).toHaveCount(0);
  expect(sent.at(-1)?.input).toMatchObject({ content: { to: ["lee@example.test"], cc: ["kim@example.test"] } });

  // Other words after a lost answer would be a second mail: never without asking.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(composer).toBeVisible();
  const body = composer.getByRole("textbox", { name: "Message" }), question = page.getByRole("alertdialog", { name: "This mail may already be sent. Send again?" });
  const mails = () => sent.filter((entry) => entry.action === "sendMail").length, before = mails();
  loseNext = true;
  await composer.getByTestId("send").click();
  await expect(composer.getByTestId("composer-error")).toContainText("No answer came back");
  await body.fill("Other words");
  await composer.getByTestId("send").click();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(composer).toBeVisible();
  expect(mails()).toBe(before);
  await composer.getByTestId("send").click();
  await question.getByRole("button", { name: "Send again" }).click();
  await expect(composer).toHaveCount(0);
  expect(mails()).toBe(before + 1);

  // A check that fails before the mail leaves is no reason to ask about a mail that may be sent.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(composer).toBeVisible();
  loseReview = true;
  await composer.getByTestId("send").click();
  await expect(composer.getByTestId("composer-error").or(composer.getByRole("alert")).first()).toBeVisible();
  await expect(composer).not.toContainText("No answer came back");
  await body.fill("Third words");
  await composer.getByTestId("send").click();
  await expect(composer).toHaveCount(0);

  // No answer, closed and kept as a draft: sent from the draft with the same words it keeps its key, so it goes once.
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  await page.getByTestId("forward").click();
  await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
  await body.fill("Only once");
  loseNext = true;
  await composer.getByTestId("send").click();
  await expect(composer.getByTestId("composer-error")).toContainText("No answer came back");
  await composer.getByTestId("composer-close").click();
  await expect(composer).toHaveCount(0);
  await (await folderPane(page)).getByTestId("folder-drafts").click(); await closeFolderPane(page);
  await page.getByTestId("draft-row").click();
  await expect(body).toHaveText("Only once");
  await composer.getByTestId("send").click();
  await expect(composer).toHaveCount(0);
  await expect(question).toBeHidden();
  expect(sent.at(-1)?.input.sendKey).toBe(lost.at(-1)!.sendKey);
});

test("office mail: what the write screen misses is seen and focused, names are whole, round buttons are 46px, and every width has a way back (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const message = { ref: "m1", subject: "Retreat", body: "Rooms are confirmed.", from: "Ruth Okafor <ruth.okafor@example.test>", fromName: "Ruth Okafor", to: ["me@example.test"] };
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" }, send: "available" }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Retreat", messages: [message], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        default: return 404;
      }
    },
  });
  const composer = page.getByTestId("composer"), size = async (locator: ReturnType<Page["getByTestId"]>) => (await locator.boundingBox())!;

  // Phone: 46px round buttons, the whole name in To, and each missing thing said above the bottom bar with the cursor put there.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  await expect(page.getByTestId("thread")).toBeVisible();
  for (const id of ["phone-detail-back", "star-toggle"]) expect((await size(page.getByTestId(id))).height, id).toBe(46);
  for (const id of ["read-toggle", "archive", "trash", "person-link", "thread-actions", "message-reply", "message-actions"]) expect((await size(page.getByTestId(id))).height, id).toBe(44);
  await expect(page.getByTestId("message-count")).toHaveText("1 message");
  await expect(page.getByTestId("message-details")).toContainText("to you");
  const under = (await page.getByTestId("message-details").locator("span").boundingBox())!.y - (await page.getByTestId("message-address").boundingBox())!.y;
  expect(under, "who it went to is directly under the address").toBeLessThanOrEqual(24);
  await page.getByTestId("reply").click();
  expect((await size(composer.getByTestId("send"))).height).toBe(46);
  expect((await size(composer.getByTestId("composer-close"))).width).toBe(46);
  const name = composer.getByTestId("recipient").locator("span.truncate");
  await expect(name).toHaveText("Ruth Okafor");
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), "the name is not cut").toBe(true);
  const seen = async (text: string) => {
    const error = composer.getByTestId("composer-error");
    await expect(error).toContainText(text);
    await expect(error).toBeInViewport({ ratio: 1 });
    const tools = (await composer.getByRole("toolbar").boundingBox())!, box = (await error.boundingBox())!;
    expect(box.y + box.height, "above the bottom bar").toBeLessThanOrEqual(tools.y);
  };
  await composer.getByTestId("send").click();
  await seen("Write a message");
  await expect(composer.getByRole("textbox", { name: "Message" })).toBeFocused();
  await composer.locator("#mail-subject").fill("");
  await composer.getByTestId("send").click();
  await seen("Add a subject");
  await expect(composer.locator("#mail-subject")).toBeFocused();
  await composer.getByRole("button", { name: "Remove ruth.okafor@example.test" }).click();
  // With nobody to write to, a phone's Send waits.
  await expect(composer.getByTestId("send")).toBeDisabled();
  await composer.getByLabel("To", { exact: true }).fill("lee");
  await expect(composer.getByTestId("send")).toBeEnabled();

  // Between 1024 and 1279 the list and the conversation take turns, so the conversation has a back arrow and no dead button.
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  await expect(page.getByTestId("thread")).toBeVisible();
  await expect(page.getByTestId("list-pane")).toBeHidden();
  await expect(page.getByTestId("list-collapse")).toBeHidden();
  await page.getByTestId("thread-back").click();
  await expect(page.getByTestId("list-pane")).toBeVisible();
});

test("office mail: a failed save never traps the writer, and archive and trash are offered only where Undo works (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const state = { draft: 409 as 409 | "temporarily_unavailable", undo: "temporarily_unavailable" };
  const moved: unknown[] = [];
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" } }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }, { ref: "sent", name: "Sent" }, { ref: "archive", name: "Archive" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, subject: "Retreat", messages: [{ ref: "m1", subject: "Retreat", body: "Hello", from: "Pat <pat@example.test>", to: ["me@example.test"] }], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        case "createDraft": return state.draft === 409 ? 409 : { state: state.draft };
        case "updateThread": if (input.folderRef) { moved.push(input.folderRef); if (input.folderRef === "inbox") return { state: state.undo }; } return { state: "available", data: { ref: input.threadRef } };
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  const composer = page.getByTestId("composer"), question = page.getByRole("alertdialog");
  // A conflict and a lost connection both end in the discard question, so the composer can be left.
  for (const failure of [409, "temporarily_unavailable"] as const) {
    state.draft = failure;
    await page.getByTestId("reply").first().click();
    await composer.getByRole("textbox", { name: "Message" }).fill("Kept or discarded, never stuck.");
    await composer.getByTestId("composer-close").click();
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Discard" }).click();
    await expect(composer).toHaveCount(0);
  }
  // Unsaved text follows the window across 1024px, in the shape of the size it is now.
  await page.getByTestId("reply").first().click();
  await composer.getByRole("textbox", { name: "Message" }).fill("Typed on a wide window.");
  await composer.getByLabel("To", { exact: true }).fill("lee@exa");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width < 1024 ? 844 : 900 });
    await expect(composer.getByRole("textbox", { name: "Message" })).toHaveText("Typed on a wide window.");
    // The button has no box for a moment while the layouts change places.
    const send = () => composer.getByTestId("send").boundingBox();
    if (width < 1024) await expect.poll(async () => (await send())?.y ?? 10_000).toBeLessThan(100);
    else await expect.poll(async () => (await send())?.y ?? -1).toBeGreaterThan(600);
  }
  await composer.getByTestId("composer-close").click();
  await question.getByRole("button", { name: "Discard" }).click();
  await expect(composer).toHaveCount(0);
  // Undo that the mailbox refuses is reported.
  await page.getByTestId("archive").click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Could not save that change.")).toBeVisible();
  expect(moved).toEqual(["archive", "inbox"]);
  // Sent offers neither, and Archive does not offer itself.
  await page.goto(`${mail}?folder=sent`);
  await page.getByTestId("row").first().click();
  await expect(page.getByTestId("thread")).toBeVisible();
  await expect(page.getByTestId("archive")).toHaveCount(0);
  await expect(page.getByTestId("trash")).toHaveCount(0);
  await page.goto(`${mail}?folder=archive`);
  await page.getByTestId("row").first().click();
  await expect(page.getByTestId("trash")).toBeVisible();
  await expect(page.getByTestId("archive")).toHaveCount(0);
});

test("office mail: a long name stays whole on one To row, also in a conversation you started (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const messages = [
    { ref: "m1", subject: "Choir", body: "Are you coming?", from: "me@example.test", to: ["maria.constantinescu@example.test"] },
    { ref: "m2", subject: "Choir", body: "Yes.", from: "maria.constantinescu@example.test", fromName: "Maria Constantinescu", to: ["me@example.test"] },
  ];
  await stubOffice(page, {
    get overview() { return overview(conn()); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Choir", messages, marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        default: return 404;
      }
    },
  });
  const composer = page.getByTestId("composer"), name = composer.getByTestId("recipient").locator("span.truncate");
  const row = () => composer.getByTestId("recipient").locator("xpath=ancestor::div[contains(@class,'border-b')][1]");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  // The address stands under the name, and who it went to directly under the address.
  const card = page.getByTestId("message").last();
  const gap = (await card.getByTestId("message-details").locator("span").boundingBox())!.y - (await card.getByTestId("message-address").boundingBox())!.y;
  expect(gap).toBeGreaterThanOrEqual(18);
  expect(gap).toBeLessThanOrEqual(25);
  await page.getByTestId("reply").click();
  for (const [width, height] of [[390, 844], [320, 700], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await expect(name).toHaveText("Maria Constantinescu");
    expect((await row().boundingBox())!.height, `one row at ${width}`).toBeLessThanOrEqual(57);
    if (width !== 320) expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), `whole at ${width}`).toBe(true);
  }
  // The typing box is still there for the next address.
  await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
  await expect(composer.getByTestId("recipient")).toHaveCount(2);
});

test("office mail: one recipient is one row on a phone, with Cc, Bcc beside the chip (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  await stubOffice(page, {
    get overview() { return overview(conn()); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Short", messages: [{ ref: "m1", subject: "Short", body: "Hi", from: "lee@example.test", to: ["me@example.test"] }], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        default: return 404;
      }
    },
  });
  const composer = page.getByTestId("composer"), chip = composer.getByTestId("recipient"), copies = composer.getByTestId("show-copies");
  for (const [width, height] of [[360, 800], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(mail);
    await page.getByTestId("row").first().click();
    await page.getByTestId("reply").click();
    await expect(chip).toHaveCount(1);
    const row = (await chip.locator("xpath=ancestor::div[contains(@class,'border-b')][1]").boundingBox())!;
    expect(row.height, `row at ${width}`).toBeLessThanOrEqual(57);
    const box = (await chip.boundingBox())!, toggle = (await copies.boundingBox())!;
    expect(Math.abs(box.y + box.height / 2 - (toggle.y + toggle.height / 2)), `same line at ${width}`).toBeLessThanOrEqual(6);
    if (width === 390) expect(await chip.locator("span.truncate").evaluate((el) => el.scrollWidth <= el.clientWidth), "the address is whole").toBe(true);
  }
});

test("office mail: the phone's writing and reading screens keep their bars in reach (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const body = Array.from({ length: 60 }, (_, index) => `Line ${index + 1} of the plan.`).join("\n");
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" } }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }], account: { address: "me@example.test" } } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Plan", messages: [{ ref: "m1", subject: "Plan", body, from: "Pat <pat@example.test>", to: ["me@example.test"] }], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        case "updateThread": return { state: "available", data: { ref: input.threadRef } };
        default: return 404;
      }
    },
  });
  const composer = page.getByTestId("composer"), bar = page.getByTestId("action-bar");
  for (const [width, height] of [[360, 800], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(mail);
    await page.getByTestId("row").first().click();

    // Reading down sends the bar away, scrolling up brings it back, and at the end the last row stands clear above it.
    await expect(bar).toBeInViewport({ ratio: 1 });
    const scroll = (top: number) => page.getByTestId("messages").evaluate((el, value) => el.scrollTo({ top: value }), top);
    // A real wheel first: the page's own moves do not count.
    await page.getByTestId("messages").hover();
    await page.mouse.wheel(0, 40);
    for (const top of [100, 250, 400]) await scroll(top);
    await expect(bar).not.toBeInViewport();
    await scroll(200);
    await expect(bar).toBeInViewport({ ratio: 1 });
    await scroll(100_000);
    const last = (await page.getByTestId("reply-row").boundingBox())!;
    await expect.poll(async () => { await scroll(100_000); return true; }).toBe(true);
    const under = await page.evaluate(() => { const box = document.querySelector('[data-testid="action-bar"]')!.parentElement!.getBoundingClientRect(); return box.top; });
    expect(last.y + last.height, `last row above the bar at ${width}`).toBeLessThanOrEqual(under);

    // Writing: rows of about 56px, the sending address, and the tools still in sight when the keyboard takes half the screen.
    await page.getByTestId("reply").click();
    await expect(composer.getByTestId("compose-from")).toContainText("me@example.test");
    for (const row of [composer.getByTestId("recipient").locator("xpath=ancestor::div[contains(@class,'border-b')][1]"), composer.getByTestId("compose-from"), composer.locator("#mail-subject").locator("xpath=..")]) {
      const tall = (await row.boundingBox())!.height;
      expect(tall).toBeGreaterThanOrEqual(55);
      expect(tall).toBeLessThanOrEqual(57);
    }
    await composer.getByRole("textbox", { name: "Message" }).click();
    await page.setViewportSize({ width, height: 420 });
    await expect(composer.getByRole("toolbar")).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => { const box = (await composer.getByRole("toolbar").boundingBox())!; return Math.round(420 - box.y - box.height); }).toBeLessThanOrEqual(12);
    await composer.getByTestId("composer-close").click();
  }
});

test("office mail: the phone list's two-line rows, its floating buttons and the message drawer (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const items = Array.from({ length: 20 }, (_, index) => ({ ...summary(index + 1), from: ["Pat <pat@example.test>"], unread: index === 0, starred: false, messageCount: index === 0 ? 3 : 1 }));
  const asked: Record<string, unknown>[] = [];
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" } }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox", count: 4 }, { ref: "spam", name: "Spam" }] } };
        case "threads": return { state: "available", data: { items, nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Plan", messages: [{ ref: "m1", subject: "Plan", body: "Hello", from: "Pat <pat@example.test>", to: ["me@example.test"] }], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        case "updateThread": asked.push(input); return { state: "available", data: { ref: input.threadRef } };
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(mail);
  const rows = page.getByTestId("row"), float = page.getByTestId("list-float");
  await expect(rows).toHaveCount(20);
  const tall = (await rows.first().boundingBox())!.height;
  expect(tall).toBeGreaterThanOrEqual(78);
  expect(tall).toBeLessThanOrEqual(84);

  // The star is its own target: it stars without opening.
  await rows.first().getByTestId("row-star").click();
  await expect(rows.first().getByTestId("starred-marker")).toBeVisible();
  await expect(page.getByTestId("thread-pane")).toHaveCount(0);
  expect(asked.at(-1)).toMatchObject({ starred: true });

  // Unread and search float at the bottom, step aside while reading down and never cover the last row.
  await expect(page.getByTestId("unread-pill")).toHaveText("Unread 4");
  await expect(float).toBeInViewport({ ratio: 1 });
  const wheel = async (by: number) => { for (let turn = 0; turn < 5; turn++) { await page.mouse.wheel(0, by); await page.waitForTimeout(60); } };
  await page.mouse.move(195, 400);
  await wheel(150);
  await expect(float).not.toBeInViewport();
  await wheel(-60);
  await expect(float).toBeInViewport({ ratio: 1 });
  await wheel(2000);
  const floating = await float.evaluate((el) => (el as HTMLElement).offsetTop);
  await expect.poll(async () => { const last = (await rows.last().boundingBox())!; return last.y + last.height; }).toBeLessThanOrEqual(floating);

  // The drawer on the reading screen: the subject, the rows in cards, and only what works.
  await wheel(-2000);
  await rows.first().getByText("Pat").click();
  await page.getByTestId("thread-actions").click();
  const drawer = page.getByRole("menu");
  await expect(drawer.getByRole("menuitem")).toHaveText(["Mark as unread", "Star", "Link to a person", "Move to trash", "Archive", "Move to spam"]);
  for (const item of await drawer.getByRole("menuitem").all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(52);
  await page.getByTestId("action-spam").click();
  await expect(page.getByText("Moved to spam")).toBeVisible();
  expect(asked.at(-1)).toMatchObject({ folderRef: "spam" });
});

test("office mail: pictures of the phone screens from a filled mailbox, light and dark, with a held row's drawer", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = await ministry(page, "Grace Community Church"), mail = `/workspaces/${tenant}/mail`;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(mail);
  await connectGmail(page);
  const session = await page.context().newCDPSession(page);
  const phone = async (height = 844) => { await page.setViewportSize({ width: 390, height }); await session.send("Emulation.setDeviceMetricsOverride", { width: 390, height, deviceScaleFactor: 2, mobile: false }); };
  const rows = page.getByTestId("row"), composer = page.getByTestId("composer");
  for (const scheme of ["light", "dark"] as const) {
    const shot = async (name: string) => { await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/phone-${name}-390-${scheme}.png` }); };
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await phone();
    await page.goto(mail);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await expect(rows.first()).toBeVisible();
    // No time starts with a zero.
    for (const time of await page.getByTestId("list").locator("time").allTextContents()) expect(time).not.toMatch(/^0/);
    await shot("inbox");
    // The app's title is the folder and opens the folders, then Messages, then the mailbox.
    if (await page.locator("[data-phone-header-row]").count()) {
      await page.getByTestId("phone-folder-picker").click();
      await expect(page.getByRole("dialog", { name: "Folders" }).getByTestId("account-chip")).toBeVisible();
      await shot("folder-drawer");
      await page.keyboard.press("Escape");
    }
    // A held row opens the message drawer without opening the conversation.
    await rows.first().getByTestId("row-subject").dispatchEvent("pointerdown", { pointerType: "touch", bubbles: true, clientX: 200, clientY: 200 });
    await expect(page.getByTestId("action-star")).toBeVisible();
    await shot("held-row");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("thread-pane")).toHaveCount(0);
    await page.getByTestId("phone-search-open").click();
    await expect(page.getByRole("searchbox", { name: "Search email" })).toBeFocused();
    await shot("search");
    await page.getByTestId("phone-search-back").click();
    await rows.filter({ hasText: "Youth retreat" }).click();
    await expect(page.getByTestId("thread")).toBeVisible();
    await shot("conversation");
    await page.getByTestId("message-actions").last().click();
    await expect(page.getByRole("menu")).toBeVisible();
    await shot("drawer");
    await page.keyboard.press("Escape");
    await page.getByTestId("reply-row").getByTestId("reply").click();
    await composer.getByRole("textbox", { name: "Message" }).fill("Hi Ruth,\nThank you, this looks good. I will check the list tonight.");
    await phone(500);
    await shot("writing");
    await page.goto(mail);
  }
});

test("office mail: on a computer no row holds only the list button, when writing, reading or with nothing open (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = await ministry(page, "Grace Community Church"), mail = `/workspaces/${tenant}/mail`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(mail);
  await connectGmail(page);
  const pane = page.getByTestId("thread-pane"), composer = page.getByTestId("composer"), toggle = pane.getByTestId("list-collapse");
  const middle = async (locator: ReturnType<Page["getByTestId"]>) => { const box = (await locator.boundingBox())!; return box.y + box.height / 2; };
  for (const width of [1280, 1440]) for (const scheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(mail);
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await expect(page.getByTestId("row").first()).toBeVisible();
    // With nothing open the button takes no row: it stands in the pane's top corner, at the height of the search beside it.
    if (await toggle.count()) expect((await toggle.boundingBox())!.y - (await pane.boundingBox())!.y).toBeLessThanOrEqual(24);
    await page.getByTestId("row").filter({ hasText: "Youth retreat" }).click();
    await expect(page.getByTestId("thread")).toBeVisible();
    const top = (await pane.boundingBox())!.y;
    expect((await page.getByTestId("thread-actions").boundingBox())!.y - top, "reading starts at the top").toBeLessThanOrEqual(16);
    if (width === 1440) await page.screenshot({ path: `${shots}/computer-reading-1440-${scheme}.png` });
    await page.getByTestId("compose-new").click();
    await expect(composer).toBeVisible();
    const close = composer.getByTestId("composer-close"), heading = composer.getByRole("heading", { name: "New email" });
    expect((await close.boundingBox())!.y - top, "writing starts at the top").toBeLessThanOrEqual(16);
    expect(Math.abs(await middle(close) - await middle(heading))).toBeLessThanOrEqual(4);
    if (await toggle.count()) {
      expect(Math.abs(await middle(toggle) - await middle(close)), "one line with the list button").toBeLessThanOrEqual(4);
      expect((await toggle.boundingBox())!.x + (await toggle.boundingBox())!.width).toBeLessThanOrEqual((await close.boundingBox())!.x);
    }
    // The editor arrives in its own chunk, with the toolbar.
    await expect(composer.getByRole("toolbar").getByRole("button", { name: /bold/i })).toBeVisible();
    if (width === 1440) await page.screenshot({ path: `${shots}/computer-writing-1440-${scheme}.png` });
  }
});

test("office mail: on a phone Back and reload never lose what was written (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const state = { fail: false, drafts: 0 };
  await stubOffice(page, {
    get overview() { return overview(conn()); },
    handle: (action) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "drafts": return { state: "available", data: { items: [] } };
        case "createDraft": if (state.fail) return { state: "temporarily_unavailable" }; state.drafts++; return { state: "available", data: { ref: "d1", version: "v1", subject: "", to: [], body: "Kept." } };
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(mail);
  await expect(page.getByTestId("row")).toHaveCount(1);
  const composer = page.getByTestId("composer"), write = async (words: string) => {
    await page.getByTestId("compose-new").evaluate((button) => (button as HTMLElement).click());
    await composer.getByRole("textbox", { name: "Message" }).fill(words);
  };
  // Back keeps the words as a draft and says so.
  await write("Kept.");
  await page.goBack();
  await expect(composer).toHaveCount(0);
  await expect(page.getByTestId("draft-kept")).toBeVisible();
  await expect(page.getByTestId("row")).toHaveCount(1);
  expect(state.drafts).toBe(1);
  expect(new URL(page.url()).pathname).toBe(mail);

  // A save that fails asks, and staying keeps the text.
  state.fail = true;
  await write("Not lost.");
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(composer.getByRole("textbox", { name: "Message" })).toHaveText("Not lost.");

  // Reload asks while there is unsaved text.
  const asked = page.waitForEvent("dialog");
  void page.evaluate(() => window.location.reload());
  const prompt = await asked;
  expect(prompt.type()).toBe("beforeunload");
  await prompt.dismiss();
  await expect(composer.getByRole("textbox", { name: "Message" })).toHaveText("Not lost.");
});

test("office mail: every row of the held row's and the conversation's drawer does what it says (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Ruth Okafor", email: "ruth.okafor@example.test" } })).ok()).toBe(true);
  const asked: { action: string; input: Record<string, unknown> }[] = [];
  let contactId: string | null = null;
  const linked = (ref: string) => ({ ...marker(ref), contactId });
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" } }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }, { ref: "archive", name: "Archive" }, { ref: "spam", name: "Spam" }] } };
        case "threads": return { state: "available", data: { items: [{ ...summary(1), from: ["Pat <pat@example.test>"], marker: linked("t1"), unread: false, starred: false }], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Plan", messages: [{ ref: "m1", subject: "Plan", body: "Hello", from: "Pat <pat@example.test>", to: ["me@example.test", "sam@example.test"] }], marker: linked("t1") } };
        case "drafts": return { state: "available", data: { items: [] } };
        case "updateThread": asked.push({ action, input }); return { state: "available", data: { ref: input.threadRef } };
        case "marker": contactId = (input.contactId as string | null) ?? null; asked.push({ action, input }); return { state: "available", data: linked("t1") };
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(mail);
  const hold = async () => {
    // Right after a page load the row may not listen yet, so the press is repeated until the menu is there.
    await expect(async () => {
      await page.getByTestId("row").first().getByTestId("row-subject").dispatchEvent("pointerdown", { pointerType: "touch", bubbles: true, clientX: 200, clientY: 200 });
      await expect(page.getByRole("menu")).toBeVisible({ timeout: 2_000 });
    }).toPass();
  };
  const last = () => asked.at(-1)!.input;
  const link = async () => {
    await page.getByTestId("action-link").click();
    await page.getByRole("option", { name: "Ruth Okafor" }).click();
    await expect.poll(() => contactId).not.toBeNull();
  };
  const walk = async (open: () => Promise<void>, leaves: boolean) => {
    await open(); await page.getByTestId("action-read").click();
    await expect.poll(() => last()?.unread).toBe(true);
    await open(); await page.getByTestId("action-star").click();
    await expect.poll(() => last()?.starred).toBe(true);
    await open(); await link();
    await open(); await page.getByTestId("action-unlink").click();
    await expect.poll(() => contactId).toBeNull();
    for (const [row, folderRef] of [["action-archive", "archive"], ["action-trash", "trash"], ["action-spam", "spam"]] as const) {
      await page.goto(mail);
      await expect(page.getByTestId("row")).toHaveCount(1);
      if (leaves) await page.getByTestId("row").first().getByTestId("row-subject").click();
      await open(); await page.getByTestId(row).click();
      await expect.poll(() => last()?.folderRef).toBe(folderRef);
      // From the conversation, moving it also closes it.
      await expect(page.getByTestId("thread-pane")).toHaveCount(0);
    }
  };
  await walk(hold, false);
  await page.goto(mail);
  await page.getByTestId("row").first().getByTestId("row-subject").click();
  const bar = async () => { await page.getByTestId("thread-actions").click(); await expect(page.getByRole("menu")).toBeVisible(); };
  await walk(bar, true);

  // A message's own menu also answers it.
  await page.goto(mail);
  await page.getByTestId("row").first().getByTestId("row-subject").click();
  await page.getByTestId("message-actions").click();
  await page.getByRole("menuitem", { name: "Reply all" }).click();
  await expect(page.getByTestId("composer").getByTestId("recipient")).toHaveCount(2);
  await page.getByTestId("composer-close").click();
  await page.getByTestId("message-actions").click();
  await page.getByRole("menuitem", { name: "Forward" }).click();
  await expect(page.locator("#mail-subject")).toHaveValue("Fwd: Plan");
});

test("office mail: the reply row is never half under the floating bar, and Back closes the search (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  const messages = [1, 2, 3].map((n) => ({ ref: `m${n}`, subject: "Plan", body: `Message ${n}.\n\n` + "Rooms are confirmed for the weekend.\n".repeat(6), from: "Pat <pat@example.test>", to: ["me@example.test", "sam@example.test"] }));
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" } }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Plan", messages, marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: [] } };
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(mail);
  await page.getByTestId("row").first().click();
  await expect(page.getByTestId("reply-row")).toHaveCount(1);
  const overlapping = () => page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('[data-testid="reply-row"]')!, bar = document.querySelector('[data-testid="action-bar"]')!;
    const a = row.getBoundingClientRect(), b = bar.getBoundingClientRect();
    return Number(getComputedStyle(row).opacity) > 0 && a.bottom > b.top && a.top < b.bottom;
  });
  const scroller = page.getByTestId("messages");
  const end = await scroller.evaluate((el) => el.scrollHeight - el.clientHeight);
  for (let top = 0; top <= end + 30; top += 30) {
    await scroller.evaluate((el, value) => el.scrollTo({ top: value }), top);
    await expect.poll(overlapping, `at ${top}`).toBe(false);
  }
  // At the end the row stands clear, above the bar.
  await expect.poll(() => page.getByTestId("reply-row").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

  await page.getByTestId("phone-detail-back").click();
  await page.getByTestId("phone-search-open").click();
  const search = page.getByRole("searchbox", { name: "Search email" });
  await search.fill("plan");
  await page.goBack();
  await expect(search).toHaveCount(0);
  await expect(page.getByTestId("phone-search-open")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(mail);
});

test("office mail: after no answer only the very same mail keeps its key; anything else is asked about (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach"), mail = `/workspaces/${tenant}/mail`;
  // The mailbox as the real one behaves: one key is one mail, and the same key with other content is refused.
  const taken = new Map<string, string>(), asked: string[] = [];
  let loseNext = false, refuseNext = false, kept: Record<string, unknown> | null = null;
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: { ...caps, updateThread: "available" }, send: "available" }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Retreat", messages: [{ ref: "m1", subject: "Retreat", body: "Rooms.", from: "Pat <pat@example.test>", to: ["me@example.test"] }], marker: marker(String(input.threadRef)) } };
        case "drafts": return { state: "available", data: { items: kept ? [kept] : [] } };
        case "draft": return { state: "available", data: kept };
        case "createDraft": kept = { ...(input.content as Record<string, unknown>), ref: "d2", version: "v1" }; return { state: "available", data: kept };
        case "deleteDraft": kept = null; return { state: "available", data: { deleted: true } };
        case "reviewMail": return { state: "available", data: { reviewToken: "22222222-2222-4222-8222-222222222222" } };
        case "sendMail": {
          const key = String(input.sendKey), written = JSON.stringify({ ...(input.content as Record<string, unknown>), sendAt: undefined });
          asked.push(key);
          if (refuseNext) { refuseNext = false; return 409; }
          if (taken.has(key) && taken.get(key) !== written) return 409;
          taken.set(key, written);
          if (loseNext) { loseNext = false; return 500; }
          return { state: "available", data: { ref: "s1", threadRef: "t1", pending: true } };
        }
        default: return 404;
      }
    },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  const composer = page.getByTestId("composer"), body = composer.getByRole("textbox", { name: "Message" }), send = composer.getByTestId("send");
  const question = page.getByRole("alertdialog", { name: "This mail may already be sent. Send again?" });
  const write = async (words: string) => {
    await page.goto(mail);
    await page.getByTestId("row").first().click();
    await page.getByTestId("forward").click();
    await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
    await body.fill(words);
  };
  const lose = async () => { loseNext = true; await send.click(); await expect(composer.getByTestId("composer-error")).toContainText("No answer came back"); };
  const sendAgain = async () => {
    await send.click();
    await question.getByRole("button", { name: "Send again" }).click();
    await expect(composer).toHaveCount(0);
    expect(asked.at(-1), "a new mail has its own key").not.toBe(asked.at(-2));
  };

  // The same words, now bold.
  await write("Same words");
  await lose();
  await body.press("ControlOrMeta+a");
  await body.press("ControlOrMeta+b");
  await expect(body.locator("strong")).toHaveText("Same words");
  await sendAgain();

  // One file swapped for another, so that the count stays.
  await write("With a file");
  const attach = (name: string) => composer.getByTestId("attach-input").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(name) });
  await attach("wrong.txt");
  await expect(composer.getByTestId("compose-attachment")).toContainText("wrong.txt");
  await lose();
  await composer.getByRole("button", { name: "Remove wrong.txt" }).click();
  await attach("right.txt");
  await expect(composer.getByTestId("compose-attachment")).toContainText("right.txt");
  await sendAgain();

  // A draft opened again, which the mailbox refuses under the old key: dropped and asked about, never sent for ever.
  await write("Kept as a draft");
  await lose();
  await composer.getByTestId("composer-close").click();
  await expect(composer).toHaveCount(0);
  await (await folderPane(page)).getByTestId("folder-drafts").click(); await closeFolderPane(page);
  await page.getByTestId("draft-row").click();
  await expect(body).toHaveText("Kept as a draft");
  refuseNext = true;
  await sendAgain();
});

// A dead connection: the request neither fails nor answers. The clock is moved past the limit.
test("office mail: a send that gets no answer ends with a message (stubbed mailbox)", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = await ministry(page, "Hope Outreach");
  await page.clock.install();
  await stubOffice(page, {
    get overview() { return overview({ ...conn(), capabilities: caps, send: "available" }); },
    handle: (action, input) => {
      switch (action) {
        case "folders": return { state: "available", data: { items: [{ ref: "inbox", name: "Inbox" }] } };
        case "threads": return { state: "available", data: { items: [summary(1)], nextCursor: null } };
        case "thread": return { state: "available", data: { ref: input.threadRef, self: "me@example.test", subject: "Retreat", messages: [{ ref: "m1", subject: "Retreat", body: "Rooms.", from: "Pat <pat@example.test>", to: ["me@example.test"] }], marker: marker(String(input.threadRef)) } };
        case "reviewMail": return { state: "available", data: { reviewToken: "22222222-2222-4222-8222-222222222222" } };
        default: return 404;
      }
    },
  });
  let asked = 0;
  await page.route(/\/api\/workspaces\/[^/]+\/office$/, (route) => {
    if (route.request().method() === "POST" && (route.request().postDataJSON() as { action: string }).action === "sendMail") { asked++; return; }
    return route.fallback();
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/workspaces/${tenant}/mail`);
  await page.getByTestId("row").first().click();
  await page.getByTestId("forward").click();
  const composer = page.getByTestId("composer");
  await composer.getByLabel("To", { exact: true }).fill("lee@example.test,");
  await composer.getByRole("textbox", { name: "Message" }).fill("Synthetic words");
  await composer.getByTestId("send").click();
  await expect.poll(() => asked).toBe(1);
  await page.clock.fastForward(91_000);
  await expect(composer.getByTestId("composer-error")).toContainText("No answer came back");
  await expect(composer.getByTestId("send")).toBeEnabled();
});
