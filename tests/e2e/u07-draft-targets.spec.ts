import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U07-03: an article made from a project stays a draft until the person has been asked about who it names or shows. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

for (const [width, scheme] of [[390, "light"], [390, "dark"], [1440, "light"], [1440, "dark"]] as const) {
  test(`an article from a project asks about names before publishing at ${width}px ${scheme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page);
    const headers = { origin };
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { name: "Harvest week", type: "conference", description: "Three evenings of teaching." } })).json()).id as string;
    const made = await page.request.post(`/api/workspaces/${tenant}/linked-drafts`, { headers, data: { source: "project", sourceId: project, target: "article", requestId: randomUUID() } });
    expect(made.ok(), await made.text()).toBe(true);
    const { href } = await made.json() as { href: string };
    const status = async () => (await (await page.request.get(`/api/workspaces/${tenant}/blog/posts/${href.split("/").at(-1)}`)).json()).post.status as string;
    await page.goto(href);
    await expect(page.locator("[data-draft-origin]").getByText(/Harvest week/).filter({ visible: true })).toBeVisible();
    const publish = async () => {
      if (width === 390) {
        await page.locator("[data-blog-phone-menu]").click();
        await page.getByRole("menuitem", { name: "Publish now" }).click();
      } else await page.getByRole("button", { name: "Publish now" }).click();
    };
    // The first tap can land before the page is ready: tap again only while no question is open.
    const question = page.locator("[data-names-question], [role=alertdialog]").filter({ visible: true });
    await expect(async () => { if (!await question.isVisible()) await publish(); await expect(question).toContainText("Did everyone named or shown agree?", { timeout: 5_000 }); }).toPass({ timeout: 90_000 });
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-names-question-${width}-${scheme}.png` });
    await question.getByRole("button", { name: "Not yet, keep as draft" }).click();
    await expect(question).toHaveCount(0);
    expect(await status()).toBe("draft");
    await publish();
    await question.getByRole("button", { name: "Yes, publish" }).click();
    await expect.poll(status).toBe("published");
  });
}

for (const width of [390, 1440]) {
  test(`a community discussion started from a project is asked about before it is posted at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page);
    const headers = { origin };
    const send = async (method: "post" | "patch", url: string, data: unknown) => { const response = await page.request[method](url, { headers: { ...headers, "idempotency-key": randomUUID() }, data }); expect(response.ok(), await response.text()).toBe(true); return response.json(); };
    const tenant = (await send("post", "/api/workspaces", { name: "Grace Community Church", audience: "church" })).tenantId as string;
    const project = (await send("post", `/api/workspaces/${tenant}/campaigns`, { name: "Harvest week", type: "conference", description: "Three evenings of teaching." })).id as string;
    const slug = `fellowship-${randomUUID().slice(0, 8)}`, community = await send("post", `/api/workspaces/${tenant}/communities`, { name: "Fellowship", slug });
    const current = await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json();
    await send("post", `/api/workspaces/${tenant}/communities/${community.id}/publish`, { version: current.version, published: true });
    const offered = await (await page.request.get(`/api/workspaces/${tenant}/linked-drafts?source=project&sourceId=${project}`)).json();
    expect(offered.communities).toEqual([{ slug, name: "Fellowship" }]);
    await page.goto(`/communities/${slug}/forum?from=project:${project}`);
    const composer = page.getByRole("dialog").filter({ visible: true });
    await expect(composer.getByRole("textbox").first()).toHaveValue("Harvest week");
    await composer.getByRole("button", { name: "Post", exact: true }).filter({ visible: true }).click();
    const question = page.locator("[data-names-question], [role=alertdialog]").filter({ visible: true });
    await expect(question).toContainText("Did everyone named or shown agree?");
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-discussion-question-${width}.png` });
    await question.getByRole("button", { name: "Not yet, go back" }).click();
    await expect(composer).toContainText("Three evenings of teaching.");
    await composer.getByRole("button", { name: "Post", exact: true }).filter({ visible: true }).click();
    await question.getByRole("button", { name: "Yes, post" }).click();
    await page.waitForURL(new RegExp(`/communities/${slug}/posts/`));
  });
}
