import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Renaming a document: one's own typing never stands in the way, and somebody else's newer name is said before it is written over.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

async function doc(page: Page, title: string) {
  await signIn(page, `rename-${randomUUID()}@example.invalid`);
  const tenant = ((await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()) as { tenantId: string }).tenantId;
  const api = `/api/workspaces/${tenant}/docs`;
  const made = (await (await page.request.post(api, { headers: { origin }, data: { title } })).json()) as { id: string };
  const rename = async (name: string) => expect((await page.request.patch(`${api}/${made.id}`, { headers: { origin }, data: { title: name } })).ok()).toBe(true);
  const name = async () => ((await (await page.request.get(`${api}/${made.id}`)).json()) as { doc: { title: string } }).doc.title;
  return { tenant, id: made.id, rename, name };
}
const dialog = (page: Page) => page.getByRole("dialog", { name: "Rename doc" });
const fromEditor = async (page: Page) => {
  await page.getByRole("button", { name: "Doc settings" }).click();
  await page.locator("[data-docs-menu]").getByRole("button", { name: "Rename", exact: true }).click();
};

test("the editor: a title just typed does not stand in the way of a rename, and a newer name is said once", async ({ page }) => {
  test.setTimeout(600_000);
  const d = await doc(page, "");
  await page.goto(`/workspaces/${d.tenant}/docs/${d.id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.getByLabel("Page title").fill("Easter plan");
  await fromEditor(page);
  await dialog(page).getByLabel("Doc name").fill("Easter week");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await d.name()).toBe("Easter week");

  await fromEditor(page);
  await d.rename("Their name");
  await dialog(page).getByLabel("Doc name").fill("My name");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("Somebody else renamed this to “Their name”. Save again to use yours.");
  expect(await d.name()).toBe("Their name");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await d.name()).toBe("My name");
});

test("the list behaves the same", async ({ page }) => {
  test.setTimeout(600_000);
  const d = await doc(page, "Sunday plan");
  await page.goto(`/workspaces/${d.tenant}/docs`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  await page.getByRole("button", { name: "Actions for Sunday plan" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await expect(dialog(page).getByLabel("Doc name")).toHaveValue("Sunday plan");
  await d.rename("Their name");
  await dialog(page).getByLabel("Doc name").fill("My name");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("renamed this to “Their name”");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await d.name()).toBe("My name");
});
