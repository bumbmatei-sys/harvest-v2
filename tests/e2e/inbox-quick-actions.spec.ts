import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

// Quick actions on a conversation (link a person or a project, make a task) on phone and desktop, and Mark all read with Undo. The non-production fake
// provider's synthetic conversations only; nothing is sent.
const dir = process.env.R4_SHOTS ?? "audit-shots";
const releaseAfter = releaseSocialConnectionsAfterEach();

test("link a person and a project, add a task and undo mark all read", async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}`;
  expect((await page.request.post(`${api}/contacts`, { headers: { origin }, data: { name: "Maria Santos Person" } })).ok()).toBe(true);
  expect((await page.request.post(`${api}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-instagram" } })).status()).toBe(201);
  expect((await page.request.post(`${api}/campaigns`, { headers: { origin, "Idempotency-Key": crypto.randomUUID() },
    data: { type: "conference", name: "Harvest Conference", country: "US", cityRegion: "Example City", startDate: "2099-03-01", endDate: "2099-03-03", timeZone: "UTC", structure: "single" } })).status()).toBe(201);
  const rows = page.getByTestId("row"), markAll = page.getByTestId("mark-all-read");
  await page.goto(`/workspaces/${tenant}/social/inbox`);
  await expect(rows.first()).toBeVisible({ timeout: 90_000 });

  // Mark all read, then Undo: the same conversations are unread again.
  await expect(markAll).toBeEnabled();
  await markAll.click();
  await expect(page.getByText(/marked as read/)).toBeVisible();
  await expect(markAll).toBeDisabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(markAll).toBeEnabled();

  await rows.first().click();
  const actions = page.getByTestId("thread-actions");
  await actions.click();
  await page.waitForTimeout(700);
  // The ••• sheet is titled with the person's name.
  await expect(page.locator("[data-sheet-title]")).toContainText("Maria Santos");
  await page.screenshot({ path: `${dir}/inbox-menu-390.png` });
  await page.getByRole("menuitem", { name: "Link person" }).click();
  const link = page.getByTestId("link-person");
  await expect(link).toHaveAttribute("data-slot", "phone-sheet");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/inbox-link-390.png` });
  await link.getByRole("button", { name: "Choose person" }).click();
  await page.getByRole("option", { name: /Maria Santos Person/ }).click();
  await actions.click();
  await page.getByRole("menuitem", { name: "Linked person" }).click();
  await expect(link.getByRole("link", { name: "Maria Santos Person" })).toBeVisible();
  await page.keyboard.press("Escape");

  await actions.click();
  await page.getByRole("menuitem", { name: "Link project" }).click();
  const project = page.getByTestId("link-project");
  await expect(project).toHaveAttribute("data-slot", "phone-sheet");
  await project.getByRole("button", { name: "Choose project" }).click();
  await page.getByRole("option", { name: "Harvest Conference" }).click();
  await actions.click();
  await page.getByRole("menuitem", { name: "Linked project" }).click();
  await expect(project.getByRole("link", { name: "Harvest Conference" })).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/inbox-project-390.png` });
  await page.keyboard.press("Escape");

  // Create waits for the assignee list; a failed read offers Retry.
  let refuse = true, release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/crm/tasks?assignee=any", async (route) => {
    if (refuse) { await held; await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Something went wrong." }) }); return; }
    await route.continue();
  });
  await actions.click();
  await page.getByRole("menuitem", { name: "Add task" }).click();
  const task = page.getByTestId("conversation-task"), create = task.getByRole("button", { name: "Create task" });
  await expect(create).toBeDisabled();
  release();
  await expect(task.getByRole("alert")).toContainText("Something went wrong.");
  await expect(create).toBeDisabled();
  refuse = false;
  await task.getByRole("button", { name: "Try again" }).click();
  await expect(create).toBeEnabled();
  await page.unroute("**/crm/tasks?assignee=any");
  await task.getByLabel("Title").fill("Call about Sunday");
  // The person making it is the assignee unless they choose otherwise.
  await expect(task.getByLabel("Assignee")).not.toHaveValue("");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/inbox-task-390.png` });
  await task.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Task added")).toBeVisible();

  // Desktop: the same two actions sit in the conversation's action bar, and the task carries the linked person.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("button", { name: "Linked person" })).toBeVisible();
  // A person who is not in People yet is made from the picker and linked (founder: a picker never ends in "none yet").
  await page.getByRole("button", { name: "Linked person" }).click();
  const person = page.getByTestId("link-person");
  await person.getByRole("button", { name: "Choose someone else" }).click();
  await page.locator("[data-create-new]").click();
  const made = page.getByRole("dialog", { name: "New person" });
  await made.getByLabel("Name").fill("Lydia Newcomer");
  await made.getByRole("button", { name: "Add person" }).click();
  await page.getByRole("button", { name: "Linked person" }).click();
  await expect(person.getByRole("link", { name: "Lydia Newcomer" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The project link is removed on desktop.
  await page.getByRole("button", { name: "Linked project" }).click();
  await page.screenshot({ path: `${dir}/inbox-project-1440.png` });
  await project.getByRole("button", { name: "Remove link" }).click();
  await expect(page.getByRole("button", { name: "Link project" })).toBeVisible();
  await page.getByRole("button", { name: "Add task" }).click();
  await task.getByLabel("Title").fill("Send the welcome note");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${dir}/inbox-task-1440.png` });
  await task.getByRole("button", { name: "Create task" }).click();
  await expect(task).toHaveCount(0);
  const saved = (await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { tasks: { title: string; contactName: string | null }[] };
  expect(saved.tasks.map((item) => [item.title, item.contactName]).sort()).toEqual([["Call about Sunday", "Maria Santos Person"], ["Send the welcome note", "Lydia Newcomer"]]);
});
