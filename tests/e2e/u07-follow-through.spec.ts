import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U07 follow-through. Synthetic records; nothing is sent. Pictures go to U07_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

for (const width of [390, 1440]) {
  test(`archiving a project shows what is still open and closes none of it at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `through-${randomUUID()}@example.invalid`);
    const headers = { origin };
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { name: "Spring outreach", type: "conference" } })).json()).id as string;
    expect((await page.request.post(`/api/workspaces/${tenant}/campaigns/${project}/boards/tasks`, { headers, data: { title: "Book the hall", board: "general" } })).status()).toBe(201);
    await page.goto(`/workspaces/${tenant}/campaigns/${project}`);
    await expect(async () => {
      await page.locator("[data-project-options]").filter({ visible: true }).click({ timeout: 2_000 });
      await expect(page.getByRole(width === 390 ? "dialog" : "menu")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    if (width === 390) await page.locator("[data-project-sheet]").getByRole("button", { name: /^Archive project/ }).click();
    else await page.getByRole("menuitem", { name: "Archive project" }).click();
    const dialog = page.getByRole(width === 390 ? "dialog" : "alertdialog");
    await expect(dialog).toContainText("Still open: 1 task.");
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-archive-open-work-${width}.png` });
    await dialog.getByRole("button", { name: "Archive project" }).click();
    await expect(page.locator("[data-project-archived-note]")).toBeVisible();
    await page.request.post(`/api/workspaces/${tenant}/campaigns/${project}/archive`, { headers, data: { archived: false } });
    const boards = (await (await page.request.get(`/api/workspaces/${tenant}/campaigns/${project}/boards`)).json()).boards as { tasks: { title: string; status: string }[] }[];
    const tasks = boards.flatMap((board) => board.tasks);
    expect(tasks.find((task) => task.title === "Book the hall")?.status).not.toBe("done");
  });
}
