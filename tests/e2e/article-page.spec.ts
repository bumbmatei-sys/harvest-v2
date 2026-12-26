// What visitors read, and the writer's choice in the publish step: with and without a cover, phone and computer, light and dark, scale 2. Synthetic data
// only; the cover's stored bytes are stood in for, as the browser-test storage holds none. Nothing is sent.
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { openPublishDrawer } from "./helpers/publish-drawer";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const evidence = process.env.ARTICLE_PAGE_SHOTS ?? "test-results/article-page";
const sizes = [["390", 390, 844], ["1440", 1440, 900]] as const;
const send = (page: Page, method: "post" | "put", url: string, data: unknown, headers: Record<string, string> = {}) => page.request[method](url, { headers: { origin, ...headers }, data });
const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="520"><rect width="1200" height="520" fill="#2f6f8f"/><circle cx="800" cy="300" r="180" fill="#f4b860"/></svg>';

async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload();
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await expect(page.locator("[data-blog-article]")).toBeVisible();
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect(found.map((v) => `${name} ${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}/${scheme} overflow`).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
}

test("the public article: cover, writer only after their yes, the linked fundraiser, more to read", async ({ page }) => {
  test.setTimeout(1_200_000);
  await mkdir(evidence, { recursive: true });
  await page.request.get("/api/auth/ok", { timeout: 180_000 });
  const email = await signIn(page);
  const tenant = (await (await send(page, "post", "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
    await admin.query("update users set name = 'Ruth Okafor' where id = $1", [owner]);
    const api = `/api/workspaces/${tenant}/blog`;
    const handle = (await (await page.request.get(api)).json()).settings.handle as string;
    const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const write = async (title: string, extra: Record<string, unknown> = {}) => {
      const draft = await (await send(page, "post", `${api}/posts`, {})).json() as { id: string; version: number };
      const saved = await (await send(page, "put", `${api}/posts/${draft.id}`, { version: draft.version, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        body: { type: "doc", content: [paragraph("Every Sunday in December, a child lights one candle at the front of the church. It is quiet for a moment, and then we sing."), paragraph("We do it because waiting is easier together.")] }, ...extra })).json() as { version: number };
      expect((await send(page, "post", `${api}/posts/${draft.id}/state`, { action: "publish", version: saved.version })).status()).toBe(200);
      return draft.id;
    };
    const earlier = await write("What to expect on your first visit");
    const article = await write("Why we light a candle");

    // ---- No cover, no writer yet, no summary: a calm cover, the minutes, and the words once ---------------------------------------
    const address = `/blog/${handle}/why-we-light-a-candle`;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address);
    const view = page.locator("[data-blog-article]");
    await expect(view.locator("[data-blog-cover] [data-calm-cover]")).toBeVisible({ timeout: 180_000 });
    await expect(view.getByText("Every Sunday in December")).toHaveCount(1);
    await expect(view.locator("[data-blog-byline]")).toHaveText("1 min read");
    // Whose article it is stands above the title; without a published page it links nowhere.
    await expect(view.locator("div[data-ministry-host]")).toHaveText("GGrace Community Church");
    await expect(page.getByRole("banner")).toHaveCount(0);
    const link = await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio`)).json();
    const bioHandle = `candle-${Date.now().toString(36)}`;
    const kept = await (await send(page, "put", `/api/workspaces/${tenant}/link-in-bio`, { version: link.version, handle: bioHandle, definition: { ...link.draft, name: "Grace Community Church",
      blocks: [{ type: "articles", id: "block001", hidden: false, tab: "home", title: "Articles", mode: "latest", slugs: [], seeAll: true }] } })).json() as { version: number };
    // A page needs a picture before it can be published.
    await page.goto(`/workspaces/${tenant}/link-in-bio`);
    await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
      c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600);
      return canvas.toDataURL("image/png");
    })).split(",")[1], "base64") });
    await page.getByRole("button", { name: "Use picture" }).click();
    await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
    expect(kept.version).toBeGreaterThan(0);
    const now = await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio`)).json() as { version: number };
    const published = await send(page, "post", `/api/workspaces/${tenant}/link-in-bio/publication`, { action: "publish", version: now.version });
    expect(published.status(), await published.text()).toBe(200);
    // Reading an article is not a visit of the ministry's page: its count stays. A visit of the page itself does count, so the count is live.
    const visits = async () => Number((await admin.query("select coalesce(sum(views), 0) as n from bio_page_views where tenant_id = $1", [tenant])).rows[0].n);
    const reader = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36", extraHTTPHeaders: { "x-forwarded-for": "198.51.100.61" } });
    const visitor = await reader.newPage();
    const before = await visits();
    await visitor.goto(address);
    await expect(visitor.locator("a[data-ministry-host]")).toBeVisible({ timeout: 90_000 });
    await visitor.waitForTimeout(3_000);
    expect(await visits()).toBe(before);
    await visitor.goto(`/@${bioHandle}`);
    await expect.poll(visits, { timeout: 30_000 }).toBe(before + 1);
    await reader.close();
    await page.goto(address);
    const host = view.locator("a[data-ministry-host]");
    await expect(host).toContainText("Grace Community Church");
    await expect(host).toHaveAttribute("href", `/@${bioHandle}`);
    await expect(host.locator("img")).toHaveAttribute("src", `/@${bioHandle}/photo`);
    expect((await host.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    const back = page.getByRole("link", { name: /^Back to/ });
    const box = (await back.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
    await audit(page, "plain");

    // ---- The writer's own yes, in the Publish drawer -------------------------------------------------------------------------------
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/blog/${article}`);
    await expect(page.locator("[data-blog-body], [data-blog-state]").first()).toBeVisible({ timeout: 180_000 });
    const drawer = await openPublishDrawer(page);
    const choice = drawer.getByRole("switch", { name: "Show my name on my articles" });
    await expect(choice).not.toBeChecked();
    await choice.click();
    await expect(choice).toBeChecked();
    await page.screenshot({ path: `${evidence}/publish-step-1440-light.png`, fullPage: true });
    expect((await send(page, "put", `${api}/posts/${earlier}/author`, { shown: true })).status()).toBe(200);

    // ---- With a cover, a writer and a linked fundraiser ---------------------------------------------------------------------------
    const cover = randomUUID();
    await admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status) values ($1,$2,$3,$4,'cover.png','image/png',1000,$5,'ready')`,
      [cover, tenant, owner, `workspaces/${tenant}/files/${cover}`, "a".repeat(64)]);
    const current = (await (await page.request.get(`${api}/posts/${article}`)).json() as { post: { version: number; title: string; slug: string; body: unknown } }).post;
    expect((await send(page, "put", `${api}/posts/${article}`, { version: current.version, title: current.title, slug: current.slug, body: current.body, coverFileId: cover })).status()).toBe(200);
    for (const method of [{ kind: "paypal", label: "Give online", url: "https://paypal.me/gracechurch" }])
      expect((await send(page, "post", `/api/workspaces/${tenant}/giving/methods`, { ...method, enabled: true })).ok()).toBe(true);
    const project = (await admin.query("insert into campaigns (tenant_id, owner_user_id, type, name, idempotency_key, fingerprint) values ($1,$2,'conference','Winter kitchen',$3,repeat('a',64)) returning id",
      [tenant, owner, randomUUID()])).rows[0].id as string;
    expect((await send(page, "put", `/api/workspaces/${tenant}/campaigns/${project}/links`, { kind: "article", targetId: article, linked: true })).ok()).toBe(true);
    const fund = await (await send(page, "post", `/api/workspaces/${tenant}/fundraising`, { title: "Kitchen for winter", goalCents: "500000", currency: "USD", campaignId: project },
      { "idempotency-key": randomUUID() })).json() as { id: string; version: number };
    expect((await send(page, "put", `/api/workspaces/${tenant}/fundraising/${fund.id}/page`, { slug: `kitchen-${tenant.slice(0, 8)}`, description: "Warm meals every week until spring.", showAmount: true })).ok()).toBe(true);
    const opened = await (await page.request.get(`/api/workspaces/${tenant}/fundraising/${fund.id}`)).json() as { version: number };
    expect((await page.request.patch(`/api/workspaces/${tenant}/fundraising/${fund.id}`, { headers: { origin }, data: { version: opened.version, action: "open" } })).ok()).toBe(true);

    await page.route("**/blog/*/images/*", (route) => route.fulfill({ contentType: "image/svg+xml", body: picture }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address);
    await expect(view.locator("[data-blog-cover] img")).toBeVisible({ timeout: 180_000 });
    await expect(view.locator("[data-blog-byline]")).toContainText("Ruth Okafor");
    await expect(page.locator("[data-blog-more] li")).toContainText("Ruth Okafor, 1 min read");
    const closing = view.locator("[data-blog-closing]");
    await expect(closing).toContainText("Kitchen for winter");
    await expect(closing.getByRole("link", { name: "Give" })).toHaveAttribute("href", `/give/kitchen-${tenant.slice(0, 8)}`);
    // The heart follows the text closely, and the closing card follows the heart.
    const text = (await view.locator("[data-rich-text]").last().boundingBox())!, heart = (await view.locator("[data-blog-heart]").boundingBox())!;
    expect(heart.y - (text.y + text.height)).toBeLessThan(48);
    expect((await closing.boundingBox())!.y - (heart.y + heart.height)).toBeLessThan(48);
    await audit(page, "full");
  } finally { await admin.end(); }
});
