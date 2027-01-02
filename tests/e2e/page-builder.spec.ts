import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The phone page builder: cover and photo as upload areas, block rows with drawers, autosave and the docked Publish. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const expect = check.configure({ timeout: 30_000 });
const evidence = process.env.HARVEST_E2E_SHOTS ?? "test-results/page-builder";

/** A drawn picture, so there is something real to crop and check. */
const picture = async (page: Page, width: number, height: number) => Buffer.from((await page.evaluate(([w, h]) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), c = canvas.getContext("2d")!;
  const sky = c.createLinearGradient(0, 0, w, h); sky.addColorStop(0, "#35628f"); sky.addColorStop(1, "#d9a066"); c.fillStyle = sky; c.fillRect(0, 0, w, h);
  c.fillStyle = "#24452f"; c.beginPath(); c.moveTo(0, h); c.lineTo(w * 0.4, h * 0.45); c.lineTo(w, h); c.fill();
  return canvas.toDataURL("image/png");
}, [width, height])).split(",")[1], "base64");

/** On a phone the Settings pop-up closes a level at a time: Back goes from the section to the list, then to the page. */
async function leaveSettings(page: Page) {
  await page.goBack();
  await expect(page.locator("[data-settings-dialog][data-settings-view=list]")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toHaveCount(0);
}

async function shot(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    await settleForAxe(page);
    const found = await new AxeBuilder({ page }).disableRules(["target-size"]).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(found.violations.map((v) => `${name}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${evidence}/${name}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
}

test("a phone builds the page on one screen", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Hill Church", audience: "church" } })).json()).tenantId as string;
  // A signed storage upload from the browser must not carry the sign-in helper's forwarded-for header.
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]");
  await expect(builder).toBeVisible();
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  await expect(page.locator("[data-builder-title]")).toBeVisible();
  // The drawn buttons themselves, not their touch areas.
  for (const button of ["[data-builder-publish]", "[data-builder-add]"]) {
    const drawn = await page.locator(button).evaluate((element) => ({ height: element.getBoundingClientRect().height, size: parseFloat(getComputedStyle(element).fontSize), inset: getComputedStyle(element, "::before").content }));
    expect(drawn.height, button).toBeGreaterThanOrEqual(44);
    expect(drawn.size, button).toBeGreaterThanOrEqual(14);
    expect(drawn.inset, button).toBe("none");
  }
  await shot(page, "1-empty");

  const cover = builder.locator('[data-image-slot="cover"]'), photo = builder.locator('[data-image-slot="circle"]');
  await cover.locator('input[type="file"]').setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: await picture(page, 1500, 700) });
  await expect(page.locator("[data-image-adjust] img")).toBeVisible();
  await shot(page, "2-adjust-cover");
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(cover).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  await photo.locator('input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await picture(page, 800, 800) });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(photo).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  await expect(cover.locator("img")).toHaveJSProperty("complete", true);
  // The camera sits inside the picture, at its bottom corner.
  const frame = (await cover.boundingBox())!, badge = (await cover.locator("[data-image-change]").boundingBox())!;
  expect(badge.x).toBeGreaterThan(frame.x + frame.width / 2);
  expect(badge.y + badge.height).toBeLessThanOrEqual(frame.y + frame.height);
  await cover.locator("[data-image-change]").click();
  await expect(page.getByRole("button", { name: "Choose from Files" })).toBeVisible();
  await shot(page, "3-picture-drawer");
  await page.keyboard.press("Escape");

  await page.locator("[data-builder-add]").click();
  await expect(page.locator("[data-builder-add-drawer]")).toBeVisible();
  await shot(page, "4-add-block");
  await page.locator('[data-builder-tile="link"]').click();
  const drawer = page.locator("[data-builder-drawer]");
  await drawer.getByLabel("Link", { exact: true }).fill("youtube.com/@openfields");
  await drawer.getByLabel("Link", { exact: true }).blur();
  // The site's name is only suggested, in grey.
  await expect(drawer.getByLabel("Label", { exact: true })).toHaveValue("");
  await expect(drawer.getByLabel("Label", { exact: true })).toHaveAttribute("placeholder", "YouTube");
  await shot(page, "5-block-drawer");
  await page.keyboard.press("Escape");
  await expect(builder.locator("[data-builder-block]")).toContainText(["YouTube"]);
  await expect(builder.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  await expect.poll(async () => ((await (await page.request.get(endpoint)).json()).draft.blocks as { type: string }[]).map((block) => block.type)).toEqual(["link"]);
  await shot(page, "6-page");

  // Removing is undone from the message.
  await builder.getByRole("button", { name: "Actions for YouTube" }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(builder.locator("[data-builder-block]")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(builder.locator("[data-builder-block]")).toHaveCount(1);

  // Hide and Move are undone from the message too.
  await builder.getByRole("button", { name: "Actions for YouTube" }).click();
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(builder.locator("[data-builder-block][data-hidden]")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect(builder.locator("[data-builder-block][data-hidden]")).toHaveCount(0);
  await expect(builder.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();

  await page.locator("[data-builder-publish]").click();
  const publish = page.locator("[data-builder-publish-drawer]");
  await expect(publish.locator("[data-builder-ready]")).toBeVisible();
  await expect(publish.locator("[data-builder-address]")).toContainText("/@");
  await expect(publish.getByLabel("Address name")).toHaveValue("synthetic-hill-church");
  await shot(page, "7-publish");
  await page.keyboard.press("Escape");
  await builder.locator('[data-builder-section="design"]').click();
  await expect(page.locator('[data-builder-panel="design"]')).toBeVisible();
  await shot(page, "11-design");
  await page.keyboard.press("Escape");
  await page.locator("[data-bio-preview-open]").click();
  await expect(page.locator("[data-bio-preview-page]")).toBeVisible();
  await shot(page, "12-preview");
});

test("one bad link does not stop the rest, survives a reload, and nothing typed during a save is lost", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic River Church", audience: "church" } })).json()).tenantId as string;
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  const stored = async () => (await (await page.request.get(endpoint)).json()).draft.blocks as { type: string; body?: string }[];
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]"), drawer = page.locator("[data-builder-drawer]");
  const add = async (type: string) => { await page.locator("[data-builder-add]").click(); await page.locator(`[data-builder-tile="${type}"]`).click(); };

  await add("link");
  await drawer.getByLabel("Label", { exact: true }).fill("Our news");
  await drawer.getByLabel("Link", { exact: true }).fill("not a link");
  await drawer.getByLabel("Link", { exact: true }).blur();
  await expect(drawer.getByLabel("Link", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("Escape");
  await expect(builder.locator("[data-builder-block]")).toContainText(["Needs attention"]);
  await add("text");
  await drawer.getByRole("textbox", { name: "Text", exact: true }).fill("Saved beside a bad link.");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await stored()).map((block) => block.type)).toEqual(["text"]);
  await expect(builder.getByRole("status").filter({ hasText: "Needs a fix" })).toBeVisible();
  await page.reload();
  await expect(builder.locator("[data-builder-block]")).toHaveCount(2);
  await expect(builder.locator("[data-builder-block]").first()).toContainText("Needs attention");
  // Publish lists only what stops it, and a line opens the place that fixes it.
  await page.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-problems]").getByRole("button", { name: "Fix Our news" }).click();
  await expect(drawer.getByLabel("Link", { exact: true })).toHaveValue("not a link");
  await page.keyboard.press("Escape");

  // A slow save: what is typed while it runs stays on screen and is saved next.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let waiting = false;
  await page.route(`**${endpoint}`, async (route) => { if (route.request().method() === "PUT" && !waiting) { waiting = true; await held; } await route.continue(); });
  await builder.locator("[data-builder-open]").last().click();
  const body = drawer.getByRole("textbox", { name: "Text", exact: true });
  await body.fill("First words.");
  await expect.poll(() => waiting).toBe(true);
  await body.fill("First words, and more typed while saving.");
  release();
  await expect.poll(async () => (await stored()).find((block) => block.type === "text")?.body).toBe("First words, and more typed while saving.");
  await expect(body).toHaveValue("First words, and more typed while saving.");
});

test("from an empty ministry a form is added without leaving the builder, published with the page and open to visitors", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Form Church", audience: "church" } })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]");
  await builder.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await picture(page, 600, 600) });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(builder.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });

  await page.locator("[data-builder-add]").click();
  const tile = page.locator('[data-builder-tile="form"]');
  await expect(tile).toBeEnabled();
  await tile.click();
  // There is no form yet, so it opens straight into making one, filled in.
  await expect(page.locator('[data-form-chooser="new"]')).toContainText("Name, Email, Message");
  await shot(page, "8-new-form");
  // Nothing in the drawer runs off the side.
  expect(await page.locator("[data-builder-choose]").evaluate((drawer) => [...drawer.querySelectorAll("label")].every((label) => label.getBoundingClientRect().right <= innerWidth - 8))).toBe(true);
  await page.getByRole("button", { name: "Add to page" }).click();
  await expect(builder.locator("[data-builder-block]")).toContainText(["Not published yet"]);
  await expect(builder.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();

  // A sign-up form too: there is no list yet, so one is made with it.
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="newsletter"]').click();
  await expect(page.locator('[data-form-chooser="new"]')).toContainText("Newsletter");
  await shot(page, "10-new-signup");
  await page.getByRole("button", { name: "Add to page" }).click();
  await expect(builder.locator("[data-builder-block]")).toHaveCount(2);
  await expect(builder.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();

  await page.locator("[data-builder-publish]").click();
  await expect(page.locator("[data-builder-also] li")).toHaveText([/Contact.*Published with the page/, /Newsletter sign-up.*Published with the page/]);
  await shot(page, "9-publish-with-form");
  // Said before the first publish, not after.
  await expect(page.locator("[data-builder-permanent]")).toBeVisible();
  await page.locator("[data-builder-confirm]").click();
  await expect(page.locator("[data-builder-live]")).toBeVisible();
  await expect(page.locator('[data-builder-live] img')).toHaveJSProperty("complete", true);
  await shot(page, "13-live");
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  await expect.poll(async () => (await (await page.request.get(endpoint)).json()).status).toBe("published");
  const handle = (await (await page.request.get(endpoint)).json()).handle as string;
  const visitor = await browser.newContext(), open = await visitor.newPage();
  await open.goto(`/@${handle}`);
  const link = open.locator('[data-bio-block] a[href^="/f/contact-"]');
  await expect(link).toContainText("Contact");
  // The address opens the visitor's screen with the form on it, ready to send; the forms server answers with the same form.
  const formHref = (await link.getAttribute("href"))!;
  await open.goto(formHref);
  await expect(open.locator("[data-hosted-form]").getByRole("heading", { name: "Contact" })).toBeVisible();
  await expect(open.locator("[data-hosted-form] button[type=submit]")).toBeVisible();
  const served = await visitor.request.get(formHref.replace("/f/", "/api/f/"));
  expect(served.status()).toBe(200);
  expect((await served.json()).title).toBe("Contact");
  // The sign-up form is on the page itself.
  await open.goto(`/@${handle}`);
  await expect(open.locator('[data-bio-block] input[type="email"]')).toBeVisible();
  await visitor.close();
});

test("publishing sends what is on screen, a failed save can be tried again, and stored pictures can be chosen and adjusted", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Stale Church", audience: "church" } })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  const read = async () => (await (await page.request.get(endpoint)).json()) as { status: string; handle: string; photoFileId: string | null; draft: { blocks: { type: string; body?: string }[] } };
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]"), drawer = page.locator("[data-builder-drawer]"), photo = builder.locator('[data-image-slot="circle"]');

  // A picture from Files, then adjusted: both read it from our own address (the storage mock refuses a page's read, like the real storage).
  const bytes = await picture(page, 600, 600), headers = { origin };
  const created = await (await page.request.post(`/api/workspaces/${tenant}/files`, { headers, data: { name: "team.png", mime: "image/png", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/files/${created.file.id}/confirm`, { headers })).status()).toBe(200);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await photo.getByRole("button", { name: "Add photo" }).click();
  await page.getByRole("button", { name: "Choose from Files" }).click();
  await page.getByRole("button", { name: "team.png" }).click();
  await expect(photo).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  const first = (await read()).photoFileId;
  await photo.locator("[data-image-change]").click();
  await page.getByRole("button", { name: "Adjust", exact: true }).click();
  await expect(page.locator("[data-image-adjust] img")).toBeVisible();
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect.poll(async () => (await read()).photoFileId, { timeout: 90_000 }).not.toBe(first);

  // Words typed back while a slow save of other words runs: Publish shows the words on screen.
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="text"]').click();
  const body = drawer.getByRole("textbox", { name: "Text", exact: true });
  await body.fill("Old words.");
  await expect.poll(async () => (await read()).draft.blocks.find((block) => block.type === "text")?.body).toBe("Old words.");
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let waiting = false;
  await page.route(`**${endpoint}`, async (route) => { if (route.request().method() === "PUT" && !waiting) { waiting = true; await held; } await route.continue(); });
  await body.fill("Mistyped words.");
  await expect.poll(() => waiting).toBe(true);
  await body.fill("Old words.");
  await page.keyboard.press("Escape");
  await page.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-confirm]").click();
  release();
  await expect.poll(async () => (await read()).status, { timeout: 60_000 }).toBe("published");
  await page.unroute(`**${endpoint}`);
  const handle = (await read()).handle;
  const shown = async () => (await page.request.get(`/@${handle}`)).text();
  await expect.poll(shown).toContain("Old words.");
  expect(await shown()).not.toContain("Mistyped words.");
  await page.keyboard.press("Escape");

  // No connection: the header says it is not saved and offers to try again; the words survive a reload of the device's copy.
  await page.route(`**${endpoint}`, async (route) => { if (route.request().method() === "PUT") await route.abort(); else await route.continue(); });
  await builder.locator("[data-builder-open]").last().click();
  await body.fill("Written without a connection.");
  await page.keyboard.press("Escape");
  await expect(builder.locator("[data-builder-retry]")).toBeVisible();
  await page.reload();
  await builder.locator("[data-builder-open]").last().click();
  await expect(body).toHaveValue("Written without a connection.");
  await page.keyboard.press("Escape");
  await page.unroute(`**${endpoint}`);
  await expect.poll(async () => (await read()).draft.blocks.find((block) => block.type === "text")?.body, { timeout: 60_000 }).toBe("Written without a connection.");
});

test("text kept on the phone never replaces newer text by itself: the person is asked", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Older Church", audience: "church" } })).json()).tenantId as string;
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  const read = async () => (await (await page.request.get(endpoint)).json()) as { version: number; handle: string; draft: { blocks: { id: string; type: string; body?: string }[] } };
  const builder = page.locator("[data-builder-screen]"), drawer = page.locator("[data-builder-drawer]"), older = page.locator("[data-older-text]");
  const text = async () => (await read()).draft.blocks.find((block) => block.type === "text")?.body;
  /** Another device stores its own version of the page. */
  const elsewhere = async (change: (blocks: Awaited<ReturnType<typeof read>>["draft"]["blocks"]) => unknown) => { const now = await read();
    expect((await page.request.put(endpoint, { headers: { origin }, data: { version: now.version, handle: now.handle, definition: { ...now.draft, blocks: change(now.draft.blocks) } } })).ok()).toBe(true); };
  /** Types without the save getting through, then leaves. */
  const typeAndClose = async (words: string) => {
    await page.route(`**${endpoint}`, async (route) => { if (route.request().method() === "PUT") await route.abort(); else await route.continue(); });
    await builder.locator("[data-builder-open]").first().click();
    await drawer.getByRole("textbox", { name: "Text", exact: true }).fill(words);
    await page.goto("about:blank");
    await page.unroute(`**${endpoint}`);
  };
  const reopen = async () => { await page.goto(`/workspaces/${tenant}/link-in-bio`); await expect(builder).toBeVisible(); };

  await reopen();
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="text"]').click();
  await drawer.getByRole("textbox", { name: "Text", exact: true }).fill("First words.");
  await expect.poll(text).toBe("First words.");
  await page.keyboard.press("Escape");

  // Changed elsewhere.
  await typeAndClose("Typed on the phone.");
  await elsewhere((blocks) => blocks.map((block) => ({ ...block, body: "Changed elsewhere." })));
  await reopen();
  await expect(builder.locator("[data-builder-block]")).toContainText(["You have older unsaved text"]);
  await page.waitForTimeout(3000);
  expect(await text()).toBe("Changed elsewhere.");
  await builder.locator("[data-builder-open]").first().click();
  await older.getByRole("button", { name: "Use it" }).click();
  await expect.poll(text).toBe("Typed on the phone.");
  await page.keyboard.press("Escape");

  // Deleted elsewhere: it does not come back unless asked for.
  await typeAndClose("Written before it was deleted.");
  await elsewhere(() => []);
  await reopen();
  await expect(older).toBeVisible();
  await page.waitForTimeout(3000);
  expect((await read()).draft.blocks).toEqual([]);
  await older.getByRole("button", { name: "Discard" }).click();
  await reopen();
  await expect(older).toHaveCount(0);
  await expect(builder.locator("[data-builder-block]")).toHaveCount(0);
});

test("the phone's Back closes what is open, then leaves", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Back Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]"), preview = page.locator("[data-bio-preview-drawer]");
  await page.locator("[data-bio-preview-open]").click();
  await expect(preview).toBeVisible();
  await page.goBack();
  await expect(preview).toHaveCount(0);
  await expect(builder).toBeVisible();
  await builder.locator('[data-builder-section="design"]').click();
  await expect(page.locator('[data-builder-panel="design"]')).toBeVisible();
  await page.goBack();
  await expect(page.locator("[data-builder-panel]")).toHaveCount(0);
  await expect(builder).toBeVisible();
  // Closed on screen, its history entry goes with it: one Back leaves.
  await page.locator("[data-builder-add]").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-builder-add-drawer]")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/home$`));
});

test("closing the Settings pop-up leaves focus in the drawer under it, and Escape closes the drawer", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Focus Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-builder-section="details"]').click();
  await page.getByRole("link", { name: "Edit details" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  await leaveSettings(page);
  const panel = page.locator('[data-builder-panel="details"]');
  await expect(panel).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});


test("Back closes every drawer in the builder, one at a time, wherever it comes from", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Layers Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]"), open = page.locator('[role="dialog"][data-state="open"]');
  const back = async (left: number) => { await page.goBack(); await expect(open).toHaveCount(left); await expect(builder).toBeVisible(); };

  // The photo: from the picture itself and from the Publish list.
  await builder.locator('[data-image-slot="circle"]').getByRole("button", { name: "Add photo" }).click();
  await expect(open).toHaveCount(1);
  await back(0);
  await page.locator("[data-builder-publish]").click();
  await page.locator("[data-builder-problems]").getByRole("button", { name: "Add a profile photo" }).click();
  await expect(open).toContainText("Upload a picture");
  await back(0);
  // The cover, and a drawer on top of a drawer: Files over the picture's menu.
  await builder.locator('[data-image-slot="cover"]').getByRole("button", { name: "Add cover" }).click();
  await expect(open).toHaveCount(1);
  await back(0);
  await builder.locator('[data-image-slot="cover"]').getByRole("button", { name: "Add cover" }).click();
  await page.getByRole("button", { name: "Choose from Files" }).click();
  await expect(open).toContainText("Upload a picture");
  await expect(open).toHaveCount(1);
  await back(0);
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="form"]').click();
  await expect(page.locator("[data-form-chooser]")).toBeVisible();
  await back(0);
  await builder.locator("[data-bio-more]").click();
  await back(0);
  // A picture inside a block: the block's drawer, then the Files picker over it.
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="gallery"]').click();
  const block = page.locator("[data-builder-drawer]");
  await expect(block).toBeVisible();
  await back(0);
  // Focus goes back to what opened a drawer.
  await builder.locator('[data-builder-section="design"]').click();
  await page.keyboard.press("Escape");
  await expect(builder.locator('[data-builder-section="design"]')).toBeFocused();
  await page.locator("[data-builder-publish]").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-builder-publish]")).toBeFocused();
  // Nothing open: Back leaves.
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/home$`));
});

test("no Back press is wasted after a reload with a drawer open, or after Settings from a drawer", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Entry Church", audience: "church" } })).json()).tenantId as string;
  const home = new RegExp(`/workspaces/${tenant}/home$`), builder = page.locator("[data-builder-screen]");
  await page.goto(`/workspaces/${tenant}/home`);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await builder.locator('[data-builder-section="design"]').click();
  await expect(page.locator('[data-builder-panel="design"]')).toBeVisible();
  await page.reload();
  await expect(builder).toBeVisible();
  await page.waitForTimeout(500);
  await page.goBack();
  await expect(page).toHaveURL(home);

  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await builder.locator('[data-builder-section="details"]').click();
  await page.getByRole("link", { name: "Edit details" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  await leaveSettings(page);
  const panel = page.locator('[data-builder-panel="details"]');
  await expect(panel).toBeVisible();
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(builder).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(home);
});

test("closing Settings never draws the editor anew: typed words stay, and a saved fact still reaches the preview", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Words Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]"), bio = page.getByLabel("Short bio (one line)"), settings = page.getByRole("dialog", { name: "Settings", exact: true });
  // Every read after Settings is slow, as on a poor line.
  await page.route(`**/api/workspaces/${tenant}/link-in-bio?facts=1`, async (route) => { await new Promise((resolve) => setTimeout(resolve, 3000)); await route.continue(); });
  for (const save of [false, true]) {
    await builder.locator('[data-builder-section="profile"]').click();
    await bio.fill(save ? "Typed before a real save" : "Typed and not saved");
    await page.keyboard.press("Escape");
    await builder.locator('[data-builder-section="details"]').click();
    await page.getByRole("link", { name: "Edit details" }).click();
    await expect(page).toHaveURL(/settings=ministry/);
    expect(new URL(page.url()).searchParams.has("step")).toBe(false);
    await expect(settings).toBeVisible();
    if (save) {
      const version = (await (await page.request.get(`/api/workspaces/${tenant}/profile?details=1`)).json()).version as number;
      expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version, details: { description: "Synthetic Fellowship of Words" } } })).ok()).toBe(true);
    }
    await leaveSettings(page);
    await page.keyboard.press("Escape");
    await builder.locator('[data-builder-section="profile"]').click();
    await page.waitForTimeout(4000);
    await expect(bio).toHaveValue(save ? "Typed before a real save" : "Typed and not saved");
    await page.keyboard.press("Escape");
  }
  // The fact saved in Settings is in the preview's About without a reload.
  await builder.getByRole("button", { name: "Add About" }).click();
  await page.keyboard.press("Escape");
  await page.locator("[data-bio-preview-open]").click();
  await expect(page.locator("[data-bio-preview-page] [data-bio-about]")).toContainText("Synthetic Fellowship of Words");
});

