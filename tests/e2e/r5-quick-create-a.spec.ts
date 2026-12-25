import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// Quick create A (navigation reference `form()`): Record gift, Follow-up and Reminder open as real forms over the current page from the phone Create sheet, each over its
// existing service (gifts, tasks). Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the Create sheet rows ship with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    // The attestation checkbox of the Gifts form is a 16px box inside a full-row label (its tap area); everything else is 44px.
    const small = (await smallTouchTargets(page, { scope: "[role=dialog]", heightOnly: true })).filter((line) => line !== "BUTTON  16x16");
    expect.soft(small, `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}
const openCreate = async (page: Page, kind: string) => {
  await page.locator("[data-phone-create]").click();
  await page.locator(`[data-create-kind="${kind}"]`).click();
};

test("Quick create: Record gift, Follow-up and Reminder open in place and save through the existing services", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  expect((await page.request.post(`${api}/contacts`, { headers, data: { name: "Daniel Grant" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/home`);

  // Record gift: the Gifts form over the current page.
  await openCreate(page, "gift");
  const gift = page.getByRole("dialog");
  await expect(gift).toBeVisible();
  await expect(page).toHaveURL(/\/home/);
  await audit(page, "quick-gift");
  // No gift yet: the currency is asked for in view.
  await gift.getByLabel("Currency").selectOption("RON");
  await gift.getByLabel("Amount").fill("150.00");
  // The amount is the sheet's main field (mockup: about 70px); the method is a list that starts on Cash, with Other typed.
  expect((await gift.getByLabel("Amount").boundingBox())!.height).toBeGreaterThanOrEqual(68);
  await expect(gift.getByLabel("Method", { exact: true })).toHaveValue("cash");
  await gift.getByLabel("Method", { exact: true }).selectOption("other");
  await gift.getByLabel("Other method").fill("Mobile money");
  await gift.getByRole("button", { name: "More details" }).click();
  await gift.getByLabel(/^Name/).fill("Maria Santos");
  await gift.getByLabel("Our ministry confirmed this gift outside Harvest.").check();
  // The server records the gift but its answer is lost: the sheet says so, and saving again records nothing twice.
  let lose = true;
  await page.route("**/giving/gifts", async (route) => {
    if (route.request().method() !== "POST" || !lose) return route.continue();
    lose = false; await route.fetch(); await route.abort();
  });
  await gift.getByRole("button", { name: "Record gift" }).click();
  await expect(gift.getByRole("alert")).toContainText("may already be recorded");
  await expect(gift.getByRole("link", { name: "Open Gifts" })).toBeVisible();
  await gift.getByRole("button", { name: "Record gift" }).click();
  await expect(gift).toBeHidden();
  const gifts = await (await page.request.get(`${api}/giving/gifts`)).json() as { entries: { amountCents: string; currency: string; methodLabel: string | null }[] };
  expect(gifts.entries.map((entry) => [String(entry.amountCents), entry.currency, entry.methodLabel])).toEqual([["15000", "RON", "Mobile money"]]);
  // The next gift opens in the newest gift's currency.
  await openCreate(page, "gift");
  await expect(page.getByRole("dialog").getByLabel("Amount · RON")).toBeVisible();
  // The currency stays in its place, already the ministry's: nothing moves when it arrives.
  await expect(page.getByRole("dialog").getByLabel("Currency")).toHaveValue("RON");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // Follow-up: a task linked to the person, "How" as the title's first words.
  await openCreate(page, "followUp");
  const follow = page.getByRole("dialog");
  await expect(follow.getByRole("heading", { name: "Follow-up" })).toBeVisible();
  await follow.getByRole("button", { name: "Choose", exact: true }).click();
  await expect(page.getByRole("option", { name: "Daniel Grant" })).toBeVisible();
  // Enter while a new search is under way takes nobody: the rows still shown belong to the last search.
  let answer = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  await page.route(/\/contacts\?q=/, async (route) => { await held; await route.continue(); });
  const searching = page.getByPlaceholder(/Search people/);
  await searching.fill("zzz");
  await searching.press("Enter");
  await expect(searching).toBeVisible();
  await expect(follow.locator("span#qt-person")).toHaveText("Choose a person");
  answer();
  await page.unrouteAll({ behavior: "wait" });
  // Typing a little, then a little more, then Enter takes the first person: the same row stays in the list, and stays the one Enter takes.
  for (const typed of ["Dan", "Daniel"]) {
    const answered = page.waitForResponse((response) => new URL(response.url()).searchParams.get("q") === typed);
    await searching.fill(typed);
    await answered;
    await expect(page.locator("[cmdk-list]").filter({ visible: true })).toHaveAttribute("aria-busy", "false");
    await expect(page.getByRole("option", { name: "Daniel Grant" })).toHaveAttribute("aria-selected", "true");
  }
  await searching.press("Enter");
  await expect(searching).toBeHidden();
  await expect(follow.locator("span#qt-person")).toHaveText("Daniel Grant");
  await expect(follow.getByLabel("Assigned to")).not.toHaveValue("");
  await follow.getByLabel("How").selectOption("message");
  await follow.getByLabel("What to discuss").fill("the outreach plan");
  await audit(page, "quick-follow-up");
  await follow.getByRole("button", { name: "Schedule follow-up" }).click();
  await expect(follow).toBeHidden();
  const list = await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json() as { tasks: { title: string; contactName: string | null }[] };
  expect(list.tasks.find((task) => task.title === "Message Daniel Grant · the outreach plan")?.contactName).toBe("Daniel Grant");

  // Reminder: a task for me, with the no-alert note.
  await openCreate(page, "reminder");
  const reminder = page.getByRole("dialog");
  await expect(reminder.getByText("No alert will be sent.")).toBeVisible();
  await reminder.getByLabel("Remind me to").fill("Order the welcome packs");
  await audit(page, "quick-reminder");
  await reminder.getByRole("button", { name: "Save reminder" }).click();
  await expect(reminder).toBeHidden();
  const mine = await (await page.request.get(`${api}/crm/tasks`)).json() as { tasks: { title: string }[] };
  expect(mine.tasks.map((task) => task.title)).toContain("Order the welcome packs");
});

test("Quick create: in a ministry with projects, a fund typed under More details keeps the keyboard and is checked against the project", async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { name: "Tanzania outreach", type: "conference" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/home`);
  await openCreate(page, "gift");
  const gift = page.getByRole("dialog");
  await expect(gift.locator("#qg-campaign")).toBeVisible();
  await gift.getByRole("button", { name: "More details" }).click();
  const fund = gift.locator("#qg-other-fund");
  await fund.pressSequentially("Building");
  await expect(fund).toBeFocused();
  await expect(fund).toHaveValue("Building");
  await gift.locator("#qg-campaign").selectOption({ label: "Tanzania outreach" });
  await gift.getByLabel("Amount").fill("10.00");
  // Off until the ministry's confirmation is ticked.
  await expect(gift.getByRole("button", { name: "Record gift" })).toBeDisabled();
  await gift.getByRole("checkbox").check();
  await gift.getByRole("button", { name: "Record gift" }).click();
  await expect(gift.getByRole("alert")).toContainText("not both");
  await expect(fund).toHaveValue("Building");
});
