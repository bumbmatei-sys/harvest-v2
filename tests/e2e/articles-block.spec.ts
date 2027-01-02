import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { tapAdd } from "./helpers/unified-nav";
import { settleForAxe } from "./helpers/settle";

// The Articles block as in the drawings of 24 Dec 2026: latest or chosen in the owner's order, the public page, "See all", and an unpublished article
// leaving the page by itself. Phone and computer, light and dark. Synthetic data only; nothing is sent.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/articles-block";

async function look(page: Page, name: string, widths: [number, number][] = [[390, 844]]) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("a ministry puts articles on its page and a visitor reads them", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  // No script error while writing: a tap on the album block is the editor's own, not a text selection.
  const broken: string[] = [];
  page.on("pageerror", (error) => broken.push(error.message));
  await signIn(page);
  const headers = { origin };
  const ok = async <T = { id: string; version: number }>(method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers, data, timeout: 120_000 });
    expect(response.status(), `${method} ${path} ${await response.text()}`).toBeLessThan(300);
    return await response.json() as T;
  };
  const tenant = (await ok<{ tenantId: string }>("post", "/api/workspaces", { name: "Harbour Light Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, handle = `read-${Date.now().toString(36)}`;
  const titles = ["Learning to rest", "Praying for the harbor team", "What our first year taught us", "Why we eat together before we talk"];
  const made: { id: string; version: number; slug: string }[] = [];
  for (const title of titles) {
    const created = await ok<{ id: string; version: number }>("post", `${api}/blog/posts`, {});
    const slug = `${title.toLowerCase().replace(/\W+/g, "-")}-${handle}`.slice(0, 80);
    const saved = await ok<{ post: { version: number } } & { version: number }>("put", `${api}/blog/posts/${created.id}`, { version: created.version, title, slug,
      excerpt: "A long table did more for our street than a year of invitations.", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We cook and then we listen." }] }] } });
    const version = saved.post?.version ?? saved.version;
    const live = await ok<{ version: number }>("post", `${api}/blog/posts/${created.id}/state`, { action: "publish", version });
    made.push({ id: created.id, version: live.version, slug });
  }

  // Different days, so the order can be seen.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  for (const [index, post] of made.entries()) {
    await admin.query("update blog_posts set version = version + 1, published_at = now() - make_interval(days => $2) where id = $1", [post.id, (made.length - 1 - index) * 6]);
    post.version += 1;
  }
  await admin.end();

  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  await ok("put", `${api}/link-in-bio`, { version: owned.version, handle, definition: { ...owned.draft, name: "Harbour Light Church", blocks: [
    { type: "articles", id: "block001", hidden: false, tab: "home", title: "Articles", mode: "latest", slugs: [], seeAll: true }] } });

  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600); c.fillStyle = "#ffffff"; c.font = "600 240px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HL", 300, 316);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });

  const fields = page.locator("[data-article-block-fields]");
  const openBlock = () => page.getByRole("button", { name: "Articles", exact: true }).click();
  await openBlock();
  await expect(fields.locator("[data-article-latest]")).toHaveCount(3);
  await look(page, "editor-latest");

  const publish = async () => {
    const now = await (await page.request.get(`${api}/link-in-bio`)).json();
    await ok("post", `${api}/link-in-bio/publication`, { action: "publish", version: now.version });
  };
  await publish();
  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const pub = await visitor.newPage(), block = pub.locator("[data-bio-articles]");
  await pub.goto(`/@${handle}`);
  await expect(block.locator("[data-bio-article=feature]")).toContainText("Why we eat together before we talk");
  await expect(block.locator("[data-bio-article=row]")).toHaveCount(2);
  await expect(block.locator("[data-bio-see-all]")).toBeVisible();
  await look(pub, "page", [[390, 844], [1440, 900]]);
  await block.locator("[data-bio-see-all]").click();
  await expect(pub.locator("[data-blog-card]")).toHaveCount(4, { timeout: 120_000 });
  await expect(pub.getByRole("heading", { level: 1, name: /Harbour Light/ })).toHaveCount(1);
  await look(pub, "all", [[390, 844], [1440, 900]]);
  // Opened directly, "back" goes to the ministry's page, whose address is not the blog's.
  const listPath = new URL(pub.url()).pathname;
  expect(listPath).not.toBe(`/blog/${handle}`);
  const direct = await visitor.newPage();
  await direct.goto(listPath);
  await direct.getByTestId("phone-detail-back").click();
  await expect(direct).toHaveURL(new RegExp(`/@${handle}$`), { timeout: 120_000 });
  await direct.close();

  // Chosen, in the owner's order; "See all" off.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await openBlock();
  await fields.locator('[data-article-mode="chosen"]').click();
  await fields.locator("[data-article-pick]").click();
  const sheet = page.locator("[data-article-choose]");
  await sheet.getByRole("searchbox").fill("first year");
  await expect(sheet.locator("[data-article-option]")).toHaveCount(1);
  await sheet.locator(`[data-article-option="${made[2].slug}"]`).click();
  await sheet.getByRole("searchbox").fill("");
  await sheet.locator(`[data-article-option="${made[0].slug}"]`).click();
  await look(page, "editor-pick");
  await sheet.getByRole("button", { name: "Add 2 articles" }).click();
  await expect(fields.locator("[data-article-chosen]")).toHaveCount(2);
  await expect(fields).toContainText("2 of 3");
  await look(page, "editor-choose");
  await expect(page.locator("[data-article-done]")).toBeInViewport({ ratio: 1 });
  await fields.getByRole("switch").click();
  await expect.poll(async () => (await (await page.request.get(`${api}/link-in-bio`)).json()).draft.blocks[0].seeAll, { timeout: 60_000 }).toBe(false);
  await publish();
  await pub.goto(`/@${handle}`);
  await expect(block.locator("[data-bio-article=feature]")).toContainText("What our first year taught us");
  await expect(block.locator("[data-bio-article=row]")).toHaveCount(1);
  await expect(block.locator("[data-bio-see-all]")).toHaveCount(0);

  // An unpublished article leaves the page by itself, without publishing the page again.
  await ok("post", `${api}/blog/posts/${made[2].id}/state`, { action: "unpublish", version: made[2].version });
  await pub.reload();
  await expect(block.locator("[data-bio-article=feature]")).toContainText("Learning to rest");
  await expect(block.locator("[data-bio-article=row]")).toHaveCount(0);
  await ok("post", `${api}/blog/posts/${made[0].id}/state`, { action: "unpublish", version: made[0].version });
  await pub.reload();
  await expect(pub.locator("[data-bio-articles]")).toHaveCount(0);

  // A mission report stands in the same block, with the number of its photos on the picture.
  const trip = await (await page.request.post(`${api}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Water wells trip", type: "mission_trip" } })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/blog`);
  await expect(page.getByRole("heading", { name: "Articles", exact: true }).or(page.locator("[data-phone-more]")).first()).toBeVisible();
  await tapAdd(page);
  await look(page, "new-kinds");
  await page.locator("[data-new-report]").click();
  await page.locator("[data-blog-trip]").filter({ hasText: "Water wells trip" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/blog/[0-9a-f-]{36}$`), { timeout: 180_000 });
  const report = page.url().split("/").pop()!;
  // Its photo is added in the editor. A signed upload from the browser must not carry the sign-in helper's forwarded-for header.
  await page.context().setExtraHTTPHeaders({});
  await page.locator("[data-album-block]").click();
  const screen = page.locator("[data-album-screen]");
  await expect(screen.locator("[data-album-input]")).toBeEnabled();
  await screen.locator("[data-album-input]").setInputFiles({ name: "well.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#3f7d77"; c.fillRect(0, 0, 640, 480);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await expect(screen.locator("[data-album-tile]")).toHaveCount(1, { timeout: 90_000 });
  // The tile shows before the save returns; wait for the stored photo.
  const kept = async () => ((await (await page.request.get(`${api}/blog/posts/${report}/album`)).json()) as { photos: { fileId: string }[] }).photos;
  await expect.poll(async () => (await kept()).length, { timeout: 90_000 }).toBe(1);
  const file = { id: (await kept())[0].fileId };
  const draft = (await (await page.request.get(`${api}/blog/posts/${report}`)).json()) as { post: { version: number; campaignId?: string } };
  const titled = await ok<{ version: number }>("put", `${api}/blog/posts/${report}`, { version: draft.post.version, title: "Our week in the valley", slug: `valley-${handle}`, coverFileId: file.id,
    body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We arrived on Monday." }] }, { type: "blogAlbum" }] } });
  await ok("post", `${api}/blog/posts/${report}/state`, { action: "publish", version: titled.version, namesChecked: true });
  expect(trip.id).toBeTruthy();

  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await openBlock();
  await fields.locator('[data-article-mode="latest"]').click();
  await fields.locator('[data-article-show="reports"]').click();
  await expect(fields.locator("[data-article-latest]")).toHaveCount(1);
  await expect(fields.locator("[data-photo-mark]")).toContainText("Mission report, 1 photo");
  // The drawer scrolls under its "Done" button: bring the last control clear of it before the audit.
  await page.locator("#tab-block001").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await look(page, "editor-show");
  await expect.poll(async () => (await (await page.request.get(`${api}/link-in-bio`)).json()).draft.blocks[0].show, { timeout: 60_000 }).toBe("reports");
  await publish();
  await pub.goto(`/@${handle}`);
  await expect(block.locator("[data-bio-article]")).toHaveCount(1);
  await expect(block.locator("[data-bio-article=feature]")).toContainText("Our week in the valley");
  await expect(block.locator("[data-photo-mark]")).toHaveCount(1);
  await look(pub, "page-report", [[390, 844], [1440, 900]]);

  // With both kinds public, "See all" offers the chips.
  await pub.goto(listPath);
  const kinds = pub.locator("[data-blog-kinds]");
  await expect(kinds.getByRole("link")).toHaveText(["All", "Articles", "Mission reports"]);
  await expect(pub.locator("[data-blog-card]")).toHaveCount(3);
  await look(pub, "all-kinds", [[390, 844], [1440, 900]]);
  await kinds.getByRole("link", { name: "Mission reports" }).click();
  await expect(pub.locator("[data-blog-card]")).toHaveCount(1, { timeout: 120_000 });
  await kinds.getByRole("link", { name: "Articles" }).click();
  await expect(pub.locator("[data-blog-card]")).toHaveCount(2, { timeout: 120_000 });
  await visitor.close();
  expect(broken).toEqual([]);
});
