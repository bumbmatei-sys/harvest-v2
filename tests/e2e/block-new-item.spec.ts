import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// "New event" and "New article" inside a block leave the page editor. What was typed is saved first (or the person is asked), and coming back opens the
// same block. Phone and computer. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const expect = check.configure({ timeout: 30_000 });

const kinds = [
  { type: "events", id: "block001", name: "Events", button: "New event", to: /\/events\/new$/ },
  { type: "articles", id: "block002", name: "Articles", button: "New article", to: /\/blog\/[0-9a-f-]{36}$/ },
] as const;

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`new event and new article keep what was typed (${width})`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    const headers = { origin }, phone = width < 768;
    const created = await page.request.post("/api/workspaces", { headers, data: { name: "Harbour Light Church", audience: "church" }, timeout: 120_000 });
    expect(created.ok(), await created.text()).toBe(true);
    const tenant = (await created.json() as { tenantId: string }).tenantId, api = `/api/workspaces/${tenant}`;
    const read = async () => await (await page.request.get(`${api}/link-in-bio`)).json();
    const owned = await read();
    const saved = await page.request.put(`${api}/link-in-bio`, { headers, data: { version: owned.version, handle: `keep-${width}-${Date.now().toString(36)}`, definition: { ...owned.draft, name: "Harbour Light Church",
      blocks: kinds.map((kind) => ({ type: kind.type, id: kind.id, hidden: false, tab: "home", title: kind.name, mode: "latest", slugs: [], seeAll: true })) } } });
    expect(saved.ok(), await saved.text()).toBe(true);
    const posts = async () => ((await (await page.request.get(`${api}/blog`)).json()) as { posts: unknown[] }).posts.length;

    const fieldsOf = async (kind: typeof kinds[number], open: boolean) => {
      if (phone) { if (open) await page.getByRole("button", { name: new RegExp(`^${kind.name}`) }).first().click(); return page.locator("[data-builder-drawer]"); }
      if (open) await page.getByRole("button", { name: "Links and blocks" }).first().click();
      return page.locator(`[data-bio-row="${kind.id}"]`);
    };
    for (const kind of kinds) {
      await page.goto(`/workspaces/${tenant}/link-in-bio`);
      const fields = await fieldsOf(kind, true), title = `${kind.name} at the harbor`;
      await fields.getByLabel("Title", { exact: true }).fill(title);
      await fields.locator("[data-article-new]").click();
      await expect(page).toHaveURL(kind.to, { timeout: 120_000 });
      expect((await read()).draft.blocks.find((block: { id: string }) => block.id === kind.id).title).toBe(title);
      // Back in the editor: the same block is open, with what was typed.
      await page.goBack();
      const again = await fieldsOf(kind, false);
      await expect(again.getByLabel("Title", { exact: true })).toHaveValue(title, { timeout: 120_000 });
    }
    expect(await posts()).toBe(1);

    // Where the page cannot be saved (another block has a bad address), the person is asked, and staying makes no draft.
    const now = await read();
    await page.goto(`/workspaces/${tenant}/link-in-bio`);
    const fields = await fieldsOf(kinds[1], true);
    await page.evaluate((key) => sessionStorage.removeItem(key), `harvest-bio-return:${tenant}`);
    await page.route(`**/api/workspaces/${tenant}/link-in-bio`, (route) => route.request().method() === "PUT" ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : route.continue());
    await fields.getByLabel("Title", { exact: true }).fill("Not saved yet");
    await fields.locator("[data-article-new]").click();
    await page.getByRole("button", { name: "Stay" }).click();
    await expect(page).toHaveURL(new RegExp("/link-in-bio"));
    expect(await posts()).toBe(1);
    expect((await read()).version).toBe(now.version);
  });
}
