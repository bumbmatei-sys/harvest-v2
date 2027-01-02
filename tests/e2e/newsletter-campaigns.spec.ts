import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { tabItem, unifiedNavOn } from "./helpers/unified-nav";
import { asReader } from "./helpers/newsletter-reader";

const expect = baseExpect.configure({ timeout: 30000 });
// Newsletter campaigns: list with templates, the one-screen editor (add, move and drag parts, edit in place, brand kit), the reader view, test send and the Send drawer.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const evidence = "docs/screenshots/newsletter-campaigns";
const sizes = [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const;

async function shoot(page: Page, name: string, prepare?: () => Promise<void>) {
  if (await page.locator("[data-save-status]").count()) await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await page.waitForTimeout(400);
    await prepare?.();
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}
const order = (page: Page) => page.locator("[data-email-canvas] li[data-block]").evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.blockType));
const preview = (page: Page) => page.frameLocator('iframe[title="Email preview"]').first();
const canvas = (page: Page) => page.locator("[data-email-canvas]");
const row = (page: Page, id: string) => page.locator(`[data-editor-row="${id}"]`).first();
const part = (page: Page, type: string) => canvas(page).locator(`li[data-block-type="${type}"]`);
/** Taps a part and opens its fields from the toolbar. */
async function options(page: Page, type: string, name: string) {
  await part(page, type).click({ position: { x: 4, y: 4 } });
  await page.getByRole("button", { name: `Edit ${name}` }).click();
}

test("campaigns: templates, block editor, brand kit, preview, test send and the Send step", async ({ page }) => {
  test.setTimeout(600000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter`;
  const audience = (await (await page.request.post(`${api}/audiences`, { headers: { origin }, data: { name: "Everyone" } })).json()).id as string;
  expect((await page.request.post(`${api}/lists`, { headers: { origin }, data: { audienceId: audience, name: "Weekly list" } })).status()).toBe(200);

  // List: empty, with the eight templates (plus blank) rendered from the blocks.
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await expect(page.getByRole("heading", { name: "Newsletter", exact: true })).toBeVisible();
  await expect(page.getByText("No newsletters yet").filter({ visible: true })).toBeVisible();
  // The newsletter lives only under Public > Newsletter: its "Campaigns" link is the active item, and the Operations Campaigns entry (/campaigns) is neither highlighted nor repeated in the Newsletter group.
  if (unifiedNavOn) {
    // Unified menu: the newsletter's Campaigns is a tab of Publish's Content section (current, one of them); the Projects section (/campaigns) is not current.
    const campaignTab = await tabItem(page, "Newsletter");
    await expect(campaignTab).toHaveCount(1);
    await expect(campaignTab).toHaveAttribute("aria-current", "page");
    await expect(campaignTab).toHaveAttribute("href", `/workspaces/${tenant}/newsletter/campaigns`);
    await expect(page.locator('[data-sidebar="sidebar"]').first().locator(`a[href="/workspaces/${tenant}/campaigns"][aria-current="page"]`)).toHaveCount(0);
  } else if (process.env.HARVEST_SHELL_MODES !== "disabled") {
    const sidebar = page.locator("[data-sidebar=\"sidebar\"]").first();
    const campaignLinks = sidebar.getByRole("link", { name: "Newsletter", exact: true });
    await expect(campaignLinks).toHaveCount(1);
    await expect(campaignLinks).toHaveAttribute("aria-current", "page");
    await expect(campaignLinks).toHaveAttribute("href", `/workspaces/${tenant}/newsletter/campaigns`);
    await expect(sidebar.getByText("Newsletter", { exact: true })).toBeVisible();
    await expect(sidebar.locator(`a[href="/workspaces/${tenant}/campaigns"]`)).toHaveCount(0);
    await page.getByRole("tab", { name: "Operations", exact: true }).click();
    const operations = sidebar.locator(`a[href="/workspaces/${tenant}/campaigns"]`);
    await expect(operations).toHaveCount(1);
    await expect(operations).not.toHaveAttribute("aria-current", "page");
    await page.getByRole("tab", { name: "Public", exact: true }).click();
  }
  await expect(page.locator("section [data-template]")).toHaveCount(10);
  await shoot(page, "list-empty");

  // Create from a template.
  await page.locator('section [data-template="weekly-update"]').getByRole("button", { name: "Use Weekly update" }).click();
  await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/);
  const editorUrl = page.url();
  if (process.env.HARVEST_SHELL_MODES !== "disabled") await expect(page.getByRole("link", { name: "Back to newsletters" })).toBeVisible();
  await expect(row(page, "mail")).toContainText("Weekly update");
  expect(await order(page)).toEqual(["header", "hero", "text", "signoff", "title", "events", "verse", "title", "articles", "giving", "social", "footer"]);
  await part(page, "hero").click({ position: { x: 2, y: 2 } });
  await expect(part(page, "hero").getByRole("textbox", { name: "Heading" })).toHaveText("A new year, begun together");
  await shoot(page, "write");

  // Add (More), move with the buttons and the keyboard, undo.
  await page.locator('[data-add="prayer"]').click();
  expect(await order(page)).toHaveLength(13);
  await part(page, "verse").click({ position: { x: 4, y: 4 } });
  await page.getByRole("button", { name: "Move Bible verse up" }).click();
  expect((await order(page)).indexOf("verse")).toBeLessThan((await order(page)).indexOf("events"));
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  expect((await order(page)).indexOf("events")).toBeLessThan((await order(page)).indexOf("verse"));
  await part(page, "verse").click({ position: { x: 4, y: 4 } });
  await page.getByRole("button", { name: "Drag Bible verse" }).focus();
  // One arrow is enough, also when the place above has to be scrolled in; what is said to a screen reader follows it.
  const above = (await part(page, "events").getAttribute("data-block"))!, said = page.locator('[id^="DndLiveRegion"]');
  await page.keyboard.press("Space"); await page.waitForTimeout(250);
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await said.allTextContents()).join(" "), { timeout: 10_000 }).toContain(`over droppable area ${above}`);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await order(page)).indexOf("verse") < (await order(page)).indexOf("events")).toBe(true);

  // Edit: the subject in its drawer, the hero heading where it stands (the reader view follows), a secure link, and a text part.
  await row(page, "mail").click();
  await page.getByRole("textbox", { name: "Subject", exact: true }).fill("Grace news this week");
  await page.keyboard.press("Escape");
  await part(page, "hero").click({ position: { x: 2, y: 2 } });
  await part(page, "hero").getByRole("textbox", { name: "Heading" }).fill("Hello from <b>Grace</b>");
  await options(page, "hero", "Picture card");
  await page.getByRole("switch", { name: "Button" }).click();
  await page.getByLabel("Goes to").selectOption("web");
  await page.getByLabel("Web address").fill("http://insecure.test");
  await expect(page.getByText("Use a secure https link.")).toBeVisible();
  await expect(page.locator('[data-save-status="invalid"]')).toBeAttached();
  await page.getByLabel("Web address").fill("https://example.com/events");
  await page.keyboard.press("Escape");
  await part(page, "text").click({ position: { x: 4, y: 4 } });
  await canvas(page).getByRole("textbox", { name: "Email text" }).fill("A short welcome from {{firstName}}.");
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  await asReader(page, async () => {
    await expect(preview(page).getByText("Hello from <b>Grace</b>")).toBeVisible();
    await expect(preview(page).getByText("A short welcome from Ana.")).toBeVisible();
    // The reader view still has both widths.
    await page.getByRole("button", { name: "Mobile" }).click();
    await expect(page.locator('iframe[data-device="mobile"]')).toBeVisible();
    await page.getByRole("button", { name: "Desktop" }).click();
  });

  // Brand kit: a colour, a font and the address change the email.
  await row(page, "design").click();
  await page.getByLabel("Main color", { exact: true }).fill("#7a1f3d");
  await page.getByRole("radio", { name: "Classic" }).click();
  await page.getByRole("button", { name: "Ministry details" }).click();
  await page.getByLabel("Mailing address").fill("12 Mill Road, Springfield");
  await page.getByRole("switch", { name: "Use this for every new newsletter" }).click();
  await expect(page.getByText("Brand kit saved.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toContainText("12 Mill Road, Springfield");
  await asReader(page, async () => { expect(await preview(page).locator("td[style*='#7a1f3d']").count()).toBeGreaterThan(0); });

  // Test send to the test inbox.
  const sent = page.waitForResponse((r) => r.url().includes("/test-sink"));
  await page.getByRole("button", { name: "Send me a test" }).click();
  const response = await sent;
  expect(response.status(), await response.text()).toBe(200);
  expect(await response.json()).toEqual({ test: true, mailbox: "synthetic", state: "accepted" });
  await expect(page.getByText("Test sent to the test inbox.")).toBeVisible();

  // Templates replace the email after a confirmation.
  await row(page, "templates").click();
  await page.locator('[role="dialog"] [data-template="welcome"]').getByRole("button", { name: "Use Welcome" }).click();
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  expect((await order(page))[1]).toBe("hero");
  await asReader(page, async () => { await expect(preview(page).getByText("Welcome, Ana")).toBeVisible(); });

  // Next: only what is missing is listed, a tap opens it, and nothing can be scheduled yet.
  await page.locator("[data-next]").click();
  await expect(page.locator("[data-sending-off]")).toContainText("Sending is off");
  for (const item of ["sender", "links"]) await expect(page.locator(`[data-blocking="${item}"]`)).toBeVisible();
  // What has its own row says it there, once.
  await expect(page.locator('[data-editor-row="send-audience"] [data-missing-row]')).toHaveText("Nobody chosen yet");
  await expect(page.locator('[data-editor-row="send-when"] [data-missing-row]')).toHaveText("No time chosen yet");
  for (const item of ["audience", "time"]) await expect(page.locator(`[data-blocking="${item}"]`)).toHaveCount(0);
  await expect(page.locator('[data-blocking="sender"]')).toContainText("Set up who it comes from");
  await expect(page.locator('[data-blocking="unsubscribe"]')).toHaveCount(0);
  await expect(page.locator("[data-schedule-button]")).toBeDisabled();
  await page.locator('[data-editor-row="send-audience"]').click();
  await page.getByRole("checkbox", { name: "Weekly list" }).check();
  await expect(page.locator("[data-recipient-count]")).toContainText("people will receive it.");
  await expect(page.locator("[data-recipient-count]")).toContainText("Unsubscribed and bounced people are skipped automatically.");
  // Closing it goes back to Send.
  await page.keyboard.press("Escape");
  await page.locator('[data-blocking="links"]').getByRole("button").click();
  await expect(page.locator("[data-editor-drawer=part]")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-editor-row="send-when"]').click();
  await expect(page.locator("[data-schedule-picker]").first()).toBeVisible();
  await expect(page.locator("[data-time-zone]")).toContainText("UTC");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-editor-drawer=send]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-save-status="saved"]')).toBeAttached();
  await shoot(page, "send", async () => { await page.locator("[data-next]").click(); });

  // It was never renamed by hand, so it is listed under its subject. The campaign is in the list; search and sort work, and the saved draft reloads with its content.
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await expect(page.getByRole("link", { name: "Grace news this week" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search newsletters" }).fill("zzz");
  await expect(page.getByText("No newsletters match your search")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search newsletters" }).fill("grace");
  // Sorting is in Filters on the computer (founder, point 56.2).
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: "Status", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-newsletter-rows] [data-campaign-row]")).toHaveCount(1);
  await page.goto(editorUrl);
  await expect(row(page, "mail")).toContainText("Grace news this week");
  expect(errors).toEqual([]);
});

test("an empty list on a phone is right in the server's page, before anything runs", async ({ browser }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false }), page = await context.newPage();
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await expect(page.locator("[data-newsletter-empty]").getByRole("button", { name: "New newsletter" })).toBeVisible();
  await context.close();
});
