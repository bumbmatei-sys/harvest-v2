import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// Subtasks and repeat on screen: entered in the task form, ticked in the phone's task sheet, shown on the row, and never wiped by an
// edit that does not touch them. Synthetic data only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R4_SHOTS ?? "audit-shots";
type Detail = { repeat: string; subtasks: { title: string; done: boolean }[] };

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`Task subtasks and repeat at ${width}`, async ({ page }) => {
    test.skip(width < 1024 && !unifiedNavOn, "the task sheet ships with the unified menu");
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Riverside Chapel", audience: "church" } })).json()).tenantId as string;
    const api = `/api/workspaces/${tenant}/crm/tasks`;
    const me = ((await (await page.request.get(`${api}?assignee=any`)).json()).members as { id: string }[])[0].id;
    const made = await (await page.request.post(api, { headers: { origin }, data: { title: "Prepare Sunday", assigneeUserId: me, dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString() } })).json() as { id: string };
    const read = async () => await (await page.request.get(`${api}/${made.id}`)).json() as Detail;
    const row = page.locator("main li, main tr", { hasText: "Prepare Sunday" }).filter({ visible: true });
    const form = page.getByRole("dialog").filter({ has: page.locator("#task-title") });
    const openForm = async () => {
      if (width < 1024) { await row.locator("[data-task-row-open]").click(); await page.getByRole("dialog", { name: "Task" }).getByRole("button", { name: "Edit task" }).click(); }
      else await row.getByRole("button", { name: /Edit/ }).click();
      await expect(form).toBeVisible();
    };

    await page.goto(`/workspaces/${tenant}/crm/tasks`);
    await openForm();
    await form.getByLabel("Repeat").selectOption("weekly");
    for (const [index, title] of ["Print the notices", "Set the chairs"].entries()) {
      await form.getByRole("button", { name: "Add subtask" }).click();
      await form.getByRole("textbox", { name: `Subtask ${index + 1}` }).fill(title);
    }
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      expect.soft((await new AxeBuilder({ page }).include("#task-title").analyze()).violations.map((v) => v.id)).toEqual([]);
      expect.soft((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations.map((v) => v.id), `form ${mode} axe`).toEqual([]);
      await page.screenshot({ path: `${dir}/task-form-subtasks-${width}-${mode}.png` });
    }
    await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
    await form.getByRole("button", { name: /^Save/ }).click();
    await expect(form).toBeHidden();
    await expect.poll(async () => { const task = await read(); return [task.repeat, ...task.subtasks.map((item) => item.title)]; }).toEqual(["weekly", "Print the notices", "Set the chairs"]);
    if (width < 1024) {
      await expect(row).toContainText("Repeats weekly");
      await row.locator("[data-task-row-open]").click();
      const sheet = page.getByRole("dialog", { name: "Task" });
      await sheet.getByRole("checkbox", { name: "Print the notices" }).click();
      await expect.poll(async () => (await read()).subtasks.map((item) => item.done)).toEqual([true, false]);
      // The second tick saves under the version the first one returned.
      await sheet.getByRole("checkbox", { name: "Set the chairs" }).click();
      await expect.poll(async () => (await read()).subtasks.map((item) => item.done)).toEqual([true, true]);
      await page.screenshot({ path: `${dir}/task-sheet-subtasks-390.png` });
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    }
    // On desktop a line is ticked in the form.
    else {
      await openForm();
      await form.getByRole("checkbox", { name: "Subtask 1 done" }).click();
      await form.getByRole("button", { name: /^Save/ }).click();
      await expect(form).toBeHidden();
      await expect.poll(async () => (await read()).subtasks.map((item) => item.done)).toEqual([true, false]);
    }
    // An edit of something else leaves the checklist and the repeat as they were.
    const before = await read();
    await page.reload();
    await openForm();
    await expect(form.getByRole("textbox", { name: "Subtask 2" })).toHaveValue("Set the chairs");
    await form.locator("#task-title").fill("Prepare Sunday morning");
    await form.getByRole("button", { name: /^Save/ }).click();
    await expect(form).toBeHidden();
    const after = await read();
    expect(after.repeat).toBe("weekly");
    expect(after.subtasks).toEqual(before.subtasks);

    // Someone else adds a line; the form is reopened on the old row with a slow read. Nothing can be edited until the read answers, and
    // saving under the old row is refused instead of dropping their line.
    await page.reload();
    await expect(row.first()).toBeVisible();
    const current = await (await page.request.get(`${api}/${made.id}`)).json() as { version: number; subtasks: { id: string; title: string; done: boolean }[] };
    expect((await page.request.patch(`${api}/${made.id}`, { headers: { origin }, data: { version: current.version, subtasks: [...current.subtasks.map(({ id, title, done }) => ({ id, title, done })), { title: "Added by someone else", done: false }] } })).ok()).toBe(true);
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/crm/tasks/${made.id}`, async (route) => { if (route.request().method() === "GET") await held; await route.continue(); });
    await openForm();
    await expect(form.getByRole("textbox", { name: "Subtask 1" })).toHaveCount(0);
    release();
    await expect(form.getByRole("textbox", { name: "Subtask 3" })).toHaveValue("Added by someone else");
    await form.getByRole("button", { name: "Remove subtask 2" }).click();
    await form.getByRole("button", { name: /^Save/ }).click();
    await expect(form.getByRole("button", { name: "Reload" })).toBeVisible();
    expect((await read()).subtasks.map((item) => item.title)).toEqual(["Print the notices", "Set the chairs", "Added by someone else"]);
    await page.unroute(`**/crm/tasks/${made.id}`);

    if (width < 1024) {
      // At the narrowest width the form stays inside the dialog and the tick stays round.
      await page.setViewportSize({ width: 320, height: 700 });
      await page.reload();
      await openForm();
      const tick = form.getByRole("checkbox", { name: "Subtask 1 done" });
      await tick.scrollIntoViewIfNeeded();
      const box = (await tick.boundingBox())!;
      expect([Math.round(box.width), Math.round(box.height)]).toEqual([20, 20]);
      expect(await form.evaluate((node) => { const edge = node.getBoundingClientRect().right - parseFloat(getComputedStyle(node).paddingRight) + 13; return [...node.querySelectorAll("form *")].filter((child) => child.getBoundingClientRect().right > edge && child.getBoundingClientRect().width > 1).map((child) => `${child.tagName} ${child.getAttribute("id") ?? child.getAttribute("class")?.slice(0, 80)} ${Math.round(child.getBoundingClientRect().right - edge)}`).slice(0, 12); })).toEqual([]);
      await page.screenshot({ path: `${dir}/task-form-subtasks-320.png` });
    }
  });
}
