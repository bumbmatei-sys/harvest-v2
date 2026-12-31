import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The shared person picker on a phone, in the giving windows: nothing to create while the search runs, the focus stays after Clear, a 44px search,
// and the Create row in view with the keyboard open.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

test("choosing a person on a phone: no early Create, focus after Clear, a 44px search in view", async ({ page }) => {
  test.setTimeout(600_000);
  // A stand-in for the on-screen keyboard: the page is as tall, what can be seen of it is what the test says.
  await page.addInitScript(() => {
    const view = window.visualViewport!, real = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height")!.get!;
    Object.defineProperty(view, "height", { get: () => (window as { seen?: number }).seen ?? real.call(view) });
  });
  await signIn(page, `picker-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${api}${path}`, { headers: { origin, "idempotency-key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  await post("/contacts", { name: "Ruth Cole" });
  const roof = (await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" })).id;

  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/contacts\?q=Ruth/, async (route) => { await held; await route.continue(); });

  await page.goto(`/workspaces/${tenant}/giving/fundraising/${roof}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: "Record gift" }).click();
  const form = page.getByRole("dialog", { name: "Record a confirmed gift" });
  const choose = form.getByRole("button", { name: "Choose person" });
  await choose.click();
  const search = page.getByPlaceholder("Search people"), create = page.locator("[data-create-new]");
  expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // Ruth Cole exists, but the answer is still on its way: nothing is offered that would make her a second time.
  await search.fill("Ruth Cole");
  await expect(page.locator("[cmdk-list]")).toHaveAttribute("aria-busy", "true");
  await expect(create).toHaveCount(0);
  release();
  await expect(page.locator("[cmdk-list]")).toHaveAttribute("aria-busy", "false");
  await expect(create).toHaveCount(0);
  await page.getByRole("option", { name: "Ruth Cole" }).click();
  await expect(form.locator("[data-gift-person]")).toHaveText("Ruth Cole");

  await form.getByRole("button", { name: "Clear person" }).click();
  await expect(choose).toBeFocused();

  // The phone window shrinks to what the keyboard leaves: the search and the Create row stay in view.
  await choose.click();
  await expect(search).toBeFocused();
  await page.evaluate(() => { (window as { seen?: number }).seen = 508; window.visualViewport!.dispatchEvent(new Event("resize")); });
  await search.fill("Nora Hill");
  await expect(create).toBeVisible();
  for (const part of [search, create]) await expect.poll(async () => { const box = (await part.boundingBox())!; return box.y >= 0 && box.y + box.height <= 508; }).toBe(true);
});
