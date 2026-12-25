import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { dir, headers, look, send, today } from "./helpers/journey";

// U02-06: one outreach project end to end. One task seen on Home and in the project, changed once; an event linked; one expense shown the same in the
// project's budget and in Finance, and sent twice counted once; who sees amounts. Synthetic records; nothing is sent or charged.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`U02-06: a project's task, event and expense are one record everywhere, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(500_000);
    await mkdir(dir, { recursive: true });
    const size = { width, height: width === 390 ? 844 : 900 };
    await page.setViewportSize(size);
    await signIn(page, `u02-${randomUUID()}@example.invalid`);
    const me = (await send(page, "get", "/api/auth/get-session")).user.id as string;
    const tenant = (await send(page, "post", "/api/workspaces", { name: "Harbour Outreach", audience: "ministry_nonprofit" })).tenantId as string;
    const root = `/workspaces/${tenant}`, api = `/api${root}`;
    const project = (await send(page, "post", `${api}/campaigns`, { name: "Riverside outreach", type: "local_outreach" })).id as string;
    const made = await send(page, "post", `${api}/campaigns/${project}/boards/tasks`, { title: "Book the tent", board: "general", assigneeId: me, dueDate: today() });
    const shown = async (title: string) => {
      await page.goto(`${root}/home`);
      await expect(page.getByText(title, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await page.goto(`${root}/campaigns/${project}?tab=tasks`);
      await expect(page.getByText(title, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    };
    await shown("Book the tent");
    await send(page, "patch", `${api}/campaigns/${project}/boards/tasks/${made.id}`, { version: made.boards.flatMap((board: { tasks: { id: string; version: number }[] }) => board.tasks).find((item: { id: string }) => item.id === made.id).version, title: "Book the large tent" });
    await shown("Book the large tent");
    await expect(page.getByText("Book the tent", { exact: true })).toHaveCount(0);

    const event = randomUUID(), start = Date.now() + 3 * 86_400_000;
    await send(page, "put", `${api}/events/${event}`, { version: 0, title: "Riverside evening", description: "", timeZone: "Europe/Bucharest", capacity: null, reminderMinutes: null, joinUrl: null,
      startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() });
    await send(page, "put", `${api}/campaigns/${project}/events`, { eventId: event, linked: true });
    await page.goto(`${root}/campaigns/${project}`);
    await expect(page.getByText("Riverside evening").filter({ visible: true }).first()).toBeVisible();

    const expenses = `${api}/campaigns/${project}/budget/expenses`, key = randomUUID();
    const expense = { spentOn: today(), amountCents: "43700", category: "hospitality_food", description: "Tent hire" };
    await send(page, "post", expenses, expense, key);
    await send(page, "post", expenses, expense, key);
    expect((await send(page, "get", `${api}/campaigns/${project}/budget`)).totals.spentCents).toBe("43700");
    const budget = `${root}/campaigns/${project}?tab=budget`, finance = `${root}/giving/ledger`;
    await page.goto(budget);
    await expect(page.getByText("$437").filter({ visible: true }).first()).toBeVisible();
    await look(page, "u02-budget", width);
    await page.goto(finance);
    await expect(page.getByText("Tent hire").filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText("$437").filter({ visible: true }).first()).toBeVisible();
    await look(page, "u02-finance", width);

    const join = async (role: string, grants?: Record<string, string>) => {
      const email = `u02-${role}-${randomUUID()}@example.invalid`;
      const context = await browser.newContext({ viewport: size, reducedMotion: "reduce" }), guest = await context.newPage();
      await signIn(guest, email);
      const invite = await page.request.post(`${api}/invitations`, { headers, data: { email, role, ...(grants ? { grants } : {}) } });
      expect(invite.status(), await invite.text()).toBe(201);
      await guest.goto((await invite.json()).acceptUrl);
      await guest.getByRole("button", { name: "Accept invitation" }).click();
      await expect(guest.getByRole("heading", { name: "Invitation accepted" })).toBeVisible();
      return { guest, context };
    };
    const noEntry = async (guest: typeof page) => {
      await guest.goto(finance);
      await expect(guest.getByText("Tent hire")).toHaveCount(0);
      expect((await guest.request.get(`${api}/giving/ledger`)).status()).toBe(403);
    };
    // Someone who only has tasks: no amount anywhere.
    const helper = await join("collaborator", { tasks: "view" });
    await noEntry(helper.guest);
    await expect(helper.guest.getByText("$437")).toHaveCount(0);
    await helper.guest.goto(budget);
    await expect(helper.guest.getByText("$437")).toHaveCount(0);
    expect((await helper.guest.request.get(`${api}/campaigns/${project}/budget`)).ok()).toBe(false);
    await helper.context.close();
    // A member sees no entry and no description, and the ledger refuses them. The project's totals are shown to members by the founder's decision of 26 Nov.
    const member = await join("member");
    await noEntry(member.guest);
    const view = await (await member.guest.request.get(`${api}/campaigns/${project}/budget`)).json();
    expect(view).toMatchObject({ manage: false, expenses: null, totals: { spentCents: "43700" } });
    await member.context.close();
  });
}
