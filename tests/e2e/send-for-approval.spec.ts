import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// Send for approval as drawn (docs/design/reference/missing-screens, screens-3 "approve"): the owner turns approval on, publishing asks for it, and the planner
// shows it waiting. Fake provider and synthetic data only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
const shots = process.env.APPROVAL_SHOTS ?? "/tmp/approval-shots";
const releaseAfter = releaseSocialConnectionsAfterEach();
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });

for (const [width, height, scheme] of [[390, 844, "light"], [390, 844, "dark"], [1440, 900, "light"], [1440, 900, "dark"]] as const) {
  test(`send for approval at ${width}px, ${scheme}`, async ({ page }) => {
    test.setTimeout(600_000);
    await mkdir(shots, { recursive: true });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    releaseAfter(tenant);
    const api = `/api/workspaces/${tenant}/social`;
    const linked = await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" } });
    expect(linked.status()).toBe(201);
    const account = ((await (await page.request.get(`${api}/connections`)).json()).connections as { id: string }[])[0].id;
    const draft = async (content: string) => (await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, media: [], connectionIds: [account], variants: {} } })).json()).draft.id as string;
    const check = async (name: string) => {
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations;
      expect(found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow`).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    };

    // The owner's switch sits with the accounts.
    await page.goto(`/workspaces/${tenant}/social/accounts`);
    const toggle = page.getByTestId("approval-setting").getByRole("switch", { name: "Posts need approval" });
    await expect(toggle).not.toBeChecked({ timeout: 180_000 });
    await toggle.click();
    await expect.poll(async () => (await (await page.request.get(`${api}/approvals/settings`)).json()).settings.mode).toBe("required");
    await check("setting");

    // Publishing asks for approval instead of sending.
    const first = await draft("Prayer night is Wednesday at seven.");
    await page.goto(`/workspaces/${tenant}/social/compose?draft=${first}`);
    const panel = page.locator("[data-approval-panel]");
    if (width < 1024) {
      await expect(page.getByTestId("phone-schedule")).toBeVisible({ timeout: 180_000 });
      await page.getByTestId("phone-schedule").click();
      await page.getByTestId("phone-schedule-sheet").getByRole("button", { name: "Publish now" }).click();
    } else {
      const more = page.getByRole("button", { name: "More actions" }).last();
      await expect(more).toBeVisible({ timeout: 180_000 });
      await expect.poll(async () => { await more.click(); const item = page.getByRole("menuitem", { name: "Publish now" }); const ready = await item.getAttribute("data-disabled") === null; if (!ready) await page.keyboard.press("Escape"); return ready; }).toBe(true);
      await page.getByRole("menuitem", { name: "Publish now" }).click();
    }
    await expect(panel.getByTestId("approver")).toContainText("Can approve");
    await expect(panel).toContainText("The post waits until one of them says yes.");
    expect((await panel.getByRole("button", { name: "Send for approval" }).boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await check("send");
    await panel.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.getByText("Sent for approval.")).toBeVisible();
    await expect(panel).toHaveCount(0);
    const pending = async () => (await (await page.request.get(`${api}/approvals?status=pending`)).json()).approvals as { draftId: string }[];
    expect((await pending()).map((item) => item.draftId)).toEqual([first]);
    // Nothing went out: the post is still a draft.
    expect((await (await page.request.get(`${api}/drafts/${first}`)).json()).draft.status).toBe("draft");

    // Scheduling asks too: the post is scheduled and held until someone says yes.
    expect((await page.request.post(`${api}/schedules`, { headers: { origin }, data: { name: "Ministry schedule", timezone: "UTC", slots: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, time: "09:00" })) } })).status()).toBe(201);
    const second = await draft("Doors open at half past six.");
    await page.goto(`/workspaces/${tenant}/social/compose?draft=${second}`);
    if (width < 1024) {
      await expect(page.getByTestId("phone-schedule")).toBeVisible({ timeout: 180_000 });
      await page.getByTestId("phone-schedule").click();
      const sheet = page.getByTestId("phone-schedule-sheet");
      const confirm = sheet.getByRole("button", { name: /^Schedule/ });
      await expect(confirm).not.toHaveAttribute("aria-disabled", "true");
      await confirm.click();
    } else {
      const schedule = page.getByRole("button", { name: "Schedule", exact: true });
      await expect(schedule).toBeVisible({ timeout: 180_000 });
      await expect(schedule).not.toHaveAttribute("aria-disabled", "true");
      await schedule.click();
    }
    await panel.getByRole("button", { name: "Send for approval" }).click();
    await expect(panel).toHaveCount(0);
    await expect.poll(async () => (await pending()).map((item) => item.draftId).sort()).toEqual([first, second].sort());
    expect((await (await page.request.get(`${api}/drafts/${second}`)).json()).draft.status).toBe("submitted");
  });
}
