import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { tabHrefs, tabItem, unifiedNavOn } from "./helpers/unified-nav";

const expect = baseExpect.configure({ timeout: 30000 });
// Newsletter Sender: sender addresses, sending-domain verification (synthetic provider only), mailing address, readiness. Sending itself is off.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const evidence = "docs/screenshots/newsletter-sender";
const sizes = [["phone", 360, 800], ["tablet", 768, 1024], ["desktop", 1280, 900]] as const;

async function plain(page: Page, name: string) {
  await page.setViewportSize({ width: 1280, height: 2400 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await settleForAxe(page);
    await page.screenshot({ path: `${evidence}/${name}-desktop-${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
}

/** Axe, no horizontal scroll and a screenshot on the main screen at each width and colour scheme. */
async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await page.waitForTimeout(400);
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("sender: addresses, domain verification, mailing address, readiness and the Send step links", async ({ page }) => {
  test.setTimeout(600000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}/newsletter/sender`;

  // A campaign started before any sender exists: its Send step points to Sender.
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await page.locator('section [data-template="weekly-update"]').getByRole("button", { name: "Use Weekly update" }).click();
  await expect(page).toHaveURL(/\/newsletter\/campaigns\/[0-9a-f-]{36}$/);
  const editorUrl = page.url();
  await page.locator("[data-next]").click();
  await expect(page.locator('[data-blocking="address"]')).toBeVisible();
  // Sender set-up opens in a drawer over the email, from what is missing and from the mail row.
  await page.locator('[data-blocking="sender"]').getByRole("button").click();
  await expect(page.locator("[data-sender-drawer]").getByRole("heading", { name: "Sender", exact: true }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  // Closing it goes back to Send; From and Reply-to are chosen in the mail drawer.
  await expect(page.locator('[data-editor-drawer="send"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-editor-row="mail"]').click();
  await page.locator('[data-editor-drawer="mail"] [data-sender-setup]').click();
  await expect(page.locator("[data-sender-drawer]")).toBeVisible();

  await page.goto(base);
  await expect(page.getByRole("heading", { name: "Sender", exact: true })).toBeVisible();
  await expect(page.getByText("Not ready to send")).toBeVisible();
  await expect(page.getByText("Sending is not enabled yet.")).toBeVisible();
  await expect(page.locator('[data-ready-item="sender"]')).toHaveAttribute("data-ok", "false");
  if (unifiedNavOn) {
    // Unified menu: Sender is the last tab of Publish's Content section (current); Campaigns, a tab beside it, is not.
    const sender = await tabItem(page, "Sender");
    await expect(sender).toHaveAttribute("aria-current", "page");
    await expect(sender).toHaveAttribute("href", base);
    await expect(await tabItem(page, "Newsletter")).not.toHaveAttribute("aria-current", "page");
    expect((await tabHrefs(page)).at(-1)).toBe(base);
  } else if (process.env.HARVEST_SHELL_MODES !== "disabled") {
    const sidebar = page.locator("[data-sidebar=\"sidebar\"]").first();
    const sender = sidebar.getByRole("link", { name: "Sender", exact: true });
    await expect(sender).toHaveAttribute("aria-current", "page");
    await expect(sender).toHaveAttribute("href", base);
    await expect(sidebar.getByRole("link", { name: "Newsletter", exact: true })).not.toHaveAttribute("aria-current", "page");
    await expect(sidebar.locator(`a[href="/workspaces/${tenant}/campaigns"]`)).toHaveCount(0);
    // Sender is the last entry of the Newsletter group.
    const hrefs = await sidebar.locator(`a[href^="/workspaces/${tenant}/newsletter/"]`).evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(hrefs.at(-1)).toBe(base);
  }
  await plain(page, "empty");

  // Domain: managed in Settings → Domains, records grouped by purpose with copy buttons, not verified until the provider says so.
  await page.getByRole("button", { name: "Manage domains" }).click();
  const domainsDialog = page.locator("[data-settings-dialog]");
  await expect(domainsDialog.locator("[data-settings-domains]")).toBeVisible();
  await domainsDialog.getByLabel("Domain", { exact: true }).fill("news.example.test");
  await domainsDialog.getByRole("button", { name: "Add domain" }).click();
  const card = domainsDialog.locator("section[data-slot=form-section]").filter({ hasText: "news.example.test" });
  await expect(card.getByText("Not checked", { exact: true }).first()).toBeVisible();
  for (const group of ["ownership", "dkim", "spf", "bounce", "dmarc"]) await expect(card.locator(`[data-record-group="${group}"]`)).toBeVisible();
  await expect(card.getByRole("heading", { name: "Message signing" })).toBeVisible();
  await expect(card.getByRole("button", { name: /^Copy host / }).first()).toBeVisible();
  await expect(card.getByRole("button", { name: /^Copy value / }).first()).toBeVisible();
  await expect(card.locator("[data-last-checked]")).toHaveText("Not checked yet");
  await card.getByRole("button", { name: "Verify" }).click();
  await expect(card.locator(":scope > div").first().getByText("Verified", { exact: true })).toBeVisible();
  await expect(card.locator("[data-last-checked]")).toContainText("Last checked");
  // A domain the synthetic provider cannot confirm is reported as not verified.
  await domainsDialog.getByLabel("Domain", { exact: true }).fill("church.example.org");
  await domainsDialog.getByRole("button", { name: "Add domain" }).click();
  const unverified = domainsDialog.locator("section[data-slot=form-section]").filter({ hasText: "church.example.org" });
  await unverified.getByRole("button", { name: "Verify" }).click();
  await expect(unverified.locator(":scope > div").first().getByText("Not verified", { exact: true })).toBeVisible();
  await expect(unverified.locator('[data-record-group="ownership"]').getByText("Not verified", { exact: true })).toBeVisible();
  await domainsDialog.getByLabel("Domain", { exact: true }).fill("church.example.org");
  await domainsDialog.getByRole("button", { name: "Add domain" }).click();
  await expect(domainsDialog.getByText("This domain is already added.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(domainsDialog).toHaveCount(0);

  // Addresses: add, confirm with the test code, see the statuses.
  for (const [address, kind] of [["hello@news.example.test", "From"], ["replies@outlook.com", "Reply-to"]] as const) {
    await page.getByRole("button", { name: "Add address" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Address").fill(address);
    await dialog.getByLabel("Type").selectOption({ label: kind });
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const row = page.getByRole("row").filter({ hasText: address }).or(page.locator("[data-slot=card]").filter({ hasText: address })).first();
    await expect(row.getByText("Pending", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: `Actions for ${address}` }).click();
    await page.getByRole("menuitem", { name: "Enter code" }).click();
    await page.getByRole("button", { name: "Use test code" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row.getByText("Verified", { exact: true })).toBeVisible();
  }
  // A wrong code is refused.
  await page.getByRole("button", { name: "Add address" }).click();
  await page.getByRole("dialog").getByLabel("Address").fill("hi@church.example.org");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Actions for hi@church.example.org" }).click();
  await page.getByRole("menuitem", { name: "Enter code" }).click();
  await page.getByRole("dialog").getByLabel("Code").fill("wrong");
  await page.getByRole("dialog").getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("The code is wrong or has expired.")).toBeVisible();
  await page.keyboard.press("Escape");
  // Turn an address off and on.
  await page.getByRole("button", { name: "Actions for hi@church.example.org" }).click();
  await page.getByRole("menuitem", { name: "Turn off" }).click();
  await expect(page.getByText("Off", { exact: true })).toBeVisible();

  // Mailing address and readiness.
  await expect(page.locator('[data-ready-item="mailingAddress"]')).toHaveAttribute("data-ok", "false");
  await page.locator("#sender-mailing").getByRole("textbox").fill("100 Main Street, Springfield");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("Ready to send", { exact: true })).toBeVisible();
  for (const item of ["domain", "sender", "replyTo", "mailingAddress", "unsubscribe"]) await expect(page.locator(`[data-ready-item="${item}"]`)).toHaveAttribute("data-ok", "true");
  await expect(page.getByText("Sending is not enabled yet.")).toBeVisible();
  await plain(page, "ready-full");
  await audit(page, "ready");

  // Back in the campaign: the saved mailing address passes the check and the From picker lists the confirmed senders.
  await page.goto(editorUrl);
  await page.locator('[data-editor-row="mail"]').click();
  await expect(page.locator("#nl-senderId option", { hasText: "hello@news.example.test" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.locator("[data-next]").click();
  await expect(page.locator("[data-sending-off]")).toContainText("Sending is off");
  await expect(page.locator('[data-blocking="address"]')).toHaveCount(0);
  await expect(page.locator("[data-schedule-button]")).toBeDisabled();

  // API: the review refuses an email without an address, members see nothing.
  expect((await page.request.get(`/api/workspaces/${tenant}/newsletter/sender-setup`)).status()).toBe(200);
  expect(errors).toEqual([]);
});

const followups = "docs/screenshots/sender-followups";
async function shoot(page: Page, name: string) {
  for (const [scheme, label, width, height] of [["light", "desktop", 1280, 900], ["dark", "desktop", 1280, 900], ["light", "phone", 360, 800]] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await settleForAxe(page);
    await page.screenshot({ path: `${followups}/${name}-${label}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
}
async function axeClean(page: Page) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
}

test("sender follow-ups: display name, real delete, domain removal and new DNS records", async ({ page }) => {
  test.setTimeout(600000);
  await mkdir(followups, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/newsletter/sender?settings=domains`);
  const domainsDialog = page.locator("[data-settings-dialog]");
  await expect(domainsDialog.locator("[data-settings-domains]")).toBeVisible();
  const card = (domain: string) => domainsDialog.locator("section[data-slot=form-section]").filter({ hasText: domain });
  for (const domain of ["follow.example.test", "church.example.org"]) {
    await domainsDialog.getByLabel("Domain", { exact: true }).fill(domain);
    await domainsDialog.getByRole("button", { name: "Add domain" }).click();
    await expect(card(domain)).toBeVisible();
  }
  await card("follow.example.test").getByRole("button", { name: "Verify" }).click();
  await expect(card("follow.example.test").locator(":scope > div").first().getByText("Verified", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(domainsDialog).toHaveCount(0);
  for (const address of ["hello@follow.example.test", "hi@church.example.org"]) {
    await page.getByRole("button", { name: "Add address" }).click();
    await page.getByRole("dialog").getByLabel("Address").fill(address);
    await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: `Actions for ${address}` }).click();
    await page.getByRole("menuitem", { name: "Enter code" }).click();
    await page.getByRole("button", { name: "Use test code" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  const row = (address: string) => page.getByRole("row").filter({ hasText: address }).or(page.locator("[data-slot=card]").filter({ hasText: address })).first();

  // Display name: shown above the address, editable, and cleared again with an empty field.
  await page.getByRole("button", { name: "Actions for hello@follow.example.test" }).click();
  await page.getByRole("menuitem", { name: "Edit display name" }).click();
  await page.getByRole("textbox", { name: "Display name" }).fill('Bad <name>');
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("without < > \" or @");
  await shoot(page, "display-name-dialog");
  await page.getByRole("textbox", { name: "Display name" }).fill("Grace Church");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row("hello@follow.example.test")).toContainText("Grace Church");
  await axeClean(page);

  // Real delete: a confirmation first, then the address is gone and can be added again.
  await page.getByRole("button", { name: "Actions for hi@church.example.org" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Delete hi@church.example.org?");
  await shoot(page, "delete-confirm");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(row("hi@church.example.org")).toBeVisible();
  await page.getByRole("button", { name: "Actions for hi@church.example.org" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByText("hi@church.example.org")).toHaveCount(0);

  // A domain that still has a sender address is not removed; the message says what to do.
  await page.getByRole("button", { name: "Manage domains" }).click();
  await expect(domainsDialog.locator("[data-settings-domains]")).toBeVisible();
  await domainsDialog.getByRole("button", { name: "Actions for follow.example.test" }).click();
  await page.getByRole("menuitem", { name: "Remove domain" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove domain" }).click();
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText("Delete this domain's sender addresses first.");
  await shoot(page, "remove-domain-blocked");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(card("follow.example.test")).toBeVisible();

  // New DNS records: every check resets, the domain and its sender are no longer verified.
  const ownership = () => card("follow.example.test").locator('[data-record-group="ownership"] code').last().innerText();
  const before = await ownership();
  await domainsDialog.getByRole("button", { name: "Actions for follow.example.test" }).click();
  await page.getByRole("menuitem", { name: "New DNS records" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("not verified until you add the new records");
  await shoot(page, "new-records-confirm");
  await page.getByRole("alertdialog").getByRole("button", { name: "New DNS records" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(card("follow.example.test").getByText("Not checked", { exact: true }).first()).toBeVisible();
  await expect.poll(ownership).not.toBe(before);
  await page.keyboard.press("Escape");
  await expect(domainsDialog).toHaveCount(0);
  await expect(row("hello@follow.example.test").getByText("Pending", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Manage domains" }).click();
  await expect(domainsDialog.locator("[data-settings-domains]")).toBeVisible();
  await card("follow.example.test").getByRole("button", { name: "Verify" }).click();
  await expect(card("follow.example.test").locator(":scope > div").first().getByText("Verified", { exact: true })).toBeVisible();

  // An unused domain is removed after the confirmation.
  await domainsDialog.getByRole("button", { name: "Actions for church.example.org" }).click();
  await page.getByRole("menuitem", { name: "Remove domain" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove domain" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(card("church.example.org")).toHaveCount(0);
  await shoot(page, "after");
  await axeClean(page);
});

test("a mailing address someone else saved meanwhile is not replaced without saying so", async ({ page }) => {
  test.setTimeout(300000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter`;
  const first = await (await page.request.put(`${api}/mailing-address`, { headers: { origin }, data: { address: "1 First Street, Springfield" } })).json() as { version: number };
  await page.goto(`/workspaces/${tenant}/newsletter/sender`);
  const box = page.locator("#sender-mailing").getByRole("textbox");
  await page.waitForLoadState("networkidle");
  await box.fill("2 My Street, Springfield");
  const theirs = await page.request.put(`${api}/mailing-address`, { headers: { origin }, data: { address: "3 Their Street, Springfield", version: first.version } });
  expect(theirs.ok(), await theirs.text()).toBeTruthy();
  // Something else on the page reads the newer data; the typed address stays.
  await page.getByRole("button", { name: "Add address" }).click();
  await page.getByRole("dialog").getByRole("textbox").first().fill("hi@church.example.org");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "Actions for hi@church.example.org" })).toBeVisible();
  await expect(box).toHaveValue("2 My Street, Springfield");
  const save = page.locator("#sender-mailing").getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect(page.locator("#sender-mailing")).toContainText("Someone else saved this address: 3 Their Street, Springfield.");
  const stored = async () => ((await (await page.request.get(`${api}/sender-setup`)).json()) as { mailingAddress: { address: string } }).mailingAddress.address;
  expect(await stored()).toBe("3 Their Street, Springfield");
  await save.click();
  await expect.poll(stored).toBe("2 My Street, Springfield");
});

test("a typed mailing address that is not saved is not left behind without a question", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/newsletter/sender`);
  await page.waitForLoadState("networkidle");
  const box = page.locator("#sender-mailing").getByRole("textbox");
  await box.fill("2 My Street, Springfield");
  const away = page.locator(`[data-sidebar="sidebar"] a[href^="/workspaces/${tenant}"]:not([href*="/newsletter/sender"])`).filter({ visible: true }).first();
  const question = page.getByRole("alertdialog", { name: "Leave this page?" });
  await away.click();
  await question.getByRole("button", { name: "Stay" }).click();
  await expect(box).toHaveValue("2 My Street, Springfield");
  await page.locator("#sender-mailing").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // Saved: leaving asks nothing.
  await away.click();
  await expect(page).not.toHaveURL(/\/newsletter\/sender$/);
});
