import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { closePart, editorDrawer, editorSaved, openPart } from "./helpers/community-editor";
import { openPage } from "./helpers/unified-nav";

// C04: owners create a community and edit it in the shared EditorShell; viewers see it read-only.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const evidence = "docs/screenshots/communities-c04";
const sizes = [["phone", 390, 844], ["tablet", 768, 1024], ["desktop", 1440, 1000]] as const;

async function shoot(page: Page, name: string, prepare?: () => Promise<void>) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" }); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    // These pages choose their colour scheme at load, so reload to capture the real dark and light renders.
    await page.reload(); await page.waitForTimeout(500);
    await prepare?.();
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test("create, edit, guard, conflict and publish a community; viewers are read-only", async ({ page, browser }) => {
  test.setTimeout(300000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;

  await page.goto(`/workspaces/${tenant}/crm/people`);
  // With the three-mode switcher on, Communities belongs to the Public sidebar; with the unified menu it is Connect's Communities section.
  const publicMode = page.getByRole("tab", { name: "Public", exact: true });
  if (await publicMode.count()) await publicMode.click();
  await openPage(page, "Communities", { section: "Communities" });
  await page.waitForURL(`**/workspaces/${tenant}/communities`);
  await expect(page.getByRole("heading", { name: "Communities", exact: true })).toBeVisible();
  await expect(page.getByText("No communities yet")).toBeVisible();
  await shoot(page, "list-empty");

  // A taken address is refused in the dialog; the address follows the name until edited.
  expect((await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Taken", slug: "grace-bible-study" } })).status()).toBe(201);
  await page.getByRole("button", { name: "New community", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Grace Bible Study");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("grace-bible-study");
  await page.getByRole("button", { name: "Create community", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "That community address is taken." })).toBeVisible();
  await page.getByLabel("Address", { exact: true }).fill("grace-bible-study-2");
  await page.getByRole("button", { name: "Create community", exact: true }).click();
  await expect(page).toHaveURL(/\/communities\/[0-9a-f-]{36}\/edit$/);
  const editUrl = page.url(), communityId = editUrl.split("/communities/")[1].split("/")[0];

  // One screen: a row for each part, the name and tagline typed on it, and a preview beside it. Nothing that does not work yet is shown.
  await expect(page.getByRole("heading", { name: "Grace Bible Study", level: 1 })).toBeVisible();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  for (const part of ["join", "before", "channels", "about", "members", "welcome", "safety"]) await expect(page.locator(`[data-editor-row=${part}]`)).toBeVisible();
  await expect(page.getByText(/Coming soon|Paid/)).toHaveCount(0);
  await page.getByRole("textbox", { name: "Tagline (optional)" }).fill("Weekly study and prayer");
  await expect(page.getByRole("complementary", { name: "Preview" }).getByText("Weekly study and prayer")).toBeVisible();
  await editorSaved(page);
  await shoot(page, "editor-basics");

  // It saved by itself; Undo and Redo move through what was typed, and each is stored.
  const tagline = page.getByRole("textbox", { name: "Tagline (optional)" });
  const stored = async () => (await (await page.request.get(`/api/workspaces/${tenant}/communities/${communityId}`)).json()) as { tagline: string | null; version: number };
  await tagline.fill("Temporary");
  await expect.poll(async () => (await stored()).tagline, { timeout: 30_000 }).toBe("Temporary");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(tagline).toHaveValue("Weekly study and prayer");
  await expect.poll(async () => (await stored()).tagline, { timeout: 30_000 }).toBe("Weekly study and prayer");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(tagline).toHaveValue("Temporary");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await editorSaved(page);

  // Joining and publishing. Several ways in can be on together.
  await openPart(page, "join");
  await page.locator("label[for=community-allowOpen]").click();
  await page.locator("label[for=community-allowApply]").click();
  await page.locator("label[for=community-visibility-listed]").click();
  await editorSaved(page);
  await expect(page.locator("[data-editor-row=join]")).toContainText("Anyone, After you say yes, People you invite");
  const header = page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });
  await header.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  await expect(header.getByRole("button", { name: "Publish", exact: true })).toHaveCount(0);
  await header.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Unpublish" })).toBeVisible();
  await page.keyboard.press("Escape");
  const people = async () => { await openPart(page, "members"); const roster = page.getByRole("list", { name: "Members" }); await expect(roster.getByText("Owner", { exact: true })).toBeVisible(); await expect(roster.getByText("No name", { exact: true })).toBeVisible(); };
  await people();
  await shoot(page, "editor-published", people);

  // A published community is live: typing changes nothing until Save changes, and leaving first asks.
  await page.goto(editUrl);
  await page.getByRole("textbox", { name: "Tagline (optional)" }).fill("Typed, not yet saved");
  await expect(page.locator("[data-save-changes]")).toBeVisible();
  await page.waitForTimeout(3000);
  expect((await stored()).tagline).toBe("Weekly study and prayer");
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "Leave without saving?" })).toBeVisible();
  await page.getByRole("button", { name: "Stay", exact: true }).click();
  await page.locator("[data-save-changes]").click();
  await expect(page.getByText("Changes saved.", { exact: true })).toBeVisible();
  await expect.poll(async () => (await stored()).tagline).toBe("Typed, not yet saved");
  await expect(page.locator("[data-save-changes]")).toHaveCount(0);

  // A stale edit is refused with a reload option.
  await page.goto(editUrl);
  await expect(tagline).toBeVisible();
  const current = await stored();
  expect((await page.request.patch(`/api/workspaces/${tenant}/communities/${communityId}`, { headers: { origin }, data: { version: current.version, name: "Changed elsewhere" } })).status()).toBe(200);
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("My stale edit");
  await page.locator("[data-save-changes]").click();
  await expect(page.getByRole("alert").filter({ hasText: "changed by someone else" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Reload", exact: true })).toBeVisible();

  // Unsaved changes are guarded: a refused save leaves them on the screen.
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByRole("alertdialog", { name: "Leave without saving?" })).toBeVisible();
  await page.getByRole("button", { name: "Stay", exact: true }).click();

  // Paid pricing is still refused by the API.
  expect((await page.request.patch(`/api/workspaces/${tenant}/communities/${communityId}`, { headers: { origin }, data: { version: current.version + 1, pricing: "paid" } })).status()).toBe(409);

  // A ministry viewer sees the editor read-only and cannot change anything through the API.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  try {
    const viewer = await context.newPage(), email = await signIn(viewer);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "viewer" } })).status()).toBe(200);
    await viewer.goto(editUrl);
    await expect(viewer.getByText("Only owners and admins can edit communities.")).toBeVisible();
    await expect(viewer.getByRole("button", { name: "Publish", exact: true })).toHaveCount(0);
    await expect(viewer.getByRole("textbox", { name: "Name", exact: true })).toBeDisabled();
    // The member roster is for owners and admins only.
    await openPart(viewer, "members");
    await expect(viewer.locator("[data-editor-drawer]").getByText("Only owners and admins can see members.", { exact: true })).toBeVisible();
    await expect(viewer.getByRole("list", { name: "Members" })).toHaveCount(0);
    await closePart(viewer);
    expect((await viewer.request.patch(`/api/workspaces/${tenant}/communities/${communityId}`, { headers: { origin }, data: { version: 99, name: "Viewer" } })).status()).toBe(403);
    expect((await viewer.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "No", slug: "viewer-no" } })).status()).toBe(403);
    await shoot(viewer, "editor-viewer");
  } finally { await context.close(); }
  expect(errors).toEqual([]);
});

test("pictures: the one-screen editor and its drawers on a phone and a computer, light and dark", async ({ browser }) => {
  test.setTimeout(400_000);
  const context = await browser.newContext({ deviceScaleFactor: 2, reducedMotion: "reduce" }), page = await context.newPage();
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Prayer for the city", slug: `prayer-city-${Date.now()}` } })).json()).id as string;
  const first = await (await page.request.get(`/api/workspaces/${tenant}/communities/${id}`)).json() as { version: number };
  expect((await page.request.patch(`/api/workspaces/${tenant}/communities/${id}`, { headers: { origin }, data: { version: first.version, name: "Prayer for the whole city and every neighbourhood around it",
    tagline: "We pray together every week, wherever we are", description: "A place to share what our city needs and to pray for each other. Everyone is welcome.", rulesList: ["Be kind to each other, also when you disagree about what to pray for"] } })).status()).toBe(200);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/workspaces/${tenant}/communities/${id}/edit`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 120_000 });
    expect(await page.locator("[data-community-editor] [data-editor-row], [data-community-identity]").evaluateAll((all, w) => all.filter((el) => el.getBoundingClientRect().right > w + 0.5).length, width)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    // The cover runs from edge to edge.
    expect(Math.round((await page.locator("[data-community-identity]").boundingBox())!.width)).toBe(width);
  }
  for (const [width, height] of [[390, 844], [1280, 900], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/workspaces/${tenant}/communities/${id}/edit`);
    await expect(page.locator("[data-community-editor]")).toBeVisible({ timeout: 120_000 });
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    const shots = async (name: string) => {
      for (const theme of ["light", "dark"]) {
        await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, theme);
        await page.waitForTimeout(400);
        await page.screenshot({ path: `audit-shots/community-editor${name}-${width}-${theme}.png` });
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
    };
    await shots("");
    // Opening the next part while the rows are still being read again must not load the page anew.
    await page.evaluate(() => { (window as unknown as { kept?: boolean }).kept = true; });
    for (const part of ["join", "before", "channels", "members"] as const) {
      await openPart(page, part);
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
      await expect(page.locator(`[data-editor-drawer=${part}]`)).toBeVisible();
      await shots(`-${part}`);
      await closePart(page);
    }
  }
  await context.close();
});

test("typed words are never lost: undo keeps a published address, and closing the drawer stores what was typed", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/communities`;
  const slug = `words-${Date.now().toString(36)}`;
  const id = (await (await page.request.post(api, { headers: { origin }, data: { name: "Words", slug } })).json()).id as string;
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()) as { slug: string; version: number; status: string; bannedWords: string[]; tagline: string | null };
  expect((await page.request.patch(`${api}/${id}`, { headers: { origin }, data: { version: (await stored()).version, allowOpen: true } })).status()).toBe(200);
  await page.goto(`${api.slice(4)}/${id}/edit`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 120_000 });
  // Change the address, publish, Undo once: the address stays the published one and saving still works.
  await openPart(page, "about");
  await page.locator("#community-address").fill(`${slug}-new`);
  await closePart(page);
  await expect.poll(async () => (await stored()).slug, { timeout: 30_000 }).toBe(`${slug}-new`);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await openPart(page, "about");
  await expect(page.locator("#community-address")).toHaveValue(`${slug}-new`);
  await closePart(page);
  await page.getByRole("textbox", { name: "Tagline (optional)" }).fill("Still saves");
  await page.locator("[data-save-changes]").click();
  await expect.poll(async () => (await stored()).tagline, { timeout: 30_000 }).toBe("Still saves");

  // A channel name typed but not added, then Done; a rename, then X; a banned word not yet added, then Back.
  const channels = async () => ((await (await page.request.get(`${api}/${id}/categories`)).json()) as { name: string }[]).map((c) => c.name);
  await openPart(page, "channels");
  await page.getByRole("button", { name: "New channel", exact: true }).click();
  await page.getByLabel("Channel name", { exact: true }).fill("Testimonies");
  await page.locator("[data-drawer-done]").click();
  await expect(editorDrawer(page)).toHaveCount(0);
  await expect.poll(channels, { timeout: 30_000 }).toContain("Testimonies");
  await openPart(page, "channels");
  await page.getByRole("button", { name: "Actions for Testimonies", exact: true }).click();
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  await page.getByLabel(/^Channel \d+ name$/).fill("Stories");
  await closePart(page);
  await expect.poll(channels, { timeout: 30_000 }).toContain("Stories");
  await openPart(page, "safety");
  await page.locator("#banned-word").fill("casino");
  await page.goBack();
  await expect(editorDrawer(page)).toHaveCount(0);
  await page.locator("[data-save-changes]").click();
  await expect.poll(async () => (await stored()).bannedWords, { timeout: 30_000 }).toEqual(["casino"]);
});

test("on a phone: the new rule or question has the cursor, no word breaks, a slow add is sent once and a refused one can be dropped", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/communities`;
  const id = (await (await page.request.post(api, { headers: { origin }, data: { name: "Slow line", slug: `slow-${Date.now().toString(36)}` } })).json()).id as string;
  const channels = async () => ((await (await page.request.get(`${api}/${id}/categories`)).json()) as { name: string }[]).map((c) => c.name);
  await page.goto(`${api.slice(4)}/${id}/edit`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 120_000 });

  await openPart(page, "before");
  await page.getByRole("switch", { name: "Ask new members to agree" }).click();
  await page.getByRole("button", { name: "Add rule", exact: true }).click();
  await expect(page.getByLabel("Rule 2", { exact: true })).toBeFocused();
  await page.getByRole("switch", { name: "Ask new members a few questions" }).click();
  await page.getByRole("button", { name: "Add question", exact: true }).click();
  await page.getByRole("menuitem", { name: "Short answer", exact: true }).click();
  const field = page.getByLabel("Question", { exact: true });
  await expect(field).toBeFocused();
  await field.fill("What should we pray for?");
  // Every word stays whole: each one is drawn on a single line.
  const broken = await page.getByRole("list", { name: "Questions" }).locator("button[aria-expanded] > span").first().evaluate((line) => {
    const node = line.firstChild as Text;
    return [...node.data.matchAll(/\S+/g)].filter((word) => { const range = document.createRange(); range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length); return range.getClientRects().length > 1; }).length;
  });
  expect(broken).toBe(0);
  await closePart(page);

  // The server answers slowly: Add channel, then Done, adds it once.
  let posts = 0;
  await page.route("**/categories", async (route) => { if (route.request().method() === "POST") { posts += 1; await new Promise((done) => setTimeout(done, 1500)); } await route.continue(); });
  await openPart(page, "channels");
  await page.getByRole("button", { name: "New channel", exact: true }).click();
  await page.getByLabel("Channel name", { exact: true }).fill("Prayer requests");
  await page.getByRole("button", { name: "Add channel", exact: true }).click();
  await page.locator("[data-drawer-done]").click();
  await expect(editorDrawer(page)).toHaveCount(0, { timeout: 30_000 });
  expect(posts).toBe(1);
  expect((await channels()).filter((name) => name === "Prayer requests")).toHaveLength(1);

  // The server refuses: Done asks instead of keeping the person in.
  await page.unroute("**/categories");
  await page.route("**/categories", async (route) => route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: "{\"error\":\"Something went wrong\"}" }) : route.continue());
  await openPart(page, "channels");
  await page.getByRole("button", { name: "New channel", exact: true }).click();
  await page.getByLabel("Channel name", { exact: true }).fill("Refused");
  await page.locator("[data-drawer-done]").click();
  const ask = page.getByRole("alertdialog", { name: "Discard what you typed?" });
  await ask.getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(page.getByLabel("Channel name", { exact: true })).toHaveValue("Refused");
  await page.locator("[data-drawer-done]").click();
  await ask.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(editorDrawer(page)).toHaveCount(0);
});
