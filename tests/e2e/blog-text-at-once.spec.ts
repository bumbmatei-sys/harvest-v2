import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// An article's words are on the screen before the editor is ready, in the same letters, and the editor then takes their place. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

test("the words of an article come with the page", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/blog/posts`;
  const made = await (await page.request.post(api, { headers, data: {} })).json() as { id: string; version: number };
  const saved = await page.request.put(`${api}/${made.id}`, { headers, data: { version: made.version, title: "Youth night", slug: `youth-${Date.now().toString(36)}`, excerpt: "",
    body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Bring a friend <b>on Friday</b>." }] }] } } });
  expect(saved.status(), await saved.text()).toBeLessThan(300);
  const address = `/workspaces/${tenant}/blog/${made.id}`;
  // The page as the server sends it, before any script has run. Typed marks stay words.
  const sent = await (await page.request.get(address)).text();
  expect(sent).toContain("Bring a friend &lt;b&gt;on Friday&lt;/b&gt;.");
  expect(sent).toContain("data-docs-still");
  await page.goto(address);
  await expect(page.locator("[data-blog-body] .ProseMirror")).toContainText("Bring a friend <b>on Friday</b>.");
  await expect(page.locator("[data-docs-still]")).toHaveCount(0);
});
