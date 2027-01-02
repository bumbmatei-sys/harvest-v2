import { mkdir, readFile } from "node:fs/promises";
import { deflateSync, crc32 } from "node:zlib";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { pickDay } from "./helpers/date-field";

// The dev server compiles each route on first use, so assertions wait longer than the default 5 seconds.
const expect = baseExpect.configure({ timeout: 20_000 });

// New project on one page (drawing ministry-tools/ad-project): a type, then name and cover with a row for each part -> create -> activate, autosave and
// version conflicts, roles, axe at three widths in both schemes.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const evidence = "docs/screenshots/campaign-wizard";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function shoot(page: Page, name: string) {
  // Playwright marks the page while it takes a picture; do it only once React has taken over a server-rendered wizard, so the marks cannot cause a hydration mismatch.
  await page.waitForFunction(() => { const button = document.querySelector("[data-project-create]"); return !button || Object.keys(button).some((key) => key.startsWith("__reactProps")); });
  await settleForAxe(page);
  await page.screenshot({ path: `${evidence}/${name}.png`, fullPage: true });
}
async function expectAccessible(page: Page) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
/** Opens a part's drawer from its row. */
async function openRow(page: Page, id: string) {
  await hydrated(page);
  // The open part is kept in the address, so after a reload its drawer opens by itself and the row is behind it.
  if (new URL(page.url()).searchParams.get("step") !== id) await page.locator(`[data-project-row="${id}"]`).click();
  await expect(page.locator(`[data-project-drawer="${id}"]`)).toBeVisible();
}
async function closeDrawer(page: Page) {
  await page.locator("[data-project-drawer] [data-project-done]").click();
  await expect(page.locator("[data-project-drawer]")).toHaveCount(0);
}
const row = (page: Page, id: string) => page.locator(`[data-project-row="${id}"]`);
const projectName = (page: Page) => page.getByRole("textbox", { name: "Project Name" });
/** A name for a signed-in person, as onboarding would set it. */
async function rename(page: Page, name: string) { expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).status()).toBe(200); }
/** Runs an edit and waits for the autosave it triggers to be accepted. */
async function autosaved(page: Page, edit: () => Promise<void>) {
  const patch = page.waitForResponse((response) => response.request().method() === "PATCH" && /\/campaigns\/drafts\//.test(response.url()));
  await edit();
  expect((await patch).status()).toBe(200);
  await expect(page.locator('[data-save-state="saved"]').filter({ visible: true })).toBeVisible();
}
async function user(browser: Browser, owner: Page, tenant: string, role: "admin" | "member" | "viewer") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role } })).status()).toBe(200);
  return { page, email, context };
}
/** The dev server renders first and hydrates after: typing before React attaches would be lost, which a person cannot do. */
async function hydrated(page: Page) {
  await page.waitForFunction(() => { const button = document.querySelector("[data-project-create]"); return !!button && Object.keys(button).some((key) => key.startsWith("__reactProps")); });
}
/** A small real PNG (gradient), so the picture decodes in the browser. */
function png(width = 320, height = 180) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const at = y * (width * 3 + 1) + 1 + x * 3; raw[at] = x * 255 / width; raw[at + 1] = y * 255 / height; raw[at + 2] = 150; }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length); return out;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("create a draft, fill the parts with autosave, resume it, and activate a campaign", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`;

  // Start: New project on the list; picking a type begins a draft and opens its page.
  await page.goto(root);
  // On the computer Drafts is in Filters (founder, point 56.2), and it leads to the Drafts page.
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Drafts", exact: true }).click();
  await expect(page).toHaveURL(/\/campaigns\/drafts$/);
  await page.goBack();
  await page.getByRole("link", { name: "New project", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New project", level: 1 })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(8);
  await expect(page.getByRole("heading", { name: "What are you planning?", level: 2 })).toBeVisible();
  await shoot(page, "start-type");
  await page.getByRole("radio", { name: /Local outreach/ }).click();
  await expect(page).toHaveURL(/\/campaigns\/drafts\/[0-9a-f-]{36}$/);
  const draftUrl = page.url();
  await expect(page.locator('[data-save-state="saved"]').filter({ visible: true })).toBeVisible();
  for (const id of ["type", "basics", "place", "leaders", "tools", "starters", "budget", "connect"]) await expect(row(page, id)).toBeVisible();
  await expect(row(page, "type")).toContainText("Local outreach");

  // The type can still be changed; it says the template loads again.
  await openRow(page, "type");
  await expect(page.getByRole("radio", { name: /Local outreach/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("A new type brings its own tasks, tools and team. What you wrote stays.")).toBeVisible();
  await shoot(page, "row-type");
  await closeDrawer(page);

  // The name is required (nothing is sent while empty), then autosaves.
  await projectName(page).fill("");
  await projectName(page).blur();
  await expect(page.getByText("Required", { exact: true })).toBeVisible();
  await autosaved(page, async () => { await projectName(page).fill("Synthetic Bangkok Outreach 2027"); });
  await openRow(page, "basics");
  await autosaved(page, async () => { await page.getByLabel("In one sentence").fill("Serve the city together."); });
  await shoot(page, "row-about");
  await closeDrawer(page);

  // Where and when: an end date before the start is refused client-side and nothing is sent.
  await openRow(page, "place");
  // The drawer starts with one place and the person's own time zone.
  await expect(page.getByRole("radio", { name: "One place" })).toBeChecked();
  await expect(page.getByLabel("Time zone")).not.toHaveValue("");
  await page.getByLabel("Country").selectOption("Thailand");
  await page.getByLabel("City or region").fill("Bangkok");
  const startDay = page.getByRole("button", { name: "Starts" }), endDay = page.getByRole("button", { name: "Ends" });
  await pickDay(startDay, "2027-03-01");
  // With nothing chosen yet the end's calendar opens on the start's month.
  await endDay.click();
  await page.locator('[data-slot="popover-content"] [role="gridcell"]:not([data-outside])').getByRole("button").filter({ hasText: /^2$/ }).click();
  await expect(endDay).toHaveAttribute("data-date-field", "2027-03-02");
  // The calendar offers no end before the start; a later start can still overtake the end, and that is refused.
  await pickDay(startDay, "2027-03-09");
  await expect(page.getByText("End date is before the start date")).toBeVisible();
  await expect(page.locator('[data-save-state="invalid"]').filter({ visible: true })).toBeVisible();
  await pickDay(startDay, "2027-03-01");
  await autosaved(page, async () => { await pickDay(endDay, "2027-03-05"); });
  await autosaved(page, async () => { await page.getByLabel("Time zone").selectOption("Asia/Bangkok"); });
  await shoot(page, "row-where-when");
  await closeDrawer(page);
  await expect(row(page, "place")).toContainText("Bangkok, Mar 1 – Mar 5");
  await shoot(page, "page-filled");

  // Resume: closing and reopening restores every answer.
  await page.goto(draftUrl);
  await hydrated(page);
  await expect(projectName(page)).toHaveValue("Synthetic Bangkok Outreach 2027");
  await openRow(page, "place");
  await expect(page.getByLabel("Country")).toHaveValue("Thailand");
  await expect(page.getByLabel("Time zone")).toHaveValue("Asia/Bangkok");
  await closeDrawer(page);
  await page.goto(`${root}/drafts`);
  await expect(page.getByRole("link", { name: /Synthetic Bangkok Outreach 2027/ })).toBeVisible();
  const stored = await (await page.request.get(`/api${root}/drafts/${draftUrl.split("/drafts/")[1]}`)).json();
  expect(stored).toMatchObject({ name: "Synthetic Bangkok Outreach 2027", structure: "single", timeZone: "Asia/Bangkok", status: "draft", campaignId: null });

  // Activate: owners and admins; state only, with a clear note that nothing is published.
  const created = await page.request.post(`/api${root}`, { headers: { origin, "Idempotency-Key": "activate-1" }, data: { name: "Ready campaign", type: "conference", country: "Chile", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" } });
  const campaignId = (await created.json()).id as string;
  await page.goto(`${root}/${campaignId}`);
  await expect(page.getByText("Nothing is published yet.", { exact: true })).toBeVisible();
  await shoot(page, "campaign-activate");
  await page.getByRole("button", { name: "Activate", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Nothing is published or sent.");
  await shoot(page, "activate-confirm");
  await page.getByRole("alertdialog").getByRole("button", { name: "Activate", exact: true }).click();
  await expect(page.getByText("Project is now active.")).toBeVisible();
  expect((await (await page.request.get(`/api${root}/${campaignId}`)).json()).status).toBe("active");
  expect(((await (await page.request.get(`/api${root}/${campaignId}/connect/links`)).json()).links ?? [])).toHaveLength(0);
  await page.getByRole("button", { name: "Return to draft" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Return to draft" }).click();
  await expect(page.getByText("Project is back in draft.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a change made elsewhere shows a clear reload message and nothing is overwritten", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Conflict Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/campaigns/drafts`;
  const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "conflict-1" }, data: { type: "conference" } })).json();
  await page.goto(`/workspaces/${tenant}/campaigns/drafts/${draft.id}`);
  await hydrated(page);
  await autosaved(page, async () => { await projectName(page).fill("First name"); });
  // Another tab or device saves the same draft: the version moves on.
  const other = await page.request.get(`${api}/${draft.id}`).then((response) => response.json());
  expect((await page.request.patch(`${api}/${draft.id}`, { headers: { origin }, data: { version: other.version, step: "basics", data: { name: "Changed in another tab" } } })).status()).toBe(200);
  await projectName(page).fill("My stale edit");
  const refused = page.waitForResponse((response) => response.request().method() === "PATCH" && response.status() === 409);
  await refused;
  await expect(page.getByRole("alert").filter({ hasText: "This draft changed somewhere else" })).toBeVisible();
  await expect(page.locator('[data-save-state="conflict"]').filter({ visible: true })).toBeVisible();
  await expect(projectName(page)).toBeDisabled();
  await shoot(page, "conflict");
  await expectAccessible(page);
  expect((await (await page.request.get(`${api}/${draft.id}`)).json()).name).toBe("Changed in another tab");
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await hydrated(page);
  await expect(projectName(page)).toHaveValue("Changed in another tab");
  await expect(projectName(page)).toBeEnabled();
});

test("roles: anyone who can write edits any open draft, owners and admins and the creator discard, viewers see none", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Roles Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const admin = await user(browser, page, tenant, "admin"), member = await user(browser, page, tenant, "member"), viewer = await user(browser, page, tenant, "viewer"), member2 = await user(browser, page, tenant, "member");
  try {
    // A member starts a draft through the screens.
    await member.page.goto(`${root}/new`);
    await member.page.getByRole("radio", { name: /Mission trip/ }).click();
    await expect(member.page).toHaveURL(/\/campaigns\/drafts\/[0-9a-f-]{36}$/);
    const draftUrl = member.page.url(), draftId = draftUrl.split("/drafts/")[1];
    await autosaved(member.page, async () => { await projectName(member.page).fill("Member mission trip"); });

    // Every open draft is listed for everyone who can write; a viewer sees none and cannot start one.
    await member.page.goto(`${root}/drafts`);
    await expect(member.page.getByRole("heading", { name: "Project drafts", level: 1 })).toBeVisible();
    await expect(member.page.getByText("Every draft in this ministry")).toBeVisible();
    await expect(member.page.getByRole("link", { name: /Member mission trip/ })).toContainText("Started by You");
    await member2.page.goto(`${root}/drafts`);
    await expect(member2.page.getByRole("link", { name: /Member mission trip/ })).toContainText("Started by A ministry member");
    expect((await member2.page.request.get(`${api}/${draftId}`)).status()).toBe(200);
    await viewer.page.goto(`${root}/drafts`);
    await expect(viewer.page.getByRole("heading", { name: "No drafts", level: 2 })).toBeVisible();
    await expect(viewer.page.getByRole("link", { name: "New project" })).toHaveCount(0);
    expect((await viewer.page.request.get(`${api}/${draftId}`)).status()).toBe(404);
    expect((await viewer.page.request.post(api, { headers: { origin, "Idempotency-Key": "viewer-1" }, data: { type: "conference" } })).status()).toBe(403);
    expect((await viewer.page.request.patch(`${api}/${draftId}`, { headers: { origin }, data: { version: 2, step: "basics", data: { name: "Viewer" } } })).status()).toBe(403);
    await viewer.page.goto(`${root}/new`);
    await expect(viewer.page.getByRole("radio")).toHaveCount(0);
    await viewer.page.goto(root);
    await expect(viewer.page.getByRole("link", { name: "New project" })).toHaveCount(0);

    // A colleague opens it and edits it: the page is not read-only, and the change is saved under the same draft.
    await member2.page.getByRole("link", { name: /Member mission trip/ }).click();
    await hydrated(member2.page);
    await expect(projectName(member2.page)).toBeEnabled();
    await expect(projectName(member2.page)).toHaveValue("Member mission trip");
    await expect(member2.page.getByText(/can edit this draft/)).toHaveCount(0);
    await autosaved(member2.page, async () => { await projectName(member2.page).fill("Edited by a colleague"); });
    await shoot(member2.page, "shared-draft-colleague");
    const stored = await (await member.page.request.get(`${api}/${draftId}`)).json();
    expect(stored).toMatchObject({ name: "Edited by a colleague", status: "draft" });
    // Two people saving from the same version: the second is refused with a 409 and nothing is overwritten.
    expect((await admin.page.request.patch(`${api}/${draftId}`, { headers: { origin }, data: { version: stored.version, step: "basics", data: { name: "Edited by an admin" } } })).status()).toBe(200);
    expect((await admin.page.request.patch(`${api}/${draftId}`, { headers: { origin }, data: { version: stored.version, step: "basics", data: { name: "Stale" } } })).status()).toBe(409);

    // A second draft by the member is discarded by the admin from the list, after a confirm.
    expect((await member.page.request.post(api, { headers: { origin, "Idempotency-Key": "second-draft" }, data: { type: "conference" } })).status()).toBe(201);
    await admin.page.goto(`${root}/drafts`);
    const drafts = admin.page.getByRole("list", { name: "Project drafts" }).getByRole("listitem");
    await expect(drafts).toHaveCount(2);
    await shoot(admin.page, "drafts-admin");
    await admin.page.getByRole("button", { name: /Discard: Untitled project/ }).click();
    await expect(admin.page.getByRole("alertdialog")).toContainText("Discard this draft?");
    await admin.page.getByRole("alertdialog").getByRole("button", { name: "Keep draft" }).click();
    await expect(drafts).toHaveCount(2);
    await admin.page.getByRole("button", { name: /Discard: Untitled project/ }).click();
    await admin.page.getByRole("alertdialog").getByRole("button", { name: "Discard draft" }).click();
    await expect(admin.page.getByText("Draft discarded.")).toBeVisible();
    await expect(drafts).toHaveCount(1);
    // A plain member who did not start a draft can edit it but not discard it: no Discard button, and the server refuses.
    await member2.page.goto(`${root}/drafts`);
    await expect(member2.page.getByRole("button", { name: /^Discard/ })).toHaveCount(0);
    expect((await member2.page.request.post(`${api}/${draftId}/discard`, { headers: { origin }, data: { version: 99 } })).status()).toBe(403);

    // Activate is for owners and admins only: the member who finished a campaign does not see it.
    const finished = await member.page.request.post(`/api${root}`, { headers: { origin, "Idempotency-Key": "plain-campaign" }, data: { name: "Plain", type: "conference", country: "Chile", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" } });
    const campaignId = (await finished.json()).id as string;
    await member.page.goto(`${root}/${campaignId}`);
    await expect(member.page.getByRole("heading", { name: "Plain", level: 1 })).toBeVisible();
    await expect(member.page.getByRole("button", { name: "Activate" })).toHaveCount(0);
    expect((await member.page.request.post(`/api${root}/${campaignId}/status`, { headers: { origin }, data: { status: "active" } })).status()).toBe(403);
    await admin.page.goto(`${root}/${campaignId}`);
    await expect(admin.page.getByRole("button", { name: "Activate", exact: true })).toBeVisible();
    // A campaign without its place and dates cannot be activated; the message says what to add.
    const bare = await (await member.page.request.post(`/api${root}`, { headers: { origin, "Idempotency-Key": "bare-campaign" }, data: { name: "Bare", type: "custom_project" } })).json();
    await admin.page.goto(`${root}/${bare.id}`);
    await admin.page.getByRole("button", { name: "Activate", exact: true }).click();
    await admin.page.getByRole("alertdialog").getByRole("button", { name: "Activate", exact: true }).click();
    await expect(admin.page.getByRole("alert").filter({ hasText: "Add the place, dates and time zone before activating." })).toBeVisible();
  } finally {
    for (const person of [admin, member, member2, viewer]) await person.context.close();
  }
});

test("axe: the wizard and the drafts list at 360, 768 and 1280 in light and dark", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Axe Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "axe-1" }, data: { type: "evangelistic_crusade" } })).json();
  expect((await page.request.patch(`${api}/${draft.id}`, { headers: { origin }, data: { version: draft.version, step: "basics", data: { name: "Axe check campaign", mission: "Testing" } } })).status()).toBe(200);
  await page.goto(`${root}/drafts/${draft.id}`);
  await hydrated(page);
  await expectAccessible(page);
  // The page and its densest drawer at each width and scheme, and the list.
  const sizes = [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto(`${root}/drafts/${draft.id}`);
      await hydrated(page);
      await expectAccessible(page);
      await shoot(page, `page-${label}-${scheme}`);
      if (width < 1024) expect(await page.locator("[data-project-page]").locator("a:visible, button:visible").evaluateAll((all) => all.filter((item) => item.getBoundingClientRect().height < 44).map((item) => item.outerHTML.slice(0, 120)))).toEqual([]);
      for (const id of ["place", "basics", "type"]) {
        await openRow(page, id);
        await expectAccessible(page);
        await shoot(page, `drawer-${id}-${label}-${scheme}`);
        await closeDrawer(page);
      }
      await page.goto(`${root}/drafts`);
      await expect(page.getByRole("heading", { name: "Project drafts", level: 1 })).toBeVisible();
      await expectAccessible(page);
      await shoot(page, `drafts-${label}-${scheme}`);
      // 44px targets on the controls a thumb meets.
      if (width < 768) for (const target of [page.getByRole("link", { name: "New project" }), page.locator("[data-draft-more]")]) {
        const box = await target.first().boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    }
  }
});

test("cover: the optional image or logo behind the Change button uploads, shows, is replaced and removed, and goes to the campaign on Finish", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Cover Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "cover-1" }, data: { type: "conference" } })).json();
  await page.goto(`${root}/drafts/${draft.id}`);
  await hydrated(page);
  await autosaved(page, async () => { await projectName(page).fill("Cover campaign"); });
  const openCover = async () => { await hydrated(page); await page.locator("[data-project-cover]").click(); await expect(page.locator('[data-project-drawer="cover"]')).toBeVisible(); };
  await openCover();
  await expect(page.getByText("Project Cover Image or Logo (optional)")).toBeVisible();
  const picked = page.waitForResponse((response) => response.request().method() === "PUT" && /\/cover$/.test(response.url()));
  await page.getByTestId("cover-input").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png() });
  expect((await picked).status()).toBe(200);
  await expect(page.getByTestId("cover-image")).toBeVisible();
  await expect.poll(() => page.getByTestId("cover-image").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  const withCover = await (await page.request.get(`${api}/${draft.id}`)).json();
  expect(withCover.coverFileId).toEqual(expect.any(String));
  expect((await page.request.get(`${api}/${draft.id}/cover`)).status()).toBe(200);
  await shoot(page, "step-2-cover");
  await expectAccessible(page);
  // Phone width in the dark scheme: no sideways scroll, no violations, 44px targets on the cover buttons.
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByTestId("cover-image")).toBeVisible();
  await expectAccessible(page);
  for (const name of ["Replace", "Remove"]) expect((await page.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shoot(page, "step-2-cover-phone-dark");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  // While a picture is uploading the drawer cannot be closed from under it, so the page is never left waiting.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/cover$/, async (route) => { if (route.request().method() === "PUT") await held; await route.continue(); });
  await page.getByTestId("cover-input").setInputFiles({ name: "slow.png", mimeType: "image/png", buffer: png(260, 150) });
  await expect(page.locator("[data-project-drawer] [data-project-done]")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-project-drawer="cover"]')).toBeVisible();
  const slow = page.waitForResponse((response) => response.request().method() === "PUT" && /\/cover$/.test(response.url()));
  release();
  expect((await slow).status()).toBe(200);
  await expect(page.locator("[data-project-drawer] [data-project-done]")).toBeEnabled();
  await page.unroute(/\/cover$/);
  // Autosave carries on with the version the cover moved on to: no false "changed elsewhere".
  await closeDrawer(page);
  await openRow(page, "basics");
  await autosaved(page, async () => { await page.getByLabel("In one sentence").fill("Reach the city."); });
  await expect(page.locator('[data-save-state="conflict"]').filter({ visible: true })).toHaveCount(0);
  await closeDrawer(page);
  await openCover();
  // Replace, then remove.
  const replaced = page.waitForResponse((response) => response.request().method() === "PUT" && /\/cover$/.test(response.url()));
  await page.getByTestId("cover-input").setInputFiles({ name: "logo2.png", mimeType: "image/png", buffer: png(200, 120) });
  expect((await replaced).status()).toBe(200);
  expect((await (await page.request.get(`${api}/${draft.id}`)).json()).coverFileId).not.toBe(withCover.coverFileId);
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByTestId("cover-image")).toHaveCount(0);
  expect((await (await page.request.get(`${api}/${draft.id}`)).json()).coverFileId).toBeNull();
  // Choose it again, fill the place, and finish through the API: the campaign takes the cover.
  const again = page.waitForResponse((response) => response.request().method() === "PUT" && /\/cover$/.test(response.url()));
  await page.getByTestId("cover-input").setInputFiles({ name: "logo3.png", mimeType: "image/png", buffer: png(240, 135) });
  expect((await again).status()).toBe(200);
  const current = await (await page.request.get(`${api}/${draft.id}`)).json();
  const placed = await page.request.patch(`${api}/${draft.id}`, { headers: { origin }, data: { version: current.version, step: "place", data: { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" } } });
  expect(placed.status()).toBe(200);
  const done = await page.request.post(`${api}/${draft.id}/finish`, { headers: { origin }, data: { version: (await placed.json()).version } });
  expect(done.status()).toBe(200);
  const campaignId = (await done.json()).campaignId as string;
  expect((await page.request.get(`/api${root}/${campaignId}/cover`)).status()).toBe(200);
  expect((await (await page.request.get(`/api${root}/${campaignId}`)).json()).coverFileId).toBe(current.coverFileId);
  // The campaign page shows the cover above the title.
  await page.goto(`${root}/${campaignId}`);
  await expect(page.locator('[data-slot="campaign-cover"] img')).toBeVisible();
  expect(await page.locator('[data-slot="campaign-cover"] img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await shoot(page, "campaign-cover");
  expect(errors).toEqual([]);
});

test("teams and tools: invitations by member and by email are pending until accepted, then tools are chosen", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Teams Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const member = await user(browser, page, tenant, "member");
  const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), guest = await guestContext.newPage();
  const guestEmail = await signIn(guest);
  await rename(member.page, "Synthetic Member");
  const links = async () => (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.campaign-invitations`, "utf8").catch(() => "")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string; url: string; kind: string });
  try {
    const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "teams-1" }, data: { type: "evangelistic_crusade" } })).json();
    let current = draft;
    for (const [step, data] of [["basics", { name: "Teams campaign", description: null, mission: null }], ["place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" }]] as const) {
      current = await (await page.request.patch(`${api}/${draft.id}`, { headers: { origin }, data: { version: current.version, step, data } })).json();
    }
    await page.goto(`${root}/drafts/${draft.id}`);
    await openRow(page, "leaders");
    await expect(page.locator("[data-team-owner]")).toContainText("Leads this project");
    await expect(page.locator("[data-department]")).toHaveCount(13); // the 13 departments of an Evangelistic crusade
    // Names, never email addresses.
    await expect(page.locator("[data-project-drawer]")).not.toContainText("@");
    await shoot(page, "step-4-teams");
    await expectAccessible(page);

    // Invite a ministry member as the Volunteers leader, and an email address as a team member. Both live behind the leader's row.
    const volunteers = page.getByRole("region", { name: "Volunteers" });
    await volunteers.getByRole("button", { name: "Choose a leader for Volunteers" }).click();
    const dialog = page.locator('[data-department-people="volunteers"]');
    await expect(dialog.getByText("Invitations are recorded; nothing is sent yet.")).toBeVisible();
    await expect(dialog.getByLabel("Role")).toHaveValue("leader");
    await dialog.getByLabel("Ministry member").selectOption({ label: "Synthetic Member" });
    await dialog.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(dialog.getByText("Synthetic Member", { exact: true }).first()).toBeVisible();
    await expect(dialog.locator('[data-invitation="pending"]')).toHaveCount(1);
    await expect(dialog.getByLabel("Role")).toHaveValue("member");
    await dialog.getByLabel("Email address").fill(guestEmail.toUpperCase());
    await dialog.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(dialog.locator('[data-invitation="pending"]')).toHaveCount(2);
    await expect(dialog.getByText(/^Pending until /).first()).toBeVisible();
    // Someone invited by address shows as Invited, never the address.
    await expect(dialog.locator("ul")).not.toContainText("@");
    await settleForAxe(page);
    await dialog.screenshot({ path: `${evidence}/step-4-teams-pending.png` });
    await expectAccessible(page);
    // Neither choice made is refused.
    await dialog.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("Choose a member or enter an email address.");
    // An invitation can be withdrawn while pending.
    await dialog.getByLabel("Email address").fill("withdrawn@example.test");
    await dialog.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(dialog.locator('[data-invitation="pending"]')).toHaveCount(3);
    await dialog.getByRole("button", { name: "Withdraw the invitation for Invited" }).first().click();
    await expect(dialog.locator('[data-invitation="pending"]')).toHaveCount(2);
    await dialog.locator("[data-sheet-dismiss]").click();
    await expect(dialog).toHaveCount(0);
    await expect(volunteers).toContainText("Synthetic Member");
    await expect(volunteers.getByRole("button", { name: "Change the leader of Volunteers" })).toBeVisible();

    // Nothing is placed before anyone accepts.
    expect((await (await page.request.get(`${api}/${draft.id}`)).json()).assignments).toEqual([]);
    const sent = await links();
    const memberLink = sent.find((mail) => mail.to === member.email)!, guestLink = sent.find((mail) => mail.to === guestEmail)!;
    expect(memberLink.kind).toBe("member"); expect(guestLink.kind).toBe("email");
    expect(sent.some((mail) => mail.to === "withdrawn@example.test")).toBe(true); // recorded when created; withdrawing it closes the link
    const path = (url: string) => new URL(url).pathname;
    // Signed out, the page says nothing about the project.
    const nobody = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), passer = await nobody.newPage();
    await passer.goto(path(memberLink.url));
    await expect(passer.getByRole("heading", { name: "You are invited to help with a project" })).toBeVisible();
    await expect(passer.getByRole("main")).not.toContainText("Teams campaign");
    await expect(passer.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(path(memberLink.url))}`);
    await nobody.close();
    // Someone else's link says so, names neither the project nor who invites, and offers no Accept.
    await guest.goto(path(memberLink.url));
    await expect(guest.getByRole("heading", { name: "This invitation is for another account" })).toBeVisible();
    await expect(guest.getByRole("main")).not.toContainText("Teams campaign");
    await expect(guest.getByRole("main")).not.toContainText(member.email);
    await expect(guest.getByRole("button", { name: "Accept" })).toHaveCount(0);
    // The invited member sees the project and the ministry, then accepts; the guest (not a member) accepts theirs and joins with no other access.
    await member.page.goto(path(memberLink.url));
    await expect(member.page.getByRole("heading", { name: /invites you to help with Teams campaign$/ })).toBeVisible();
    await expect(member.page.getByRole("main")).toContainText("Your role: Leader");
    await member.page.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(member.page.getByRole("main")).toContainText("You are the leader of Volunteers.");
    await expect(member.page.getByRole("link", { name: "Open project" })).toBeVisible();
    // Opened again by the person who accepted: they joined, and the way to the project. Anyone else gets the neutral answer.
    await member.page.reload();
    await expect(member.page.getByRole("heading", { name: "You already joined" })).toBeVisible();
    await expect(member.page.getByRole("link", { name: "Open project" })).toBeVisible();
    await guest.goto(path(memberLink.url));
    await expect(guest.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
    await expect(guest.getByRole("main")).not.toContainText("Volunteers");
    await guest.goto(path(guestLink.url));
    await expectAccessible(guest);
    await shoot(guest, "invitation-accept");
    await guest.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(guest.getByRole("main")).toContainText("You are on the Volunteers team. You now have access to this project only.");
    await expect(guest.getByRole("link", { name: "Open project" })).toHaveCount(0);
    expect((await guest.request.get(`${api}/${draft.id}`)).status()).toBe(403);
    await shoot(guest, "invitation-accepted");

    // The owner sees who accepted: the page refreshes the invitations when it is visible again.
    await page.reload();
    await openRow(page, "leaders");
    await page.getByRole("region", { name: "Volunteers" }).getByRole("button", { name: "Change the leader of Volunteers" }).click();
    const after = page.locator('[data-department-people="volunteers"]');
    await expect(after.locator('[data-invitation="accepted"]')).toHaveCount(2);
    await expect(after.locator('[data-invitation="pending"]')).toHaveCount(0);
    await hydrated(page);
    await settleForAxe(page);
    await after.screenshot({ path: `${evidence}/step-4-teams-accepted.png` });
    await expectAccessible(page);
    await after.locator("[data-sheet-dismiss]").click();

    await closeDrawer(page);
    await expect(row(page, "leaders")).toContainText("13 departments");

    // Tools: recommended ones are selected for the type; no AI tool is listed.
    await openRow(page, "tools");
    await expect(page.getByRole("switch")).toHaveCount(17);
    await expect(page.getByRole("switch", { name: "Enable Tasks" })).toBeChecked();
    await expect(page.getByRole("switch", { name: "Enable AI copilot" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Good for an evangelistic crusade" })).toBeVisible();
    await shoot(page, "row-tools");
    await expectAccessible(page);
    await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Messages" }).click(); });
    expect((await (await page.request.get(`${api}/${draft.id}`)).json()).modules).not.toContain("communications");
    await closeDrawer(page);

    // Every width and scheme, for both drawers.
    for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height });
      await page.reload();
      await openRow(page, "tools");
      await expectAccessible(page);
      await shoot(page, `tools-${label}-${scheme}`);
      await closeDrawer(page);
      await openRow(page, "leaders");
      await expectAccessible(page);
      await shoot(page, `team-${label}-${scheme}`);
      if (width < 768) expect((await page.getByRole("button", { name: /^(Choose a|Change the) leader/ }).first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await closeDrawer(page);
    }
    expect(errors).toEqual([]);
  } finally {
    await member.context.close(); await guestContext.close();
  }
});

test("review and finish: a summary, blocked reasons with links, one campaign however many times Finish is pressed, and the setup checklist", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Review Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const leader = await user(browser, page, tenant, "member");
  const patch = async (id: string, version: number, step: string, data: unknown) => (await (await page.request.patch(`${api}/${id}`, { headers: { origin }, data: { version, step, data } })).json()).version as number;
  try {
    // A draft with only a type: pressing Create lists what blocks it, each with a way to it, and creates nothing.
    const bare = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "review-bare" }, data: { type: "conference" } })).json();
    await page.goto(`${root}/drafts/${bare.id}`);
    await hydrated(page);
    await page.getByRole("button", { name: "Create project" }).click();
    const blocked = page.locator("[data-project-blocked]");
    await expect(blocked).toContainText("Add these before you create the project");
    for (const part of ["Project Name", "Where and when"]) await expect(blocked.getByRole("button", { name: part, exact: true })).toBeVisible();
    await shoot(page, "create-blocked");
    await expectAccessible(page);
    expect((await (await page.request.get(`${api}/${bare.id}`)).json()).status).toBe("draft");
    await blocked.getByRole("button", { name: "Project Name", exact: true }).click();
    await expect(projectName(page)).toBeFocused();
    // The part's drawer says what is missing.
    await blocked.getByRole("button", { name: "Where and when", exact: true }).click();
    await expect(page.locator('[data-project-drawer="place"]').getByRole("alert").filter({ hasText: "Set the start and end dates." })).toBeVisible();
    await closeDrawer(page);

    // A complete draft with one department led by an accepted member.
    const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "review-full" }, data: { type: "evangelistic_crusade" } })).json();
    let version = await patch(draft.id, draft.version, "basics", { name: "Review campaign", description: "A summary", mission: null });
    version = await patch(draft.id, version, "place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" });
    version = await patch(draft.id, version, "leaders", { departments: ["volunteers"] });
    const invited = await page.request.post(`${api}/${draft.id}/invitations`, { headers: { origin }, data: { department: "volunteers", role: "leader", email: leader.email } });
    expect(invited.status()).toBe(201);
    const mail = (await readFile(`${process.env.HARVEST_E2E_MAILBOX}.campaign-invitations`, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string; url: string }).find((entry) => entry.to === leader.email)!;
    expect((await leader.page.request.post("/api/campaign-invitations/accept", { headers: { origin }, data: { token: new URL(mail.url).pathname.split("/").pop() } })).status()).toBe(200);

    await page.goto(`${root}/drafts/${draft.id}`);
    await hydrated(page);
    await expect(projectName(page)).toHaveValue("Review campaign");
    await expect(row(page, "place")).toContainText("Santiago, May 1 – May 2");
    await expect(row(page, "leaders")).toContainText("1 department");
    await expect(page.locator("[data-project-blocked]")).toHaveCount(0);
    await shoot(page, "page-ready");
    await expectAccessible(page);
    // Pressing Create twice quickly still ends at one campaign.
    await page.getByRole("button", { name: "Create project" }).dblclick();
    await page.waitForURL(new RegExp(`${root}/[0-9a-f-]{36}$`));
    const campaignId = page.url().split("/").pop() as string;
    expect((await (await page.request.get(`${api}/${draft.id}`)).json())).toMatchObject({ status: "finished", campaignId });
    expect((await (await page.request.get(`/api${root}`)).json()).campaigns?.filter((c: { name: string }) => c.name === "Review campaign") ?? [{}]).toHaveLength(1);
    // Finishing again from anywhere returns the same campaign.
    expect((await (await page.request.post(`${api}/${draft.id}/finish`, { headers: { origin }, data: { version } })).json()).campaignId).toBe(campaignId);

    // The setup checklist: nine PRD items, the leader item ticked by itself, others ticked by hand and kept across a reload.
    // The setup block: the finished draft's configuration. The top cards and tabs own tasks, team, funds, events and budget, so no figure repeats here.
    await expect(page.getByRole("heading", { name: "Project setup", level: 2 })).toBeVisible();
    const stats = page.getByRole("list", { name: "Project setup" });
    await expect(stats.getByText("Departments", { exact: true })).toBeVisible();
    await expect(stats.getByText("1 of 1")).toBeVisible(); // departments with a leader
    for (const repeated of ["People placed", "Tasks done", "Progress", "Budget spent", "Funding", "Milestones reached"]) await expect(stats.getByText(repeated, { exact: true })).toHaveCount(0);
    await expect(page.getByText("Not available yet")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Teams", level: 3 })).toBeVisible();
    await expect(page.getByText("Leader: ").first()).toBeVisible();
    // The tools are no longer listed here: they show by what the screen offers, and are changed from the header's menu.
    await expect(page.getByRole("heading", { name: "Tools", level: 3 })).toHaveCount(0);
    // The Budget tab replaces the old "Open budget" link card.
    await expect(page.getByRole("tablist", { name: "Project sections" }).getByRole("tab", { name: "Budget", exact: true })).toBeVisible();
    expect((await (await page.request.get(`/api${root}/${campaignId}/overview`)).json())).toMatchObject({ unavailable: ["funding"], budget: null, funding: null });
    await expect(page.getByRole("heading", { name: "Setup checklist", level: 2 })).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(9);
    await expect(page.getByRole("checkbox", { name: "Mark Assign department leaders as not done" })).toBeDisabled();
    await expect(page.getByText("Done automatically")).toHaveCount(1);
    await expect(page.getByText("1 of 9 done").first()).toBeVisible();
    await shoot(page, "campaign-checklist");
    await expectAccessible(page);
    const save = page.waitForResponse((response) => response.request().method() === "PUT" && /\/checklist$/.test(response.url()));
    await page.getByRole("checkbox", { name: "Mark Define budget as done" }).click();
    expect((await save).status()).toBe(200);
    await expect(page.getByText("2 of 9 done").first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("checkbox", { name: "Mark Define budget as not done" })).toBeChecked();
    // Another person who can write campaigns sees the same state and can undo it.
    await leader.page.goto(`${root}/${campaignId}`);
    await expect(leader.page.getByRole("checkbox", { name: "Mark Define budget as not done" })).toBeChecked();
    await leader.page.getByRole("checkbox", { name: "Mark Define budget as not done" }).click();
    await expect(leader.page.getByText("1 of 9 done").first()).toBeVisible();
    // A viewer does not get the checklist.
    const viewer = await user(browser, page, tenant, "viewer");
    await viewer.page.goto(`${root}/${campaignId}`);
    await expect(viewer.page.getByRole("heading", { level: 1, name: "Review campaign" })).toBeVisible();
    await expect(viewer.page.getByRole("heading", { name: "Setup checklist" })).toHaveCount(0);
    await expect(viewer.page.getByRole("heading", { name: "Project setup" })).toHaveCount(0);
    expect((await viewer.page.request.get(`/api${root}/${campaignId}/overview`)).status()).toBe(403);
    await viewer.context.close();
    // Every width and scheme for the review and the checklist.
    for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height });
      await page.goto(`${root}/${campaignId}`);
      await expect(page.getByRole("heading", { name: "Setup checklist", level: 2 })).toBeVisible();
      await expectAccessible(page);
      // No white edges in a dark theme: no visible surface is painted pure white.
      if (scheme === "dark") expect(await page.evaluate(() => [...document.querySelectorAll("body *")].filter((el) => { const box = el.getBoundingClientRect(); return box.width > 8 && box.height > 8 && getComputedStyle(el).backgroundColor === "rgb(255, 255, 255)"; }).length)).toBe(0);
      await shoot(page, `campaign-dashboard-${label}-${scheme}`);
      if (width < 768) expect((await page.getByRole("checkbox").first().locator("xpath=ancestor::label").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(errors).toEqual([]);
  } finally {
    await leader.context.close();
  }
});

test("giving and sign-up: switches that bring their tools, a goal, no online donations, and one unpublished source on Finish", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Connect Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const patch = async (id: string, version: number, step: string, data: unknown) => (await (await page.request.patch(`${api}/${id}`, { headers: { origin }, data: { version, step, data } })).json()).version as number;
  const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "connect-1" }, data: { type: "evangelistic_crusade" } })).json();
  let version = await patch(draft.id, draft.version, "basics", { name: "Connect campaign", description: null, mission: null });
  version = await patch(draft.id, version, "place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" });
  await patch(draft.id, version, "tools", { modules: ["tasks_boards"] });
  const read = async () => (await page.request.get(`${api}/${draft.id}`)).json();
  await page.goto(`${root}/drafts/${draft.id}`);
  await openRow(page, "connect");
  for (const name of ["Raise money", "Sign-up form", "QR card", "Follow-up"]) await expect(page.getByRole("switch", { name: `Enable ${name}` })).not.toBeChecked();
  await expect(page.getByRole("switch")).toHaveCount(4);
  await expect(page.getByRole("switch", { name: "Enable Follow-up" })).toBeDisabled();
  await expect(page.getByText("Needs the sign-up form or QR card")).toBeVisible();
  await expect(page.getByLabel("Goal", { exact: true })).toHaveCount(0);
  await expect(page.locator("[data-project-drawer]")).not.toContainText(/online donations|payment provider/i);
  await shoot(page, "row-fundraiser");
  await expectAccessible(page);
  // A switch brings its tool with it.
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable QR card" }).click(); });
  await expect(page.getByRole("switch", { name: "Enable Follow-up" })).toBeEnabled();
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Sign-up form" }).click(); });
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Raise money" }).click(); });
  await autosaved(page, async () => { await page.getByLabel("Goal", { exact: true }).fill("50000"); });
  await expect(page.locator('[data-save-state="saved"]').filter({ visible: true })).toBeVisible();
  await expect.poll(async () => (await read()).modules).toEqual(expect.arrayContaining(["qr_response_forms", "registration_forms", "fundraising_donations"]));
  await expect.poll(async () => (await read()).budget).toMatchObject({ fundraisingEnabled: true, fundraisingGoalMinor: 5000000, onlineDonations: false });
  await shoot(page, "row-fundraiser-on");
  await expectAccessible(page);
  // Turning fundraising off clears the goal with it.
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Raise money" }).click(); });
  await expect.poll(async () => (await read()).budget).toMatchObject({ fundraisingEnabled: false, fundraisingGoalMinor: null, onlineDonations: false });
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Raise money" }).click(); });
  await expect(page.getByLabel("Goal", { exact: true })).toHaveValue("");
  await autosaved(page, async () => { await page.getByLabel("Goal", { exact: true }).fill("50000"); });
  await closeDrawer(page);
  await expect(row(page, "connect")).toContainText("On");
  // A tool turned off takes its switch with it, so nothing is left half on.
  await openRow(page, "tools");
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Registration forms" }).click(); });
  await expect.poll(async () => (await read()).outreach.registration).toBe(false);
  await closeDrawer(page);
  await openRow(page, "connect");
  await expect(page.getByRole("switch", { name: "Enable Sign-up form" })).not.toBeChecked();
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Sign-up form" }).click(); });
  await expect.poll(async () => (await read()).modules).toContain("registration_forms");
  await closeDrawer(page);
  // Create adds one unpublished source, and the dashboard and the links screen show it.
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForURL(new RegExp(`${root}/[0-9a-f-]{36}$`));
  const campaignId = page.url().split("/").pop() as string;
  await expect(page.getByRole("heading", { name: "Registration & follow-up", level: 3 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Budget & fundraising", level: 3 })).toBeVisible();
  const linkList = await (await page.request.get(`/api${root}/${campaignId}/connect/links`)).json();
  expect(linkList.links).toHaveLength(1);
  expect(linkList.links[0]).toMatchObject({ status: "draft", formVersionId: null, publicTitle: null });
  // Registration was on and an owner finished: one unpublished registration form exists and the dashboard links to it.
  const formLink = page.getByRole("link", { name: "Open the registration form" });
  await expect(formLink).toBeVisible();
  const formPath = new URL((await formLink.getAttribute("href"))!, page.url()).pathname;
  expect(formPath).toMatch(new RegExp(`/workspaces/${tenant}/crm/forms/[0-9a-f-]{36}$`));
  await shoot(page, "step-7-dashboard-forms");
  // Nothing was collected: no donation, gift or payment record exists for the campaign.
  expect(JSON.stringify(await (await page.request.get(`/api${root}/${campaignId}/overview`)).json())).not.toMatch(/paid|gift|checkout/i);
  await formLink.click();
  await expect(page).toHaveURL(new RegExp(`${formPath}$`));
  await expect(page.getByRole("heading", { name: "Connect campaign registration", exact: true })).toHaveCount(1);
  await expect(page.getByText(/not published|unpublished|Draft/i).first()).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Open the response QR links" }).click();
  await expect(page).toHaveURL(new RegExp(`${campaignId}/connect$`));
  await shoot(page, "step-7-connect-draft-source");
  // Every width and scheme for the drawer.
  await page.goto(`${root}/drafts/${(await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "connect-2" }, data: { type: "evangelistic_crusade" } })).json()).id}`);
  for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.reload();
    await openRow(page, "connect");
    await expectAccessible(page);
    await shoot(page, `fundraiser-${label}-${scheme}`);
  }
  expect(errors).toEqual([]);
});

test("budget: an amount in the currency's units, settings only, and a goal that cannot be saved is named at its part", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Budget Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`, api = `/api${root}/drafts`;
  const patch = async (id: string, version: number, step: string, data: unknown) => (await (await page.request.patch(`${api}/${id}`, { headers: { origin }, data: { version, step, data } })).json()).version as number;
  const draft = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "budget-1" }, data: { type: "evangelistic_crusade" } })).json();
  const version = await patch(draft.id, draft.version, "basics", { name: "Budget campaign", description: null, mission: null });
  await patch(draft.id, version, "place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" });
  await page.goto(`${root}/drafts/${draft.id}`);
  await openRow(page, "budget");
  await expect(page.locator("[data-project-drawer]")).not.toContainText(/payment provider/i);
  // Amounts are plain numbers in the currency's units: a bad one says so and is not saved.
  await page.getByLabel("What it will cost").fill("12.345");
  await expect(page.getByRole("alert").filter({ hasText: "Enter a plain number" })).toBeVisible();
  await expect(page.locator('[data-save-state="invalid"]').filter({ visible: true })).toBeVisible();
  await autosaved(page, async () => { await page.getByLabel("What it will cost").fill("12000.50"); });
  await autosaved(page, async () => { await page.getByLabel("Currency").selectOption("EUR"); });
  await shoot(page, "row-budget");
  await expectAccessible(page);
  await closeDrawer(page);
  await expect(row(page, "budget")).toContainText("€12,000.50");
  // A goal typed in another style is the only thing wrong: Create says so at its part and creates nothing.
  await openRow(page, "connect");
  await autosaved(page, async () => { await page.getByRole("switch", { name: "Enable Raise money" }).click(); });
  await page.getByLabel("Goal", { exact: true }).fill("12,5");
  await closeDrawer(page);
  await page.getByRole("button", { name: "Create project" }).click();
  const blocked = page.locator("[data-project-blocked]");
  // It says what is wrong with the goal, not that something is still to be added.
  await expect(blocked).toContainText("Goal: Enter a plain number");
  await expect(blocked).not.toContainText("Add these before you create the project");
  await expect(blocked.getByRole("button")).toHaveText(["Giving and sign-up"]);
  await expect(row(page, "connect")).toContainText("Needs attention");
  await expect(row(page, "budget")).not.toContainText("Needs attention");
  expect((await (await page.request.get(`${api}/${draft.id}`)).json()).status).toBe("draft");
  await shoot(page, "create-bad-goal");
  await blocked.getByRole("button", { name: "Giving and sign-up" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter a plain number" })).toBeVisible();
  await autosaved(page, async () => { await page.getByLabel("Goal", { exact: true }).fill("50000"); });
  await closeDrawer(page);
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForURL(new RegExp(`${root}/[0-9a-f-]{36}$`));
  await expect(page.getByRole("heading", { name: "Budget & fundraising", level: 3 })).toBeVisible();
  await expect(page.getByText("€12,000.50")).toBeVisible();
  await shoot(page, "step-6-dashboard");
  // Every width and scheme for the drawer.
  const other = await (await page.request.post(api, { headers: { origin, "Idempotency-Key": "budget-2" }, data: { type: "evangelistic_crusade" } })).json();
  await page.goto(`${root}/drafts/${other.id}`);
  for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.reload();
    await openRow(page, "budget");
    await expectAccessible(page);
    await shoot(page, `budget-${label}-${scheme}`);
  }
  expect(errors).toEqual([]);
});
