import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";

// UI rework R2: the ministry Home body on phones (the founder's navigation reference): four quick cards over the collapsible Favorites, My work, Active
// projects, Recent and Pinned groups, and a Customize Home sheet. Synthetic data and the local test database only. Screenshots go to HOME_SHOTS
// (default audit-shots/, which CI uploads); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the new Home body ships with the unified menu");
const dir = process.env.HOME_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}

test("ministry Home body: quick cards, groups, real task completion, Customize Home, 44px targets, axe light and dark", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0].id;
  const project = await (await post(page, `${api}/crm/task-projects`, { name: "Easter outreach" })).json() as { id: string };
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  expect((await post(page, `${api}/crm/tasks`, { title: "Prepare Sunday update", assigneeUserId: me, dueAt: ago(5), projectId: project.id })).status()).toBe(201);
  expect((await post(page, `${api}/crm/tasks`, { title: "Call the new family", assigneeUserId: me, dueAt: ago(26 * 60), projectId: project.id })).status()).toBe(201);
  const doneTask = await (await post(page, `${api}/crm/tasks`, { title: "Book the hall", assigneeUserId: me, projectId: project.id })).json() as { id: string; version: number };
  expect((await page.request.patch(`${api}/crm/tasks/${doneTask.id}`, { headers: { origin }, data: { status: "done", version: doneTask.version } })).ok()).toBe(true);
  // A project of the Projects screen; the task list above is not one.
  const created = await page.request.post(`${api}/campaigns`, { headers: { origin, "idempotency-key": randomUUID() }, data: { name: "Spring mission", type: "conference" } });
  expect(created.status()).toBe(201);
  const campaign = await created.json() as { id: string };
  expect((await post(page, `${api}/contacts`, { name: "Synthetic Supporter", email: "r2-home@example.invalid" })).ok()).toBe(true);

  await page.goto(`${root}/home`);
  const main = page.locator("main");
  const body = main.locator("[data-ministry-home-body]");
  await expect(body).toBeVisible();
  // Quick cards with real counts, each a link to the real screen.
  const tasks = body.locator('[data-home-quick-card="tasks"]');
  await expect(tasks).toContainText("2");
  await expect(tasks).toContainText("overdue");
  await expect(tasks).toHaveAttribute("href", `${root}/crm/tasks?assignee=me`);
  await expect(body.locator('[data-home-quick-card="followUps"]')).toContainText("0");
  await expect(body.locator('[data-home-quick-card="events"]')).toHaveAttribute("href", `${root}/events`);
  // Groups in the reference's order; no charts on the phone Home.
  await expect(body.getByRole("heading", { level: 2 })).toHaveText(["Favorites", "My work", "Active projects", "Recent", "Pinned"]);
  await expect(main.locator("[data-home-figure]")).toHaveCount(0);
  // Church defaults (the phone grid's apps): People, Calendar, Giving, Communities.
  await expect(body.locator("[data-home-favorite]")).toHaveText(["People", "Calendar", "Giving", "Communities"]);
  // Active projects: the same projects as the Projects screen, each opening its own page; task lists are not projects.
  await expect(body.locator("[data-home-project]")).toHaveCount(1);
  await expect(body.locator("[data-home-project]")).toContainText("Spring mission");
  await expect(body.locator("[data-home-project]")).not.toContainText("%");
  await expect(body.locator("[data-home-project]")).toContainText("No tasks yet");
  await expect(body.locator("[data-home-project] a")).toHaveAttribute("href", `${root}/campaigns/${campaign.id}`);
  await expect(body.locator("[data-home-project]").getByRole("progressbar")).toHaveCount(0);

  // A group folds and opens again.
  const pinned = body.locator('[data-home-group="pinned"]');
  await pinned.getByRole("button", { name: "Pinned" }).click();
  await expect(pinned.getByText("Pin people and projects from their ••• menu")).toBeHidden();
  // Opening again is the last of these two saves: once it is answered, nothing is waiting.
  const opened = page.waitForResponse((response) => response.request().method() === "PUT" && (response.request().postData() ?? "").includes('"collapsedGroups":[]') && response.ok());
  await pinned.getByRole("button", { name: "Pinned" }).click();
  await opened;
  await expect(pinned.getByText("Pin people and projects from their ••• menu")).toBeVisible();
  // Folded groups are saved per person: fold Pinned, reload, it stays folded.
  // Saves go one at a time, so wait for the one that carries the fold, not for an earlier tap's answer.
  const saved = (part: string) => page.waitForResponse((response) => /\/home-layout\/favorites$/.test(response.url()) && response.request().method() === "PUT" && response.ok()
    && (response.request().postData() ?? "").includes(part));
  await Promise.all([saved('"collapsedGroups":["pinned"]'), pinned.getByRole("button", { name: "Pinned" }).click()]);
  await expect(pinned.getByText("Pin people and projects from their ••• menu")).toBeHidden();
  await page.reload();
  await expect(body.locator('[data-home-group="pinned"]').getByText("Pin people and projects from their ••• menu")).toBeHidden();
  await body.locator('[data-home-group="pinned"]').getByRole("button", { name: "Pinned" }).click();
  await expect(body.locator('[data-home-group="pinned"]').getByText("Pin people and projects from their ••• menu")).toBeVisible();

  // Customize Home picks the favorites.
  await body.getByRole("button", { name: "Customize Home" }).last().click();
  const sheet = page.getByRole("dialog", { name: "Customize Home" });
  await expect(sheet).toBeVisible();
  await Promise.all([saved('"favorites":'), sheet.locator('[data-home-customize-app="people"]').click()]);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(body.locator("[data-home-favorite]")).toHaveText(["Calendar", "Giving", "Communities"]);
  // The choice is saved per person: it is still there after a reload.
  await page.reload();
  await expect(body.locator("[data-home-favorite]")).toHaveText(["Calendar", "Giving", "Communities"]);

  // The check completes the real task; the Home no longer lists it after a reload.
  const row = body.locator("[data-home-work-row]").filter({ hasText: "Prepare Sunday update" });
  await row.getByRole("checkbox").click();
  await expect(row.getByRole("checkbox")).toBeChecked();
  await page.reload();
  await expect(body.locator("[data-home-work-row]").filter({ hasText: "Prepare Sunday update" })).toHaveCount(0);
  await expect(body.locator("[data-home-work-row]").filter({ hasText: "Call the new family" })).toBeVisible();
  await expect(body.locator('[data-home-quick-card="tasks"]')).toContainText("1");

  // Every link and button is a 44px target; no text under 12px.
  for (const target of await body.locator("a, button").all()) {
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await target.boundingBox();
    if (!box) continue;
    // A stretched link (the card's whole face) counts: the target is what a tap at its centre, 21px up and down, reaches.
    const hit = await target.evaluate((el, y) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2;
      return [y - 21, y + 21].every((at) => { const found = document.elementFromPoint(x, at); return !!found && (found === el || el.contains(found) || found.closest("a, button") === el); }); }, box.y + box.height / 2);
    expect(hit || box.height >= 44, `${await target.textContent()} ${JSON.stringify(box)}`).toBe(true);
  }
  const small = await body.evaluate((el) => [...el.querySelectorAll("*")].filter((node) => node.childNodes.length && [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
    .filter((node) => parseFloat(getComputedStyle(node).fontSize) < 12).map((node) => node.textContent));
  expect(small).toEqual([]);

  await main.evaluate((el) => el.scrollTo(0, 0));
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll("*").forEach((el) => { if (el.scrollTop > 0) el.scrollTop = 0; }); });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${mode} overflow`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/ministry-home-390-${mode}.png` });
    // The shell over the Home: the app grid, the account switcher, the account sheet and Customize Home.
    for (const [name, open] of [
      ["app-grid", () => page.locator("[data-app-dock]").getByRole("button", { name: "Open applications" }).click()],
      ["switch-account", async () => { await page.locator("[data-phone-account]").click(); await page.locator("[data-phone-account-sheet]").getByRole("button", { name: /^Switch account/ }).click(); }],
      ["your-account", () => page.locator("[data-phone-account]").click()],
      ["customize-home", () => body.getByRole("button", { name: "Customize Home" }).last().click()],
    ] as const) {
      await open();
      if (name === "app-grid") await expect(page.locator("[data-app-grid]")).toBeVisible(); else await expect(page.getByRole("dialog")).toBeVisible();
      await settleForAxe(page);
      const sheetResult = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(sheetResult.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${mode} ${name} axe`).toEqual([]);
      await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  }
  expect(errors).toEqual([]);
});

test("ministry app grid: no name is cut at the narrowest phones", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-ministry-home-body]")).toBeVisible();
  const tools = page.locator("[data-app-dock]").getByRole("button", { name: "Open applications" }), grid = page.locator("[data-app-grid]");
  // The dock is drawn by the server: a tap before React has attached it does nothing.
  await expect.poll(() => tools.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  for (const width of [390, 375, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await tools.click();
    const labels = grid.locator("[data-app-label]");
    await expect(labels.filter({ hasText: "Communities" })).toBeVisible();
    const cut = await labels.evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 0.5 || node.scrollHeight > node.clientHeight + 1).map((node) => node.textContent));
    expect(cut, `cut names at ${width}`).toEqual([]);
    expect(await grid.evaluate((el) => el.scrollWidth <= el.clientWidth), `grid scrolls sideways at ${width}`).toBe(true);
    await page.keyboard.press("Escape");
    await expect(grid).toHaveCount(0);
  }
});
