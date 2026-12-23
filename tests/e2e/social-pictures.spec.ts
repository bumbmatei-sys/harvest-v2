// Pictures of the planner and New post for review: 390 and 1440, light and dark, at double sharpness, into SOCIAL_SHOTS (audit-shots/ by default,
// which git ignores). Files are screen-width-theme.png. Fake provider and synthetic data only; nothing is sent.
import { mkdir } from "node:fs/promises";
import { addDays, format, startOfWeek } from "date-fns";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30000, reducedMotion: "reduce", timezoneId: "UTC", deviceScaleFactor: 2 });
const releaseAfter = releaseSocialConnectionsAfterEach();
const shots = process.env.SOCIAL_SHOTS ?? "audit-shots";
const long = "We gather on Sunday at ten for songs, prayer and lunch together. ".repeat(6).trim();

async function shoot(page: Page, screen: string, width: number) {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.setAttribute("data-theme", value); }, theme);
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
    await settleForAxe(page);
    await page.screenshot({ path: `${shots}/${screen}-${width}-${theme}.png`, animations: "disabled" });
  }
  await page.evaluate(() => { document.documentElement.setAttribute("data-theme", "light"); });
}

test("pictures of the planner and New post", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`, root = `/workspaces/${tenant}/social`;
  const connect = async (platform: string) => (await (await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` } })).json()).connection.id as string;
  const twitter = await connect("twitter"), facebook = await connect("facebook");
  const monday = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), 7);
  const at = (day: number, time: string) => `${format(addDays(monday, day), "yyyy-MM-dd")}T${time}:00.000Z`;
  const post = async (content: string, connectionIds: string[], when: string) => {
    const created = await (await page.request.post(`${api}/drafts`, { headers: { origin }, data: { type: "post", content, media: [], connectionIds, variants: {} } })).json();
    expect((await page.request.patch(`${api}/drafts/${created.draft.id}`, { headers: { origin }, data: { action: "schedule", version: created.draft.version, target: { kind: "time", scheduledFor: when, timezone: "UTC" } } })).status()).toBe(200);
    return created.draft.id as string;
  };
  const texts = ["Christmas Eve service tomorrow at 18:00.", "Thank you to everyone who packed food boxes.", "Prayer night photos are up.", "Choir practice moves to Thursday.", "Youth night this Friday.", "New Year lunch: bring a dish."];
  for (const [index, text] of texts.entries()) await post(text, index % 2 ? [facebook] : [twitter, facebook], at(0, `${String(8 + index * 2).padStart(2, "0")}:00`));
  const waiting = await post("A word for the week ahead.", [facebook], at(2, "10:00"));
  await page.request.put(`${api}/approvals/settings`, { headers: { origin }, data: { mode: "required", selfApproval: "always", version: 0 } });
  await page.request.post(`${api}/approvals`, { headers: { origin }, data: { draftId: waiting } });
  const week = (from: Date) => `${root}/planner?view=calendar&mode=week&week=${format(from, "yyyy-MM-dd")}`;

  for (const width of [390, 1440]) {
    const phone = width < 1024;
    await page.setViewportSize({ width, height: phone ? 844 : 900 });
    await page.goto(week(monday));
    await expect(phone ? page.getByTestId("planner-card").first() : page.getByTestId("planner-header")).toBeVisible();
    if (!phone) await expect(page.locator('[data-slot="week-view"] [data-post-id]').first()).toBeInViewport();
    if (phone) { await shoot(page, "planner-day-full", width); await page.locator('[data-testid="agenda-day"]').nth(2).click(); await expect(page.getByTestId("planner-card")).toHaveCount(1); }
    await shoot(page, "planner-week", width);
    await page.goto(week(addDays(monday, 28)));
    await expect(phone ? page.getByTestId("planner-phone") : page.getByTestId("planner-header")).toBeVisible();
    await shoot(page, "planner-empty", width);

    // New post: empty, too long with the split shown, the thread, one network's own text, the preview per network, when to send.
    await page.goto(`${root}/compose`);
    const composer = page.getByTestId(phone ? "phone-composer" : "composer");
    await expect(composer).toBeVisible();
    await shoot(page, "new-post", width);
    if (phone) {
      await page.getByRole("button", { name: /^Choose accounts/ }).click();
      for (const platform of ["twitter", "facebook"]) await page.locator(`[data-testid="phone-account-row"][data-platform="${platform}"]`).click();
      await page.getByTestId("phone-account-sheet").getByRole("button", { name: "Done" }).click();
    } else for (const platform of ["twitter", "facebook"]) await page.locator(`button[data-platform="${platform}"]`).click();
    await page.getByLabel("Post text").fill(long);
    await expect(composer.getByTestId("over-line")).toBeVisible();
    await composer.getByRole("button", { name: "Split into a thread" }).click();
    await expect(page.getByTestId("split-preview")).toBeVisible();
    await shoot(page, "split-preview", width);
    await page.getByTestId("split-preview").getByRole("button", { name: "Use this thread" }).click();
    await expect(composer.getByTestId("phone-thread-part").first()).toBeVisible();
    await shoot(page, "thread", width);
    if (phone) { await page.getByRole("radio", { name: "Preview" }).click(); await expect(page.getByTestId("phone-preview")).toBeVisible(); await shoot(page, "preview-thread", width); await page.getByRole("radio", { name: "Write" }).click(); }
    else { await page.getByTestId("composer-preview").getByRole("radio", { name: "X", exact: true }).click(); await shoot(page, "preview-thread", width); }
    if (phone) {
      await page.locator('[data-testid="phone-chip"][data-chip="facebook"]').click();
      await page.getByRole("button", { name: "Customize" }).click();
      await page.getByRole("textbox", { name: "Text for Facebook" }).fill("Sunday at ten. Lunch after!");
      await shoot(page, "own-text", width);
      await page.getByRole("radio", { name: "Preview" }).click();
      await page.getByTestId("phone-preview").getByRole("radio", { name: "Facebook", exact: true }).click();
      await shoot(page, "preview-network", width);
      await page.getByRole("radio", { name: "Write" }).click();
    } else {
      await page.getByTestId("composer-preview").getByRole("radio", { name: "Facebook", exact: true }).click();
      await page.getByTestId("version-line").getByRole("button", { name: "Write its own text" }).click();
      await page.getByRole("textbox", { name: "Text for Facebook" }).fill("Sunday at ten. Lunch after!");
      await shoot(page, "own-text", width);
      await shoot(page, "preview-network", width);
    }
    await page.getByTestId("when-row").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shoot(page, "schedule-sheet", width);
    await page.keyboard.press("Escape");
    // Connecting an account opens over the screen.
    await page.goto(`${root}/compose`);
    await page.getByTestId("connect-account").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
    await shoot(page, "connect-sheet", width);
  }
});
