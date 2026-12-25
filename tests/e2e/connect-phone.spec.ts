import { unifiedNavOn } from "./helpers/unified-nav";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { addMember, api, seedFollowUp } from "./helpers/follow-up";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";

// Harvest Mobile M4b (founder choice 4 Dec, kit list approved 10 Dec 2026): Connect on phones. QR & links and Responses across the ministry, the
// link detail and the response detail full screen, and the Follow-up list, all with the shared PhoneListHead; desktop keeps its tables. Approved,
// already-installed kit items only. Synthetic data, the local intake mode and the local test database only: nothing is sent.
// Screenshots go to CONNECT_SHOTS (default audit-shots/); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2 });
test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
const dir = process.env.CONNECT_SHOTS ?? "audit-shots";

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function checkScreen(page: Page, name: string, { targets = true }: { targets?: boolean } = {}) {
  const width = page.viewportSize()!.width;
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    // The caret is left as it is: hiding it restyles inputs, which React reports as a hydration mismatch when the shot lands before hydration.
    await page.screenshot({ path: `${dir}/connect-${name}-${width}-${mode}.png`, caret: "initial" });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
    if (targets && width < 1024) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${width} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
  }
}
async function intake(page: Page, shortCode: string) {
  const context = await page.context().browser()!.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: 2 });
  try {
    const visitor = await context.newPage();
    await visitor.goto(`/s/${shortCode}`);
    await visitor.getByRole("checkbox", { name: "I would like pastoral follow-up", exact: true }).check();
    await visitor.getByLabel("Email", { exact: true }).fill(`connect-phone-${randomUUID().slice(0, 6)}@example.invalid`);
    await visitor.getByRole("button", { name: "Save test request", exact: true }).click();
    await expect(visitor.getByRole("heading", { name: "Test request saved", exact: true })).toBeVisible();
  } finally { await context.close(); }
}

test("Connect on phones: QR & links, link detail, Responses, response detail and Follow-up, light and dark", async ({ page, browser }) => {
  test.setTimeout(1_500_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text().slice(0, 2000)}`); });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { signIn } = await import("./helpers/session");
  await signIn(page, `connect-phone-${randomUUID().slice(0, 8)}@example.invalid`);
  const { root, apiRoot } = await seedFollowUp(page, browser, ["Synthetic Person One", "Synthetic Person Two"]);
  const campaigns = (await api(page, "get", `${apiRoot}/connect/links`)).body;
  const link = campaigns.items[0] as { id: string; shortCode: string; campaignId: string };
  await intake(page, link.shortCode); // one more, left pending (New)
  // A second, unpublished link so the chips have something to filter.
  expect((await api(page, "post", `${apiRoot}/campaigns/${link.campaignId}/connect/links`, { label: "Welcome table" })).status).toBe(201);

  for (const width of [360, 390] as const) {
    await page.setViewportSize({ width, height: 844 });
    await test.step(`QR & links at ${width}`, async () => {
      await page.goto(`${root}/connect/links`);
      await expect(page.locator("[data-connect-links] [role=listitem]")).toHaveCount(2);
      expect(await phoneListOrderProblems(page)).toEqual([]);
      await expect(page.locator("[data-phone-count]").filter({ visible: true })).toHaveText("2 links");
      await checkScreen(page, "links");
      await page.getByRole("link", { name: "Paused" }).filter({ visible: true }).click();
      await expect(page).toHaveURL(/status=disabled/);
      await expect(page.getByText("No links match").filter({ visible: true })).toBeVisible();
      await page.getByRole("link", { name: "All", exact: true }).filter({ visible: true }).click();
      // The round + opens the new-link drawer, with the project to choose.
      if (unifiedNavOn) await page.locator("[data-list-add]").first().evaluate((button) => (button as HTMLElement).click()); else await page.getByRole("button", { name: "New link" }).filter({ visible: true }).click(); // unified: the header add is hidden, the blue button runs it
      const form = page.getByRole("dialog");
      await expect(form.getByLabel("Project")).toBeVisible();
      const box = (await form.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(width - 1);
      // Only the field where a mistake shows to visitors explains itself; the close button is round.
      // That field is the public title, folded under "More details".
      await form.getByRole("button", { name: "More details" }).click();
      await expect(form.getByText("Shown on the public page", { exact: false })).toBeVisible();
      await expect(form.getByText("For your team only", { exact: false })).toBeHidden();
      expect(await form.locator("[data-sheet-dismiss]").evaluate((button) => parseFloat(getComputedStyle(button).borderTopLeftRadius))).toBeGreaterThan(20);
      await checkScreen(page, "link-new");
      await form.locator("[data-sheet-dismiss]").click();
      await expect(form).toHaveCount(0);
    });
    await test.step(`link detail at ${width}`, async () => {
      await page.locator(`[data-link-row="${link.id}"] a`).click();
      await expect(page).toHaveURL(new RegExp(`/connect/links/${link.id}$`));
      await expect(page.locator("[data-connect-link-detail] svg[role=img]")).toBeVisible();
      // The address itself and the button beside Share both copy.
      await expect(page.locator("[data-link-address]")).toHaveAccessibleName(/^Copy link /);
      await expect(page.locator("[data-link-actions]").getByRole("button", { name: "Copy link", exact: true })).toBeVisible();
      // One main button by state; a live link's is Share, with the rest under More (docs/plans/connect-qr-links.md).
      const actions = page.locator("[data-link-actions]");
      await expect(actions.getByRole("button", { name: "Share" })).toBeVisible();
      // The page it opens and its details are rows; each opens what it names.
      await expect(page.locator("[data-link-action=campaign]")).toContainText("Project");
      await expect(page.locator("[data-link-action=campaign] a")).toHaveAttribute("href", /\/campaigns\/[^/]+\/connect$/);
      await expect(page.locator("[data-link-action=form] a")).toHaveAttribute("href", /\/crm\/forms\/[^/]+$/);
      await page.locator("[data-link-action=expires] button").click();
      await expect(page.getByRole("dialog", { name: "Change end date" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await checkScreen(page, "link-detail");
      await actions.getByRole("button", { name: "Share" }).click();
      const share = page.getByRole("dialog", { name: "Share" });
      await expect(share.getByRole("button", { name: "Copy link" })).toBeVisible();
      // Copy link acts at once: no arrow.
      await expect(share.locator("[data-link-action=copy] svg")).toHaveCount(1);
      // Rows in one card, in this order.
      await expect(share.locator("[data-link-action]")).toHaveText(["Copy link", "Present", "Print (PDF)", "Image", "For designers"]);
      await expect(share.getByRole("link", { name: "Print (PDF)" })).toHaveAttribute("href", /format=pdf&palette=standard/);
      // A failed copy says so inside the sheet, not on the page behind it.
      await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("blocked")) } }); });
      await share.getByRole("button", { name: "Copy link" }).click();
      await expect(share.locator("[data-share-copy-failed]")).toBeVisible();
      await share.getByRole("radio", { name: "Ministry colors" }).click();
      await expect(share.getByRole("link", { name: "Image" })).toHaveAttribute("href", /format=png&palette=brand/);
      await checkScreen(page, "link-share", { targets: false });
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "More" }).filter({ visible: true }).click();
      for (const name of ["Change end date", "Pause", "Replace code", "Retire link"]) await expect(page.getByRole("menuitem", { name })).toBeVisible();
      await page.keyboard.press("Escape");
      // Preview comes back to this page.
      await page.getByRole("link", { name: "Preview as a guest" }).click();
      await page.getByRole("link", { name: "QR codes and short links" }).click();
      await expect(page).toHaveURL(new RegExp(`/connect/links/${link.id}$`));
    });
    await test.step(`Responses at ${width}`, async () => {
      await page.goto(`${root}/connect/responses`);
      await expect(page.locator("[data-connect-responses] li")).toHaveCount(3);
      expect(await phoneListOrderProblems(page)).toEqual([]);
      await expect(page.locator("[data-phone-count]").filter({ visible: true })).toHaveText("3 responses");
      await checkScreen(page, "responses");
      await page.getByRole("link", { name: "New", exact: true }).filter({ visible: true }).click();
      await expect(page.locator("[data-connect-responses] li")).toHaveCount(1);
      await page.locator("[data-connect-responses] li button").first().click();
      const detail = page.locator("[data-response-detail]");
      await expect(detail.getByRole("heading", { name: "Response" })).toBeVisible();
      await expect(detail.getByText("Synthetic request")).toBeVisible();
      expect((await detail.boundingBox())!.width).toBeGreaterThanOrEqual(width - 1);
      // No name, contact detail or answer is on the screen.
      await expect(detail).not.toContainText("@example");
      await checkScreen(page, "response-detail");
      await page.keyboard.press("Escape");
    });
    await test.step(`Follow-up at ${width}`, async () => {
      await page.goto(`${root}/connect/follow-up`);
      await expect(page.locator("[data-follow-up-rows] li")).toHaveCount(2);
      // No search on this list: the state chips stand in its row.
      expect(await phoneListOrderProblems(page, { chips: false })).toEqual([]);
      await expect(page.locator("[data-phone-count]").filter({ visible: true })).toHaveText("2 cases");
      await checkScreen(page, "follow-up");
      await page.locator("[data-follow-up-rows] a").first().click();
      await expect(page).toHaveURL(/\/connect\/follow-up\/[0-9a-f-]{36}$/);
      await checkScreen(page, "follow-up-case");
    });
  }

  await test.step("desktop keeps its tables", async () => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${root}/connect/links`);
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.locator("[data-connect-links]")).toBeHidden();
    await checkScreen(page, "links");
    await page.goto(`${root}/connect/links/${link.id}`);
    await expect(page.locator("[data-link-actions]").getByRole("button", { name: "Share" })).toBeVisible();
    await checkScreen(page, "link-detail");
    // A draft's one button is Publish; the sheet asks nothing it does not need.
    await page.goto(`${root}/connect/links`);
    await page.getByRole("link", { name: "Welcome table" }).first().click();
    await page.locator("[data-link-actions]").getByRole("button", { name: "Publish", exact: true }).click();
    const publish = page.getByRole("dialog", { name: "Publish this link?" });
    // "Never" comes first and is chosen; a day is asked for only when wanted, with our own date field.
    await expect(publish.getByRole("radio", { name: "Never" })).toBeChecked();
    await expect(publish.locator("[data-date-field]")).toHaveCount(0);
    await publish.getByRole("radio", { name: "On a date" }).click();
    await expect(publish.getByRole("button", { name: "Publish link" })).toBeDisabled();
    await expect(publish.getByRole("button", { name: "Last day" })).toBeVisible();
    await publish.getByRole("radio", { name: "Never" }).click();
    await expect(publish.getByRole("button", { name: "Publish link" })).toBeEnabled();
    await checkScreen(page, "link-publish");
    await publish.getByRole("button", { name: "Cancel" }).click();
    await expect(publish).toHaveCount(0);
    await page.goto(`${root}/connect/responses`);
    await expect(page.getByRole("table")).toBeVisible();
    await page.getByRole("button", { name: /^Open response / }).first().click();
    await expect(page.locator("[data-response-detail]")).toBeVisible();
    await checkScreen(page, "response-detail");
    await page.keyboard.press("Escape");
    await checkScreen(page, "responses");
    await page.goto(`${root}/connect/follow-up`);
    await expect(page.getByRole("table")).toBeVisible();
    await checkScreen(page, "follow-up");
  });

  await test.step("a viewer reads the links but opens no link and no responses", async () => {
    const viewer = await addMember(page, browser, "viewer", apiRoot, { width: 390, height: 844 });
    try {
      await viewer.page.goto(`${root}/connect/links`);
      await expect(viewer.page.locator("[data-connect-links] [role=listitem]")).toHaveCount(2);
      await expect(viewer.page.locator("[data-connect-links] a")).toHaveCount(0);
      await expect(viewer.page.getByRole("button", { name: "New link" })).toHaveCount(0);
      expect((await api(viewer.page, "get", `${apiRoot}/connect/responses`)).status).toBe(403);
      await viewer.page.goto(`${root}/connect/responses`);
      await expect(viewer.page.locator("[data-connect-responses]")).toHaveCount(0);
      await viewer.page.goto(`${root}/connect/links/${link.id}`);
      await expect(viewer.page.locator("[data-connect-link-detail]")).toHaveCount(0);
    } finally { await viewer.context.close(); }
  });
  expect(errors).toEqual([]);
});
