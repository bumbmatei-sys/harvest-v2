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

test("a search that fails or hangs says so and can be tried again; a chosen person is never offered for creation", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, `picker-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`/api/workspaces/${tenant}${path}`, { headers: { origin, "idempotency-key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  await post("/contacts", { name: "Ruth Cole" });
  const roof = (await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" })).id;
  // The first "Nora" search gets no answer at all; the first "Omar" search is never answered.
  let dropped = false, silent = false;
  await page.route(/\/contacts\?q=(Nora|Omar)/, async (route) => {
    if (route.request().url().includes("Nora") && !dropped) { dropped = true; await route.abort(); return; }
    if (route.request().url().includes("Omar") && !silent) { silent = true; return; }
    await route.continue();
  });

  await page.goto(`/workspaces/${tenant}/giving/fundraising/${roof}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: "Record gift" }).click();
  const form = page.getByRole("dialog", { name: "Record a confirmed gift" });
  await form.getByRole("button", { name: "Choose person" }).click();
  const search = page.getByPlaceholder("Search people"), create = page.locator("[data-create-new]"), list = page.locator("[data-slot=popover-content]");
  for (const name of ["Nora", "Omar"]) {
    await search.fill(name);
    if (name === "Omar") await expect(list.getByText("Searching…")).toBeVisible();
    await expect(list.getByRole("alert")).toHaveText(/Could not connect/);
    await expect(list.getByText("No people found")).toHaveCount(0);
    await expect(create).toHaveCount(0);
    const again = list.getByRole("button", { name: "Try again" });
    expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await again.click();
    await expect(create).toBeVisible();
    await expect(list.getByRole("alert")).toHaveCount(0);
    await expect(search).toBeFocused();
  }

  await search.fill("Ruth Cole");
  await page.getByRole("option", { name: "Ruth Cole" }).click();
  await form.getByRole("button", { name: "Change person" }).click();
  await search.fill("Ruth Cole");
  await expect(page.locator("[cmdk-list]")).toHaveAttribute("aria-busy", "false");
  await expect(create).toHaveCount(0);
});

test("already chosen is said; while a new search runs the old rows cannot be taken; rows are 44px on a phone", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page, `picker-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`/api/workspaces/${tenant}${path}`, { headers: { origin, "idempotency-key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  await post("/contacts", { name: "Ruth Cole" });
  await post("/contacts", { name: "Daniel Park" });
  const roof = (await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" })).id;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/contacts\?q=Dan/, async (route) => { await held; await route.continue(); });

  await page.goto(`/workspaces/${tenant}/giving/fundraising/${roof}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: "Record gift" }).click();
  const form = page.getByRole("dialog", { name: "Record a confirmed gift" });
  await form.getByRole("button", { name: "Choose person" }).click();
  const search = page.getByPlaceholder("Search people"), list = page.locator("[data-slot=popover-content]"), ruth = page.getByRole("option", { name: "Ruth Cole" });
  await expect(ruth).toBeVisible();
  expect((await ruth.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // The new search has not answered: the old rows stay in sight, and a tap on one takes nothing.
  await search.fill("Dan");
  await expect(list.getByText("Searching…")).toBeVisible();
  const box = (await ruth.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(list).toBeVisible();
  await expect(form.locator("[data-gift-person]")).toHaveText("No person chosen");
  release();
  await page.getByRole("option", { name: "Daniel Park" }).click();
  await expect(form.locator("[data-gift-person]")).toHaveText("Daniel Park");

  await form.getByRole("button", { name: "Change person" }).click();
  await search.fill("Daniel Park");
  await expect(list.getByRole("status")).toHaveText("Daniel ParkAlready chosen");
  // Part of the name still says who is already chosen, so a second Daniel is not made without knowing.
  await search.fill("Dani");
  await expect(list.getByRole("status")).toHaveText("Daniel ParkAlready chosen");
});
