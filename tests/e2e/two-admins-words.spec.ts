import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Someone else changed it while the words were being typed: nothing is saved over theirs on its own, and the typed words stay (docs/plans/while-working.md).
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const send = async (method: "get" | "post" | "patch", path: string, data?: object) => {
    const response = await page.request[method](`${api}${path}`, { headers: { origin, "idempotency-key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return response.json();
  };
  return { tenant, send };
}

test("an open field on a person keeps the typed words and does not save over the other value until chosen", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, send } = await ministry(page);
  const { id } = await send("post", "/contacts", { name: "Nils Synthetic" });
  await page.goto(`/workspaces/${tenant}/crm/people/${id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Edit Social handle: Add" }).click();
  const field = page.getByRole("textbox", { name: "Social handle" });
  await send("patch", `/contacts/${id}`, { social: "@theirs", version: (await send("get", `/contacts/${id}`)).version });
  await field.fill("@mine");
  await field.press("Enter");
  await expect(page.getByText("Someone else changed this record")).toBeVisible();
  await page.getByRole("button", { name: "Reload" }).click();
  const clash = page.locator("[data-changed-meanwhile]");
  await expect(clash).toContainText("@theirs");
  await expect(field).toHaveValue("@mine");
  // Leaving the field saves nothing.
  await page.getByRole("heading", { level: 1 }).click();
  await page.waitForLoadState("networkidle");
  const stored = async () => JSON.stringify(await send("get", `/contacts/${id}`));
  expect(await stored()).toContain("@theirs");
  expect(await stored()).not.toContain("@mine");
  await clash.getByRole("button", { name: "Save mine" }).click();
  await expect(page.getByRole("button", { name: "Edit Social handle: @mine" })).toBeVisible();
  expect(await stored()).toContain("@mine");
});

test("a refused campaign task reloads with the typed words kept and the other person's change in place", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, send } = await ministry(page);
  const { id } = await send("post", "/campaigns", { name: "Spring outreach", type: "conference" });
  const made = await send("post", `/campaigns/${id}/boards/tasks`, { board: "general", status: "todo", title: "Book the hall" });
  const task = made.boards.flatMap((board: { tasks: { id: string; version: number }[] }) => board.tasks)[0];
  await page.goto(`/workspaces/${tenant}/campaigns/${id}/boards`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Book the hall" }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  await dialog.getByLabel("Title").fill("Book the big hall");
  await send("patch", `/campaigns/${id}/boards/tasks/${task.id}`, { version: task.version, notes: "Ask for the side door" });
  await dialog.getByRole("button", { name: "Save task" }).click();
  await dialog.getByRole("button", { name: "Reload" }).click();
  await expect(dialog.getByLabel("Title")).toHaveValue("Book the big hall");
  await expect(dialog.getByLabel("Notes")).toHaveValue("Ask for the side door");
  await dialog.getByRole("button", { name: "Save task" }).click();
  await expect(dialog).toBeHidden();
  const view = await send("get", `/campaigns/${id}/boards`);
  expect(view.boards.flatMap((board: { tasks: object[] }) => board.tasks)).toMatchObject([{ title: "Book the big hall", notes: "Ask for the side door" }]);
});
