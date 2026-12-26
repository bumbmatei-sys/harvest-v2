import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { openPublishDrawer } from "./helpers/publish-drawer";

// A mission report: written from a project's "…", with an album of many photos, asked about before it is published, and read by a visitor as a grid and a
// full-screen viewer. Synthetic pictures only. Screenshots go to ALBUM_SHOTS when it is set.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const expect = baseExpect.configure({ timeout: 30_000 });
const evidence = process.env.ALBUM_SHOTS;
const headers = { origin };

async function pictures(page: Page, count: number) {
  const out: { name: string; mimeType: string; buffer: Buffer }[] = [];
  for (let index = 0; index < count; index++) {
    const bytes = await page.evaluate(async (n) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480 });
      const draw = canvas.getContext("2d")!;
      draw.fillStyle = `hsl(${n * 41} 45% 62%)`; draw.fillRect(0, 0, 640, 480);
      draw.fillStyle = `hsl(${n * 41} 35% 38%)`; draw.fillRect(0, 300, 640, 180);
      draw.fillStyle = "white"; draw.beginPath(); draw.arc(120 + n * 50, 130, 50, 0, 7); draw.fill();
      const blob = await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!), "image/jpeg", 0.9));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, index);
    out.push({ name: `trip-${index + 1}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(bytes) });
  }
  return out;
}
/** Both themes, at the size the page is now: axe, no sideways scroll, and a picture when asked. */
async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await settleForAxe(page);
    const found = (await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
    expect(found.map((v) => `${name}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}/${scheme} overflow`).toBe(true);
    if (evidence) await page.screenshot({ path: `${evidence}/${name}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("write a mission report with an album, publish it and read it", async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Valley Church ${Date.now().toString(36)}`, audience: "church" } })).json()).tenantId as string;
  const made = await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Water wells trip", type: "mission_trip" } });
  const project = ((await made.json()) as { id: string }).id;
  // A signed upload from the browser must not carry the sign-in helper's forwarded-for header (CORS preflight).
  await page.context().setExtraHTTPHeaders({});

  // From the project's "…".
  await page.goto(`/workspaces/${tenant}/campaigns/${project}`);
  await page.getByRole("button", { name: "Project options" }).click();
  await page.getByRole("menuitem", { name: "Write a mission report" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/blog/[0-9a-f-]{36}$`), { timeout: 180_000 });
  const article = page.url().split("/").pop()!;
  await expect(page.locator("[data-blog-body] .docs-prose")).toBeVisible({ timeout: 180_000 });
  await page.getByLabel("Title", { exact: true }).fill("Our week in the valley");
  await page.getByRole("textbox", { name: "Article text" }).click();
  await page.keyboard.type("We arrived on Monday with two pumps and more questions than answers.");

  // The album: eight photos at once.
  const files = await pictures(page, 8);
  // A report starts with the place for its album.
  await page.locator("[data-album-block]").click();
  await expect(page.locator("[data-album-input]").first()).toBeEnabled();
  await page.locator("[data-album-input]").first().setInputFiles(files);
  const side = page.locator("[data-album-side]");
  await expect(side.locator("[data-album-tile]")).toHaveCount(8, { timeout: 120_000 });
  await expect(page.locator("[data-album-block] img")).toHaveCount(6);
  await side.getByRole("textbox", { name: "Caption for photo 1" }).fill("The first water from the second well.");
  await side.getByRole("textbox", { name: "Caption for photo 1" }).blur();
  await side.getByRole("switch", { name: "Use as the cover" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.").first()).toBeVisible();
  await expect.poll(async () => ((await (await page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}/album`)).json()) as { photos: { caption: string }[] }).photos[0]?.caption).toBe("The first water from the second well.");
  // The keyboard reorders: photo 1 moves one place on.
  const first = () => page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}/album`).then(async (r) => ((await r.json()) as { photos: { name: string }[] }).photos[0].name);
  await side.getByRole("button", { name: "Move photo 1" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(250);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(250);
  await page.keyboard.press("Space");
  await expect.poll(first).toBe("trip-2.jpg");
  await look(page, "editor-desktop");

  // A caption written while another photo is still uploading stays.
  const stored = () => page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}/album`).then(async (r) => ((await r.json()) as { photos: { fileId: string; caption: string }[] }).photos);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api/workspaces/${tenant}/files`, async (route) => { if (route.request().method() === "POST") await held; await route.continue(); });
  // A large photo, as a phone takes it: it is made smaller on the device before it is sent.
  const large = Buffer.from(await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 4000, height: 3000 }), draw = canvas.getContext("2d")!;
    draw.fillStyle = "#3f7d77"; draw.fillRect(0, 0, 4000, 3000);
    return Array.from(new Uint8Array(await (await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!), "image/jpeg", 0.9))).arrayBuffer()));
  }));
  await page.locator("[data-album-side] [data-album-input]").setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer: large });
  await side.getByRole("textbox", { name: "Caption for photo 1" }).fill("Written while uploading");
  await expect.poll(async () => (await stored())[0]?.caption).toBe("Written while uploading");
  release();
  await expect.poll(async () => (await stored()).length, { timeout: 90_000 }).toBe(9);
  expect((await stored())[0].caption).toBe("Written while uploading");
  await page.unroute(`**/api/workspaces/${tenant}/files`);
  await expect.poll(() => side.locator("[data-album-tile] img").nth(8).evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(2560);
  await side.getByRole("button", { name: "Photo 9", exact: true }).click({ position: { x: 60, y: 60 } });
  await side.getByRole("button", { name: "Remove photo" }).click();
  await expect.poll(async () => (await stored()).length).toBe(8);

  // A full ministry: the album says what the server said, not that the file is of the wrong kind or size.
  await page.route(`**/api/workspaces/${tenant}/files`, async (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "This ministry's storage is full.", details: { reason: "storage_full" } }) }) : route.continue());
  await page.locator("[data-album-side] [data-album-input]").setInputFiles(files.slice(0, 1));
  await expect(side.getByRole("alert")).toHaveText("This ministry's storage is full.");
  await page.unroute(`**/api/workspaces/${tenant}/files`);

  // The handle lies over the middle of a small photo: a click on it chooses the photo too.
  await side.getByRole("button", { name: "Move photo 3" }).click();
  await expect(side.getByRole("button", { name: "Photo 3", exact: true })).toHaveAttribute("aria-pressed", "true");
  await side.getByRole("button", { name: "Photo 1", exact: true }).click({ position: { x: 60, y: 60 } });

  // The writer may turn the report back into an article, and into a report again.
  const kind = async () => ((await (await page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}`)).json()) as { post: { kind: string } }).post.kind;
  expect(await kind()).toBe("report");
  for (const [item, next] of [["Make it an article", "article"], ["Make it a mission report", "report"]] as const) {
    await page.locator("[data-blog-menu]").click();
    await page.getByRole("menuitem", { name: item }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(kind).toBe(next);
  }

  // The phone's album screen: the same album, in its own screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-album-block]").click();
  const screen = page.locator("[data-album-screen]");
  await expect(screen.locator("[data-album-tile]")).toHaveCount(8);
  await expect(screen.getByText("8 photos")).toBeVisible();
  // The screen closed by the keyboard with a caption just typed: it is kept.
  await screen.getByRole("textbox", { name: "Caption for photo 1" }).fill("Typed, then closed");
  await page.keyboard.press("Escape");
  await expect(screen).toBeHidden();
  await expect.poll(async () => (await stored())[0].caption).toBe("Typed, then closed");
  // The connection fails just as the screen closes: the words are kept and offered again.
  const album = `**/api/workspaces/${tenant}/blog/posts/${article}/album`;
  await page.route(album, (route) => route.abort());
  await page.locator("[data-album-block]").click();
  await screen.getByRole("textbox", { name: "Caption for photo 1" }).fill("Written where there is no signal");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-album-unsaved]")).toBeVisible();
  await page.unroute(album);
  await page.locator("[data-album-unsaved]").getByRole("button", { name: "Try again" }).click();
  await expect.poll(async () => (await stored())[0].caption).toBe("Written where there is no signal");
  await expect(page.locator("[data-album-unsaved]")).toBeHidden();
  await page.locator("[data-album-block]").click();
  await look(page, "album-phone");
  await screen.getByRole("button", { name: "Done" }).click();
  await expect(screen).toBeHidden();

  // Before publishing, the question. The project is named to readers only when the writer switches it on.
  await page.setViewportSize({ width: 1440, height: 900 });
  const showProject = page.locator("[data-blog-show-project]").getByRole("switch");
  await expect(showProject).not.toBeChecked();
  await showProject.click();
  const drawer = await openPublishDrawer(page);
  await drawer.locator("[data-publish-main]").click();
  await expect(page.getByRole("alertdialog")).toContainText("This report has names and 8 photos.");
  await look(page, "question-desktop");
  await page.getByRole("button", { name: "Yes, publish" }).click();
  await expect(page.getByText("Published.").first()).toBeVisible();

  // A new photo on the published report is asked about; "not yet" leaves the list as it was.
  await page.locator("[data-album-side] [data-album-input]").setInputFiles(await pictures(page, 1));
  await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("alertdialog").getByRole("button", { name: "Not yet, go back" }).click();
  await expect(side.locator("[data-album-tile]")).toHaveCount(8);
  expect((await stored()).length).toBe(8);

  // A visitor reads it.
  const { post } = (await (await page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}`)).json()) as { post: { slug: string } };
  const handle = ((await (await page.request.get(`/api/workspaces/${tenant}/blog`)).json()) as { settings: { handle: string } }).settings.handle;
  const visitor = await (await page.context().browser()!.newContext({ baseURL: origin, reducedMotion: "reduce", viewport: { width: 390, height: 844 } })).newPage();
  await visitor.goto(`/blog/${handle}/${post.slug}`, { timeout: 180_000 });
  await expect(visitor.locator("[data-blog-project]")).toHaveText("Water wells trip");
  await expect(visitor.locator("[data-blog-album-photo]")).toHaveCount(6);
  await expect(visitor.locator("[data-blog-album]")).toContainText("+2");
  await expect.poll(() => visitor.locator("[data-blog-album-photo] img").evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await look(visitor, "report-phone");
  await visitor.locator("[data-blog-album-photo]").nth(2).click();
  await expect(visitor.locator("[data-photo-counter]")).toHaveText("3 of 8");
  await visitor.keyboard.press("ArrowRight");
  await expect(visitor.locator("[data-photo-counter]")).toHaveText("4 of 8");
  // Black in the light theme too.
  expect(await visitor.locator("[data-photo-viewer]").evaluate((el) => { const c = document.createElement("canvas").getContext("2d")!; c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1); const [r, g, b] = c.getImageData(0, 0, 1, 1).data; return Math.max(r, g, b); })).toBeLessThan(60);
  await look(visitor, "viewer-phone");
  await visitor.getByRole("button", { name: "Close" }).click();
  await expect(visitor.locator("[data-photo-viewer]")).toBeHidden();
  await visitor.setViewportSize({ width: 1440, height: 900 });
  await look(visitor, "report-desktop");
  await visitor.locator("[data-blog-album-photo]").first().click();
  await visitor.getByRole("button", { name: "Next photo" }).click();
  await expect(visitor.locator("[data-photo-counter]")).toHaveText("2 of 8");
  await look(visitor, "viewer-desktop");
  await visitor.keyboard.press("Escape");

  // The list of articles says what it is.
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.goto(`/blog/${handle}`);
  await expect(visitor.locator("[data-bio-article]").first()).toContainText("Mission report, 8 photos");
  await look(visitor, "articles-phone");

  // Hearts: signed out, a tap asks to sign in; signed in, one heart, taken back by tapping again.
  await visitor.goto(`/blog/${handle}/${post.slug}`);
  const heart = visitor.locator("[data-blog-heart] button").first();
  await expect(heart).toHaveText("");
  await heart.click();
  await expect(visitor.locator("[data-blog-signin]")).toContainText("Your heart is counted once.");
  await look(visitor, "heart-signin-phone");
  await visitor.getByRole("button", { name: "Not now" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/blog/${handle}/${post.slug}`);
  const mine = page.locator("[data-blog-heart] button").first();
  await expect(mine).toHaveAttribute("aria-pressed", "false");
  await mine.click();
  await expect(mine).toHaveText("1");
  await expect(mine).toHaveAttribute("aria-pressed", "true");
  await look(page, "heart-phone");
  await mine.click();
  await expect(mine).toHaveText("");
  await mine.click();
  await expect(mine).toHaveText("1");
  await page.setViewportSize({ width: 1440, height: 900 });
  // Staff switch them off in Publish.
  await page.goto(`/workspaces/${tenant}/blog/${article}`);
  const again = await openPublishDrawer(page);
  await again.getByRole("switch", { name: "Reactions" }).click();
  await look(page, "reactions-desktop");
  await again.locator("[data-publish-main]").click();
  await expect(page.locator("[data-publish-drawer]")).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.locator("[data-blog-heart]")).toHaveCount(0);

  // Taking the article back closes its photos.
  const picture = `/blog/${handle}/images/${((await (await page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}/album`)).json()) as { photos: { fileId: string }[] }).photos[0].fileId}`;
  expect((await visitor.request.get(picture, { maxRedirects: 0 })).status()).toBeLessThan(400);
  const { post: current } = (await (await page.request.get(`/api/workspaces/${tenant}/blog/posts/${article}`)).json()) as { post: { version: number } };
  expect((await page.request.post(`/api/workspaces/${tenant}/blog/posts/${article}/state`, { headers, data: { action: "unpublish", version: current.version } })).status()).toBe(200);
  expect((await visitor.request.get(picture, { maxRedirects: 0 })).status()).toBe(404);
  await visitor.context().close();
});
