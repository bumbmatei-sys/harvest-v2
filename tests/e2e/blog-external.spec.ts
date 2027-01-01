import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { openPublishDrawer } from "./helpers/publish-drawer";

const expect = baseExpect.configure({ timeout: 20000 });
// The connected websites in the article's Publish drawer and the blog copies in the Social Planner, against the real routes (the non-production
// Publish gate with the in-memory fake). Connections and blogs are seeded synthetic rows; no sign-in or provider call is made. Worker outcomes are set in
// the local database because no worker runs here. Axe at 1280 and 360 in light and dark.
test.use({ actionTimeout: 20000, reducedMotion: "reduce" });
const evidence = process.env.BLOG_EXTERNAL_SHOTS ?? "docs/screenshots/blog-external";
// Tall viewports so the whole drawer is in the evidence shots.
const sizes = [["phone", 360, 2400], ["desktop", 1280, 1800]] as const;
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });
const put = (page: Page, url: string, data: unknown) => page.request.put(url, { headers: { origin }, data });
const step = (page: Page, name: string) => { const label = new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`);
  return page.getByRole("button", { name: label }).or(page.getByRole("link", { name: label })).or(page.getByRole("tab", { name: label })).first(); };

async function audit(page: Page, name: string, restore: () => Promise<void>) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await restore();
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
      const found = (await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect(found.map((v) => `${name} ${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label}/${scheme} overflow`).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
}
/** Every visible control in the section is at least 44px tall on a phone. */
async function tapTargets(page: Page) {
  await page.setViewportSize({ width: 360, height: 800 });
  // A switch is drawn small; its tap area is widened around it.
  for (const item of await page.locator("[data-blog-external] :is(button:not([role=switch]), a, select, input)").all()) {
    if (!(await item.isVisible())) continue;
    const box = (await item.boundingBox())!;
    expect(box.height, await item.evaluate((el) => el.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(43.5);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

const releaseAfter = releaseSocialConnectionsAfterEach();

test("also publish to connected blogs: empty state, modes, statuses, update, Harvest page off and planner chips", async ({ page }) => {
  test.setTimeout(1_200_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  const email = await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  releaseAfter(tenant);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
    const blogApi = `/api/workspaces/${tenant}/blog`;
    expect((await page.request.get(blogApi)).status()).toBe(200);
    const created = await (await post(page, `${blogApi}/posts`)).json() as { id: string; version: number };
    const title = "Advent hope for every home";
    const body = { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "Advent is a season of waiting with hope. Join us each Sunday as we light the candles together." }] },
      { type: "paragraph", content: [{ type: "text", text: "https://www.youtube.com/watch?v=aqz-KE-bpKQ" }] },
    ] };
    const saved = await (await put(page, `${blogApi}/posts/${created.id}`, { version: created.version, title, slug: "advent-hope", excerpt: "Waiting with hope this Advent.",
      seoTitle: "Advent at Grace", body })).json() as { version: number };
    const editor = `/workspaces/${tenant}/blog/${created.id}`;
    const section = page.locator("[data-blog-external]");
    const openPublish = async () => { await openPublishDrawer(page); await expect(section).toBeVisible(); };
    const main = page.locator("[data-publish-main]");
    /** The drawer's main button, then the drawer again. */
    const saveChanges = async () => { await expect(main).toHaveText("Save changes"); await main.click(); await expect(page.locator("[data-publish-drawer]")).toHaveCount(0); await openPublish(); };

    // ---- Empty state: no connected blog links to the account connections ----------------------------------------------
    await page.goto(editor);
    await openPublish();
    // WordPress and Wix always have their row; with nothing to connect here it says so.
    for (const platform of ["wordpress", "wix"]) await expect(section.locator(`[data-blog-connect="${platform}"]`)).toContainText("Coming soon");
    await audit(page, "publish-empty", openPublish);

    // ---- Connect WordPress or Wix from the article ----------------------------------------------------------------------
    // The browser-test server has no https address, so the server offers nothing here: the offer and the sign-in are played
    // by the browser, and the server side of start, finish and read is covered by the integration tests.
    const options = `**${blogApi}/posts/${created.id}/destinations`;
    await page.route(options, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const real = await route.fetch({ maxRetries: 1 });
      await route.fulfill({ response: real, json: { ...await real.json(), connect: { platforms: ["wordpress", "wix"], unread: [] } } });
    });
    const calls: { action?: string }[] = [];
    let confirmed = false;
    await page.route(`**${blogApi}/destinations`, async (route) => {
      const sent = route.request().postDataJSON() as { action: string };
      calls.push(sent);
      if (sent.action === "start") return route.fulfill({ json: { status: "pending", url: new URL(editor, page.url()).origin + `/workspaces/${tenant}/blog`, attempt: "sealed", expiresAt: new Date(Date.now() + 600_000).toISOString() } });
      return route.fulfill({ json: confirmed ? { status: "authorized", connectionId: randomUUID() } : { status: "pending" } });
    });
    await page.route(`**${blogApi}/destinations/*`, (route) => route.fulfill({ json: { authorization: "authorized", health: "healthy", count: 1 } }));
    await openPublish();
    await page.reload();
    await openPublish();
    await expect(section.locator('[data-blog-connect="wordpress"]')).toContainText("Not connected");
    await audit(page, "publish-connect", openPublish);
    await tapTargets(page);
    // Back from the sign-in page before the blog confirmed: the row offers to finish.
    await section.getByRole("button", { name: "Connect Wix" }).click();
    await page.waitForURL(new RegExp(`/workspaces/${tenant}/blog$`));
    await expect.poll(() => calls.map((call) => call.action)).toEqual(["start", "finish"]);
    await page.goto(editor);
    await openPublish();
    await expect(section.getByRole("button", { name: "Finish connecting Wix" })).toBeVisible();
    // Confirmed: the person is told, and the sign-in is not kept.
    confirmed = true;
    await section.getByRole("button", { name: "Finish connecting Wix" }).click();
    await expect(page.getByText("Wix connected")).toBeVisible();
    await expect(section.getByRole("button", { name: "Connect Wix" })).toBeVisible();
    expect(await page.evaluate((id) => sessionStorage.getItem(`harvest:blog-connect:${id}`), tenant)).toBeNull();
    // Back from the sign-in page after it confirmed: finished without being asked, and returned to the article.
    await section.getByRole("button", { name: "Connect WordPress" }).click();
    await page.waitForURL(new RegExp(`/workspaces/${tenant}/blog$`));
    await page.waitForURL(new RegExp(`/workspaces/${tenant}/blog/${created.id}`));
    // Each arrival asks once: the list, the article, the button; then the second sign-in.
    expect(calls.map((call) => call.action)).toEqual(["start", "finish", "finish", "finish", "start", "finish"]);
    await page.unroute(options);
    await page.unroute(`**${blogApi}/destinations`);
    await page.unroute(`**${blogApi}/destinations/*`);

    // ---- Seeded connections and one blog each (synthetic) --------------------------------------------------------------
    const blogs = { wordpress: "Grace Journal", shopify: "Grace Shop Notes", wix: "Grace Stories", webflow: "Grace Events" } as const;
    const destinations: Record<string, string> = {};
    for (const [platform, name] of Object.entries(blogs)) {
      const connection = randomUUID();
      // The connection guard expects the signed-in person as its creator.
      await admin.query("begin");
      await admin.query("select set_config('app.user_id', $1, true)", [owner]);
      await admin.query(`insert into social_connections (tenant_id,id,provider,platform,external_account_ref,display_name,health,credential_envelope,created_by)
        values ($1,$2,'fake',$3,$4,$5,'healthy',$6,$7)`, [tenant, connection, platform, `e2e-${platform}-${tenant}`, name,
        JSON.stringify({ version: 1, keyId: "e2e", binding: "e2e", iv: "e2e", tag: "e2e", ciphertext: "e2e" }), owner]);
      await admin.query("commit");
      destinations[platform] = (await admin.query(`insert into blog_external_destinations (tenant_id,connection_id,blog_ref,title,platform,health,"authorization")
        values ($1,$2,'main',$3,$4,'healthy','authorized') returning id`, [tenant, connection, name, platform])).rows[0].id as string;
    }

    // The article is scheduled in Harvest, so "Same time" is available.
    const at = new Date(Date.now() + 2 * 86_400_000); at.setUTCHours(9, 0, 0, 0);
    const scheduled = await (await post(page, `${blogApi}/posts/${created.id}/state`, { action: "schedule", version: saved.version, at: at.toISOString() })).json() as { version: number };
    await page.reload();
    await openPublish();
    const row = (platform: keyof typeof blogs) => page.locator(`[data-blog-destination="${platform}"]`);
    await expect(page.locator("[data-blog-destination]")).toHaveCount(4);
    for (const platform of Object.keys(blogs) as (keyof typeof blogs)[]) {
      await expect(row(platform)).toContainText(blogs[platform]);
      await expect(row(platform)).toHaveAttribute("data-status", "none");
      // Connected websites are switched on for an article that is going out.
      await expect(row(platform).getByRole("switch")).toBeChecked();
    }
    // Platform type only: the provider is never named.
    await expect(section).not.toContainText(/zernio/i);
    // Dropped-element warnings come from the server conversion.
    await expect(row("wix").locator("[data-blog-warnings]")).toContainText("Videos become links");
    await expect(row("webflow").locator("[data-blog-warnings]")).toContainText("The excerpt isn't sent");
    await expect(row("wordpress").locator("[data-blog-warnings]")).toContainText("Search title and description aren't sent");
    // A blog without its own scheduler takes no own time and no future same time.
    const webflowMode = row("webflow").getByLabel(/Timing/);
    await expect(webflowMode.locator('option[value="own_time"]')).toBeDisabled();
    await expect(webflowMode.locator('option[value="same_time"]')).toBeDisabled();
    await expect(row("wordpress").getByLabel(/Timing/)).toHaveValue("same_time");

    // ---- Modes: same time, draft and own time go to the queue together with the drawer's main button --------------------
    await row("shopify").getByLabel(/Timing/).selectOption("draft");
    await row("wix").getByLabel(/Timing/).selectOption("own_time");
    // Its own time: the shared date field and a time, on the article's day.
    await row("wix").locator("[data-date-field]").click();
    await expect(page.getByRole("grid", { name: /\d{4}$/ })).toBeVisible();
    const day = page.locator(`[data-day="${at.toISOString().slice(0, 10)}"]`).last();
    if (!(await day.isVisible())) await page.getByRole("button", { name: /next month/i }).click();
    await day.click();
    await row("wix").getByLabel(/Time on/).fill("18:30");
    await saveChanges();
    for (const platform of Object.keys(blogs) as (keyof typeof blogs)[]) await expect(row(platform)).toHaveAttribute("data-status", "queued");
    const deliveries = (await admin.query("select destination_id, mode, requested_at from blog_external_deliveries where tenant_id=$1", [tenant])).rows;
    const modeOf = (platform: string) => deliveries.find((d) => d.destination_id === destinations[platform])?.mode;
    expect([modeOf("wordpress"), modeOf("shopify"), modeOf("wix"), modeOf("webflow")]).toEqual(["same_time", "draft", "own_time", "draft"]);
    expect(new Date(deliveries.find((d) => d.destination_id === destinations.wordpress)!.requested_at).toISOString()).toBe(at.toISOString());
    await audit(page, "publish-queued", openPublish);

    // ---- Worker outcomes (set locally: no worker runs here) ------------------------------------------------------------
    const outcome = async (platform: string, status: string, url: string | null, reason: string | null = null, pushedVersion = scheduled.version) => {
      await admin.query("update blog_external_jobs set finished_at=now(), payload=null where tenant_id=$1 and finished_at is null and delivery_id in (select id from blog_external_deliveries where destination_id=$2)", [tenant, destinations[platform]]);
      await admin.query(`update blog_external_deliveries set status=$2, reason=$3, remote_id=$4, remote_url=$5, pushed_version=$6, content_hash=repeat('a',64), pushed_at=now(), checked_at=now()
        where destination_id=$1`, [destinations[platform], status, reason, status === "failed" ? null : `remote-${platform}`, url, pushedVersion]);
    };
    await outcome("wordpress", "scheduled_on_blog", null);
    await outcome("shopify", "draft_on_blog", null);
    await outcome("wix", "published", "https://stories.example.invalid/advent-hope");
    await outcome("webflow", "failed", null, "unavailable");
    await page.reload();
    await openPublish();
    await expect(row("wordpress").getByText("Scheduled", { exact: true })).toBeVisible();
    await expect(row("shopify").getByText("Draft", { exact: true }).first()).toBeVisible();
    await expect(row("wix").getByText("Published", { exact: true })).toBeVisible();
    await expect(row("webflow").getByText("Failed", { exact: true })).toBeVisible();
    // A failed copy waits to be asked again.
    await expect(row("webflow").getByRole("switch")).not.toBeChecked();
    await expect(row("wix").getByRole("link", { name: "Open copy on Grace Stories" })).toHaveAttribute("href", "https://stories.example.invalid/advent-hope");
    // The copy is current: nothing to send until the article changes.
    await expect(section.getByText("Changes will be sent")).toHaveCount(0);
    await audit(page, "publish-statuses", openPublish);

    // ---- The copy changed: it goes with "Save changes", and only then ----------------------------------------------------
    await page.keyboard.press("Escape");
    await step(page, "Settings and SEO").click();
    await page.getByLabel("Excerpt", { exact: true }).fill("Waiting with hope this Advent, together.");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved.").first()).toBeVisible();
    await openPublish();
    await expect(row("wix")).toContainText("Changes will be sent");
    await expect(row("wordpress")).toContainText("Changes will be sent");
    await admin.query("update blog_external_deliveries set status='changed_on_blog' where destination_id=$1", [destinations.shopify]);
    await page.reload();
    await openPublish();
    await expect(row("shopify").getByText("Changed on blog")).toBeVisible();
    await audit(page, "publish-update", openPublish);
    await tapTargets(page);
    // Left as it is when switched off.
    await row("wordpress").getByRole("switch").click();
    await expect(row("wordpress")).toContainText("Left as it is");
    await saveChanges();
    await expect(row("wix")).toHaveAttribute("data-status", "queued");
    await expect(row("wordpress")).toHaveAttribute("data-status", "scheduled_on_blog");
    const jobs = (await admin.query("select j.operation from blog_external_jobs j join blog_external_deliveries d on (d.tenant_id,d.id)=(j.tenant_id,j.delivery_id) where d.destination_id=$1 and j.finished_at is null", [destinations.wix])).rows;
    expect(jobs).toEqual([{ operation: "update" }]);

    // ---- "On your blog" off: saved with "Save changes"; the article keeps its schedule and copies --------------------------
    const onBlog = page.getByRole("switch", { name: "On your blog" });
    await expect(onBlog).toBeChecked();
    await onBlog.click();
    await expect(onBlog).not.toBeChecked();
    // The WordPress copy still lags behind the article; it is left as it is here.
    await row("wordpress").getByRole("switch").click();
    await saveChanges();
    const stored = await (await page.request.get(`${blogApi}/posts/${created.id}`)).json() as { post: { harvestPage: boolean; status: string } };
    expect(stored.post).toMatchObject({ harvestPage: false, status: "scheduled" });
    await expect(page.getByRole("switch", { name: "On your blog" })).not.toBeChecked();
    await expect(page.locator("[data-blog-destination]")).toHaveCount(4);
    await audit(page, "publish-harvest-page-off", openPublish);

    // ---- Planner: each blog copy has its own chip at its blog time; a chip opens the article ----------------------------
    // WordPress shares the article's time (it is part of the article's card); Wix has its own time the same evening.
    const planner = `/workspaces/${tenant}/social/planner?view=calendar&mode=week&week=${at.toISOString().slice(0, 10)}`;
    const wixChip = () => page.getByRole("button", { name: new RegExp(`Wix copy, Queued, ${title}`) }).first();
    const plannerReady = async () => { await expect(wixChip()).toBeVisible({ timeout: 180_000 }); };
    await page.goto(planner);
    await plannerReady();
    // The copy that goes out with the article is part of the article's card, named there.
    const articleChip = () => page.getByRole("button", { name: new RegExp(`Article, WordPress copy, Scheduled, .*${title}`) }).first();
    await expect(articleChip()).toBeVisible();
    // Desktop evidence of both chips: the 9 AM group opened, then the evening copy.
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" }); await page.reload(); await plannerReady();
      await wixChip().scrollIntoViewIfNeeded(); await settleForAxe(page);
      await page.screenshot({ path: `${evidence}/planner-week-evening-desktop-${scheme}.png` });
      await articleChip().scrollIntoViewIfNeeded(); await settleForAxe(page);
      await page.screenshot({ path: `${evidence}/planner-week-morning-desktop-${scheme}.png` });
    }
    // Phones: the day agenda lists the article and each copy as rows that open the article.
    const phoneReady = async () => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.getByRole("button", { name: new RegExp(`^${at.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}`) }).click();
      // The phone's day shows cards: the article with the blogs it goes to at the same time, and a card of its own for a copy at another time.
      const cards = page.getByTestId("planner-card");
      await expect(cards.filter({ hasText: "WordPress" })).toHaveAttribute("data-kind", "article");
      await expect(cards.filter({ hasText: "Wix" })).toHaveAttribute("data-kind", "copy");
      await expect(cards.filter({ hasText: "Shopify" })).toHaveCount(0);
    };
    await phoneReady();
    await audit(page, "planner-agenda", phoneReady);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    await audit(page, "planner-week", plannerReady);
    await page.goto(`/workspaces/${tenant}/social/planner?view=calendar&mode=month&month=${at.toISOString().slice(0, 7)}`);
    const monthReady = async () => { await expect(page.getByText(new RegExp(`Wix copy, Queued, ${title}`)).first()).toBeAttached({ timeout: 180_000 }); };
    await monthReady();
    await audit(page, "planner-month", monthReady);
    await page.goto(planner);
    await plannerReady();
    await wixChip().click();
    await expect(page).toHaveURL(new RegExp(`${editor}$`), { timeout: 180_000 });

    // ---- Moving the article's time moves the copy that goes out with it (WordPress, "Same time") -------------------------
    const current = async () => (await (await page.request.get(`${blogApi}/posts/${created.id}`)).json() as { post: { version: number; publishAt: string | null; publishedAt: string | null } }).post;
    const wordpress = async () => (await admin.query("select requested_at from blog_external_deliveries where destination_id=$1", [destinations.wordpress])).rows[0].requested_at as Date;
    await outcome("wordpress", "scheduled_on_blog", null, null, (await current()).version);
    await page.reload();
    await openPublish();
    await expect(row("wordpress")).not.toContainText("Changes will be sent");
    await page.locator("[data-publish-drawer]").getByRole("button", { name: /^When/ }).click();
    await page.locator("[data-publish-drawer]").getByLabel("Time", { exact: true }).fill("17:45");
    await expect(row("wordpress")).toContainText("Changes will be sent");
    await saveChanges();
    await expect(row("wordpress")).toHaveAttribute("data-status", "queued");
    expect((await wordpress()).toISOString()).toBe(new Date((await current()).publishAt!).toISOString());
    // The same when the article goes out now instead.
    await outcome("wordpress", "scheduled_on_blog", null, null, (await current()).version);
    await page.reload();
    await openPublish();
    await page.locator("[data-publish-drawer]").getByRole("button", { name: /^When/ }).click();
    await page.locator("[data-publish-drawer]").getByLabel("When", { exact: true }).selectOption("now");
    await expect(row("wordpress")).toContainText("Changes will be sent");
    await main.click();
    await expect(page.locator("[data-publish-drawer]")).toHaveCount(0);
    expect((await wordpress()).toISOString()).toBe(new Date((await current()).publishedAt!).toISOString());
    expect(errors).toEqual([]);
  } finally {
    await admin.end();
  }
});
