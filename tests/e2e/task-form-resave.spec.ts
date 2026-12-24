import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The form can be opened again before the list behind it has refreshed. The second save must keep the first one's values and version,
// and a change made by someone else is still refused. The refresh is held back here, so the race happens every time.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("Saving a task again before the list refreshes keeps the first save", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Riverside Chapel", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/crm/tasks`;
  const me = ((await (await page.request.get(`${api}?assignee=any`)).json()).members as { id: string }[])[0].id;
  const made = await (await page.request.post(api, { headers: { origin }, data: { title: "Prepare Sunday", assigneeUserId: me } })).json() as { id: string };
  const read = async () => await (await page.request.get(`${api}/${made.id}`)).json() as { title: string; body: string; version: number };

  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const row = page.locator("main li, main tr", { hasText: "Prepare" }).filter({ visible: true });
  const form = page.getByRole("dialog").filter({ has: page.locator("#task-title") });
  const openForm = async () => { await row.getByRole("button", { name: /Edit/ }).click(); await expect(form).toBeVisible(); };
  const save = () => form.getByRole("button", { name: /^Save/ }).click();

  await openForm();
  // Every refresh of the page's data waits, so the row keeps the old version.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.pathname.endsWith("/crm/tasks") && !url.pathname.startsWith("/api/"), async (route) => { await held; await route.continue(); });
  await form.getByLabel("Title").fill("Prepare the Sunday service");
  await save();
  await expect(form).toBeHidden();

  await openForm();
  await expect(form.getByLabel("Title")).toHaveValue("Prepare the Sunday service");
  await form.getByLabel(/^Details/).fill("Bring the notices");
  await save();
  await expect(form).toBeHidden();
  expect(await read()).toMatchObject({ title: "Prepare the Sunday service", body: "Bring the notices" });

  // Someone else's change in between is still refused.
  const now = await read();
  expect((await page.request.patch(`${api}/${made.id}`, { headers: { origin }, data: { title: "Changed by a colleague", version: now.version } })).ok()).toBe(true);
  await openForm();
  await form.getByLabel(/^Details/).fill("Overwrite");
  await save();
  await expect(form.getByRole("alert")).toBeVisible();
  expect(await read()).toMatchObject({ title: "Changed by a colleague", body: "Bring the notices" });
  release();
});

for (const [from, to] of [[834, 1194], [1194, 834]]) test(`Turning a tablet from ${from} wide keeps what was typed in the task form`, async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: from, height: from === 834 ? 1194 : 834 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Riverside Chapel", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const form = page.locator('[data-quick-create="task"]');
  await expect(async () => {
    await page.getByRole("button", { name: "Add task" }).filter({ visible: true }).first().click();
    await expect(form).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await form.getByLabel("Title").fill("Typed before turning");
  await form.getByRole("button", { name: "More details" }).click();
  await form.getByLabel(/^Notes/).fill("And these notes");
  await page.setViewportSize({ width: to, height: from === 834 ? 834 : 1194 });
  await expect(form.getByLabel("Title")).toHaveValue("Typed before turning");
  await expect(form.getByLabel(/^Notes/)).toHaveValue("And these notes");
  await form.getByRole("button", { name: "Create task" }).click();
  await expect(form).toBeHidden();
});
