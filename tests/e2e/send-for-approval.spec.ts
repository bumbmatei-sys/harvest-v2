import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { Client } from "pg";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// Send for approval as drawn (docs/design/reference/missing-screens, screens-3 "approve"): an admin's post goes to the others, who say yes or no; the owner,
// whose own yes counts, just schedules. Fake provider and synthetic data only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
const shots = process.env.APPROVAL_SHOTS ?? "/tmp/approval-shots";
const releaseAfter = releaseSocialConnectionsAfterEach();
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });

for (const [width, height, scheme] of [[390, 844, "light"], [390, 844, "dark"], [1440, 900, "light"], [1440, 900, "dark"]] as const) {
  test(`send for approval at ${width}px, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(600_000);
    await mkdir(shots, { recursive: true });
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    const view = { viewport: { width, height }, colorScheme: scheme, reducedMotion: "reduce" } as const;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    const ownerEmail = await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    releaseAfter(tenant);
    const api = `/api/workspaces/${tenant}/social`, planner = `/workspaces/${tenant}/social/planner`;
    await admin.query("update users set name='Ruth Cole' where email=$1", [ownerEmail]);
    // A second person who writes (an admin), and a third who can also approve.
    const context = await browser.newContext(view);
    const writer = await context.newPage();
    const writerEmail = await signIn(writer);
    const join = async (email: string, name: string) => {
      await admin.query("update users set name=$2 where email=$1", [email, name]);
      await admin.query("insert into workspace_members(tenant_id,user_id,role_id) select $1, id, 'admin' from users where email=$2", [tenant, email]);
    };
    await join(writerEmail, "Daniel Park");
    expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } })).status()).toBe(201);
    const account = ((await (await page.request.get(`${api}/connections`)).json()).connections as { id: string }[])[0].id;
    expect((await page.request.post(`${api}/schedules`, { headers: { origin }, data: { name: "Ministry schedule", timezone: "UTC", slots: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, time: "09:00" })) } })).status()).toBe(201);
    const draft = async (on: Page, content: string) => (await (await on.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, media: [], connectionIds: [account], variants: {} } })).json()).draft.id as string;
    const statusOf = async (id: string) => (await (await page.request.get(`${api}/drafts/${id}`)).json()).draft.status as string;
    const approvals = async (status: string) => (await (await page.request.get(`${api}/approvals?status=${status}`)).json()).approvals as { draftId: string }[];
    const check = async (on: Page, name: string) => {
      await settleForAxe(on);
      const found = (await new AxeBuilder({ page: on }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations;
      expect(found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
      expect(await on.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow`).toBe(true);
      await on.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    };
    const scheduleOn = async (on: Page, id: string) => {
      await on.goto(`/workspaces/${tenant}/social/compose?draft=${id}`);
      if (width < 1024) {
        await expect(on.getByTestId("phone-schedule")).toBeVisible({ timeout: 180_000 });
        await on.getByTestId("phone-schedule").click();
        const confirm = on.getByTestId("phone-schedule-sheet").getByRole("button", { name: /^Schedule/ });
        await expect(confirm).not.toHaveAttribute("aria-disabled", "true");
        await confirm.click();
      } else {
        const schedule = on.getByRole("button", { name: "Schedule", exact: true });
        await expect(schedule).toBeVisible({ timeout: 180_000 });
        await expect(schedule).not.toHaveAttribute("aria-disabled", "true");
        await schedule.click();
      }
    };

    // The owner's switch sits with the accounts.
    await page.goto(`/workspaces/${tenant}/social/accounts`);
    const toggle = page.getByTestId("approval-setting").getByRole("switch", { name: "Posts need approval" });
    await expect(toggle).not.toBeChecked({ timeout: 180_000 });
    await toggle.click();
    await expect.poll(async () => (await (await page.request.get(`${api}/approvals/settings`)).json()).settings.mode).toBe("required");
    await check(page, "setting");

    // One other approver: the sentence names them.
    const first = await draft(writer, "Prayer night is Wednesday at seven.");
    await scheduleOn(writer, first);
    const panel = writer.locator("[data-approval-panel]");
    await expect(panel.getByTestId("approval-waits")).toHaveText("The post waits until Ruth Cole says yes.");
    await expect(panel.getByTestId("approver")).toHaveCount(1);
    await panel.getByRole("button", { name: "Close" }).or(panel.locator("[data-sheet-dismiss]")).first().click();
    await expect(panel).toHaveCount(0);

    // Two others, with their initials.
    const thirdContext = await browser.newContext(view);
    const third = await thirdContext.newPage();
    await join(await signIn(third), "Maria Santos");
    await scheduleOn(writer, first);
    await expect(panel.getByTestId("approver")).toHaveCount(2);
    await expect(panel.getByTestId("approver").first()).toContainText("MS");
    await expect(panel.getByTestId("approval-waits")).toHaveText("The post waits until one of them says yes.");
    await expect(panel.locator("[data-sheet-dismiss]")).not.toBeFocused();
    expect((await panel.getByRole("button", { name: "Send for approval" }).boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await check(writer, "send");
    await panel.getByRole("button", { name: "Send for approval" }).click();
    await expect(writer.getByText("Sent for approval.")).toBeVisible();
    await expect(panel).toHaveCount(0);
    const second = await draft(writer, "Doors open at half past six.");
    await scheduleOn(writer, second);
    await panel.getByRole("button", { name: "Send for approval" }).click();
    await expect.poll(async () => (await approvals("pending")).map((item) => item.draftId).sort()).toEqual([first, second].sort());

    // The approver is told, says yes to one and no to the other.
    // The notice opens the planner on what is waiting.
    const told = (await (await page.request.get(`/api/workspaces/${tenant}/notifications`)).json()) as { items: { source: string; kind: string; href: string }[] };
    const links = told.items.filter((item) => item.source === "social" && item.kind === "requested").map((item) => item.href);
    for (const link of links) expect(link).toContain(`${planner}?view=calendar&waiting=1&approval=`);
    const href = links[0];
    const decide = async (text: string, answer: "Approve" | "Decline") => {
      await page.goto(href);
      const card = page.getByTestId("waiting-sheet").getByTestId("planner-card").filter({ hasText: text }).first();
      await expect(card).toBeVisible({ timeout: 180_000 });
      await card.getByRole("button", { name: answer, exact: true }).click();
      if (answer === "Decline") {
        const why = page.getByRole("dialog");
        await why.getByRole("textbox").fill("Please add the hall name.");
        await why.getByRole("button", { name: /Decline|Send/ }).click();
      }
    };
    // A post for next month and one with no time wait in the same list, and a notice puts its own post first.
    const later = await draft(writer, "Harvest supper next month.");
    const version = (await (await writer.request.get(`${api}/drafts/${later}`)).json()).draft.version as number;
    expect((await writer.request.patch(`${api}/drafts/${later}`, { headers: { origin }, data: { action: "schedule", version, target: { kind: "time", scheduledFor: new Date(Date.now() + 40 * 86_400_000).toISOString(), timezone: "UTC" } } })).ok()).toBe(true);
    expect((await writer.request.post(`${api}/approvals`, { headers: { origin }, data: { draftId: later } })).status()).toBe(201);
    const loose = await draft(writer, "A note with no time.");
    expect((await writer.request.post(`${api}/approvals`, { headers: { origin }, data: { draftId: loose } })).status()).toBe(201);
    const newest = ((await (await page.request.get(`/api/workspaces/${tenant}/notifications`)).json()) as { items: { source: string; kind: string; href: string }[] }).items.filter((item) => item.source === "social" && item.kind === "requested")[0].href;
    await page.goto(newest);
    const sheet = page.getByTestId("waiting-sheet");
    await expect(sheet.getByTestId("planner-card")).toHaveCount(4, { timeout: 180_000 });
    await expect(sheet.getByTestId("planner-card").first()).toContainText("A note with no time.");
    await expect(sheet.getByTestId("planner-card").first()).toContainText("No time yet");
    await expect(sheet.locator("li[data-asked]")).toHaveCount(1);
    await expect(sheet.getByTestId("planner-card").nth(1)).toContainText("Prayer night");
    await expect(sheet.getByTestId("planner-card").nth(3)).toContainText("Harvest supper next month.");
    await check(page, "waiting");

    await decide("Prayer night", "Approve");
    await expect.poll(async () => (await approvals("approved")).map((item) => item.draftId)).toContain(first);
    await decide("Doors open", "Decline");
    await expect.poll(async () => (await approvals("rejected")).map((item) => item.draftId)).toContain(second);

    // The writer sees both answers.
    const feed = (await (await writer.request.get(`/api/workspaces/${tenant}/notifications`)).json()) as { items: { source: string; kind: string }[] };
    expect(feed.items.filter((item) => item.source === "social").map((item) => item.kind).sort()).toEqual(["approved", "rejected"]);

    // The owner's own yes counts: no drawer, the post is simply scheduled.
    const mine = await draft(page, "Welcome on Sunday.");
    await scheduleOn(page, mine);
    await expect.poll(async () => statusOf(mine)).toBe("submitted");
    await expect(page.locator("[data-approval-panel]")).toHaveCount(0);
    expect((await approvals("approved")).map((item) => item.draftId)).toContain(mine);
    await context.close(); await thirdContext.close(); await admin.end();
  });
}
