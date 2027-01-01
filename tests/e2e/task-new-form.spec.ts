import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { pickDay } from "./helpers/date-field";

// One form for a new task: the Tasks page, its address for Create, and Create itself all open the short form, with the rest under More details.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const [width, height] of [[390, 844], [1280, 900]] as const) {
  test(`?create=task opens the new-task form, and More details saves a repeating task linked to a person (${width})`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Task Church", audience: "church" } })).json()).tenantId as string;
    expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Synthetic helper" } })).ok()).toBe(true);
    await page.goto(`/workspaces/${tenant}/crm/tasks?create=task`);
    const form = page.locator('[data-quick-create="task"]');
    await expect(form).toBeVisible();
    await expect(page.locator("#task-title")).toHaveCount(0);
    await form.getByLabel("Title").fill("Synthetic weekly prayer");
    // A day next month, chosen in the shared date field; the saved task has to carry that same day.
    const due = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 14)).toISOString().slice(0, 10);
    await pickDay(form.getByLabel("Due date", { exact: true }), due);
    await form.getByRole("button", { name: "More details" }).click();
    await form.getByLabel("Repeat").selectOption("weekly");
    await form.getByRole("button", { name: "Add subtask" }).click();
    await form.getByRole("textbox", { name: "Subtask 1" }).fill("Print the sheet");
    await form.getByRole("button", { name: "Choose Person" }).click();
    await page.getByRole("option", { name: "Synthetic helper" }).click();
    await form.getByRole("button", { name: "Create task" }).click();
    await expect(form).toHaveCount(0);
    const list = (await (await page.request.get(`/api/workspaces/${tenant}/crm/tasks?assignee=any`)).json()) as { tasks: { id: string; title: string }[] };
    const made = list.tasks.find((task) => task.title === "Synthetic weekly prayer")!;
    const task = (await (await page.request.get(`/api/workspaces/${tenant}/crm/tasks/${made.id}`)).json()) as { repeat: string; dueAt: string; subtasks: { title: string }[] };
    expect(await page.evaluate((at) => new Intl.DateTimeFormat("en-CA").format(new Date(at)), task.dueAt)).toBe(due);
    expect(task.repeat).toBe("weekly");
    expect(task.subtasks.map((item) => item.title)).toEqual(["Print the sheet"]);
    await expect(page.getByText("Synthetic helper").filter({ visible: true }).first()).toBeVisible();
  });
}

test.describe("in Berlin, in the last hour of a year by UTC", () => {
  test.use({ timezoneId: "Europe/Berlin" });
  // The browser is already in January there: the date field opens on the browser's month, whatever the UTC date says.
  test("the date field is paged from the month it shows", async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Task Church", audience: "church" } })).json()).tenantId as string;
    await page.clock.setFixedTime(new Date("2030-12-31T23:30:00Z"));
    await page.goto(`/workspaces/${tenant}/crm/tasks?create=task`);
    const due = page.locator('[data-quick-create="task"]').getByLabel("Due date", { exact: true });
    await pickDay(due, "2031-02-14");
    await expect(due).toHaveAttribute("data-date-field", "2031-02-14");
  });
});
