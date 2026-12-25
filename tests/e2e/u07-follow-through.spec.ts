import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { seedFollowUp } from "./helpers/follow-up";
import { database } from "./helpers/reading-plans";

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
      if (!await page.getByRole(width === 390 ? "dialog" : "menu").isVisible()) await page.locator("[data-project-options]").filter({ visible: true }).click({ timeout: 2_000 });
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

for (const width of [390, 1440]) {
  test(`a follow-up case takes a next action and a due date, shown in the queue at ${width}px`, async ({ page, browser }) => {
    test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `through-${randomUUID()}@example.invalid`);
    const { root, cases } = await seedFollowUp(page, browser, ["Synthetic Person One"]);
    await page.goto(`${root}/connect/follow-up/${cases[0].id}`);
    const plan = page.locator("[data-follow-up-plan]"), openPlan = async () => { if (await plan.count() === 0) await page.locator('[data-case-row="plan"]:visible').click(); await expect(plan).toBeVisible(); };
    await expect(async () => {
      await openPlan();
      const saving = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes("/followup-cases/"), { timeout: 5_000 });
      await plan.getByLabel("Next action").selectOption("call");
      expect((await saving).status()).toBe(200);
      await expect(page.locator("[data-follow-up-plan] select")).toHaveValue("call", { timeout: 2_000 });
      await page.reload();
      await openPlan();
      await expect(plan.getByLabel("Next action")).toHaveValue("call", { timeout: 5_000 });
    }).toPass({ timeout: 90_000 });
    await plan.locator("#follow-up-due").click();
    const calendar = page.locator('[data-slot="popover-content"] [data-slot="calendar"]');
    await expect(calendar).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    // Saved: the fields answer again, and nothing runs off the screen.
    await expect(plan.getByRole("button", { name: "Clear" })).toBeEnabled();
    expect(await page.evaluate(() => [...document.querySelectorAll("[data-follow-up-plan] *")].every((element) => element.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
    // Two quick changes, the page unable to read itself again in between: the second still saves.
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route((url) => url.pathname.endsWith(cases[0].id), async (route) => { if (route.request().headers()["rsc"]) await held; await route.continue(); });
    const save = async (action: string) => {
      const answered = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes("/followup-cases/"));
      await plan.getByLabel("Next action").selectOption(action);
      expect((await answered).status()).toBe(200);
      await expect(plan.getByLabel("Next action")).toBeEnabled();
    };
    await save("meet");
    await save("call");
    await expect(plan.getByRole("alert")).toHaveCount(0);
    release();
    await page.unrouteAll({ behavior: "wait" });
    await page.reload();
    await openPlan();
    await expect(plan.getByLabel("Next action")).toHaveValue("call");
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-follow-up-next-${width}.png`, fullPage: true });
    await page.goto(`${root}/connect/follow-up`);
    await expect(page.getByText(/Call, [A-Z][a-z]{2} \d{1,2}/).filter({ visible: true })).toBeVisible();
    await page.screenshot({ path: `${dir}/u07-follow-up-queue-${width}.png` });
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`a ministry asks from a follow-up and only the person answers, ${scheme}`, async ({ page, browser }) => {
    test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, `through-${randomUUID()}@example.invalid`);
    const { tenantId, root, cases } = await seedFollowUp(page, browser, ["Synthetic Person Two"]);
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const person = await context.newPage();
    await person.emulateMedia({ colorScheme: scheme });
    const email = `asked-${randomUUID()}@example.invalid`;
    await signIn(person, email);
    expect((await person.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "skip" } })).ok()).toBe(true);
    await database(async (admin) => {
      // The account a verified claim would have bound to the response, and two free published communities.
      await admin.query("alter table connect_response_subjects disable trigger user");
      try {
        await admin.query("insert into connect_response_subjects (tenant_id, response_id, user_id) select c.tenant_id, c.response_id, u.id from followup_cases c, users u where c.id = $1 and u.email = $2", [cases[0].id, email]);
      } finally { await admin.query("alter table connect_response_subjects enable trigger user"); }
      for (const name of ["Morning Fellowship", "Young Adults"]) await admin.query("insert into communities (tenant_id, slug, name, status, visibility, pricing) values ($1, $2, $3, 'published', 'listed', 'free')",
        [tenantId, `${name.toLowerCase().replaceAll(" ", "-")}-${randomUUID().slice(0, 8)}`, name]);
    });
    await page.goto(`${root}/connect/follow-up/${cases[0].id}`);
    const card = page.locator("[data-follow-up-offer]"), openOffer = async () => { if (await card.count() === 0) await page.locator('[data-case-row="offer"]:visible').click(); await expect(card).toBeVisible(); };
    for (const name of ["Morning Fellowship", "Young Adults"]) {
      await expect(async () => {
        await openOffer();
        await card.getByLabel("Ask about").selectOption({ label: name });
        await card.getByRole("button", { name: "Ask", exact: true }).click({ timeout: 2_000 });
        await expect(card.getByRole("listitem").filter({ hasText: name })).toContainText("Waiting", { timeout: 10_000 });
      }).toPass({ timeout: 90_000 });
    }
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-offer-case-390-${scheme}.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-offer-case-1440-${scheme}.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });

    await person.goto("/account/welcome");
    await expect(person.locator("[data-home-questions]")).toContainText("2 questions");
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      await person.setViewportSize({ width, height });
      await settleForAxe(person);
      await person.screenshot({ path: `${dir}/u07-questions-home-${width}-${scheme}.png`, fullPage: true });
    }
    await person.locator("[data-home-questions] a").click();
    const questions = person.locator("[data-ministry-questions]");
    await expect(questions).toContainText("Join Morning Fellowship?");
    await settleForAxe(person);
    expect(await person.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await person.screenshot({ path: `${dir}/u07-offer-person-390-${scheme}.png` });
    await person.setViewportSize({ width: 1440, height: 900 });
    await person.screenshot({ path: `${dir}/u07-offer-person-1440-${scheme}.png` });
    await person.setViewportSize({ width: 390, height: 844 });
    // While a question waits the list never says all is read.
    await expect(person.getByText("You're all caught up")).toHaveCount(0);
    const answered = () => person.waitForResponse((response) => response.url().endsWith("/api/account/ministry-questions"));
    await questions.getByRole("listitem").filter({ hasText: "Young Adults" }).getByRole("button", { name: "No", exact: true }).click();
    await expect(questions).toContainText("Answered no");
    // Taken back in time, nothing was said.
    await person.getByRole("button", { name: "Undo" }).click();
    await expect(questions).toContainText("Young Adults");
    // Left during the wait, the No is sent at once and stays said.
    const sent = answered();
    await questions.getByRole("listitem").filter({ hasText: "Young Adults" }).getByRole("button", { name: "No", exact: true }).click();
    await expect(questions).toContainText("Answered no");
    await person.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    expect((await sent).ok()).toBe(true);
    await expect(questions).not.toContainText("Young Adults");
    await questions.getByRole("button", { name: "Yes", exact: true }).click();
    await expect(person).toHaveURL(/\/communities\/morning-fellowship-/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await openOffer();
    await expect(card.getByRole("listitem").filter({ hasText: "Young Adults" })).toContainText("No");
    await expect(card.getByRole("listitem").filter({ hasText: "Morning Fellowship" })).toContainText("Yes");
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-offer-case-answered-1440-${scheme}.png`, fullPage: true });
    await context.close();
  });
}
