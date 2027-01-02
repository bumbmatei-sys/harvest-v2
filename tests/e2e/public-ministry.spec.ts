import { showInDirectory } from "./helpers/directory";
import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, ownAddress, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

const expect = baseExpect.configure({ timeout: 20000 });
// The public ministry page (founder reference docs/design/public-page): header, hero, tabs, share dialog and floating pill, at 390 and 1440 px in both schemes.
test.use({ actionTimeout: 20000, reducedMotion: "reduce" });
const evidence = process.env.FOUNDER_SHOTS ?? "docs/screenshots/public-ministry";
/** A neutral generated picture (never a real photo): a landscape cover or a square logo, so screenshots look like a real page. */
async function drawn(page: Page, kind: "cover" | "logo") {
  const data = await page.evaluate((what) => {
    const c = document.createElement("canvas"), w = what === "cover" ? 1200 : 256, h = what === "cover" ? 444 : 256, g = c.getContext("2d")!;
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#93bfd9"); sky.addColorStop(0.76, "#ffe4ba"); g.fillStyle = what === "cover" ? sky : "#204b43"; g.fillRect(0, 0, w, h);
    if (what === "cover") { g.fillStyle = "#fff5d5"; g.beginPath(); g.arc(w * 0.71, h * 0.41, h * 0.2, 0, 7); g.fill();
      for (const [color, base, amp] of [["#92afa9", 0.62, 0.18], ["#728e79", 0.78, 0.12], ["#355f51", 0.9, 0.08]] as const) { g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= w; x += 20) g.lineTo(x, h * base - Math.sin(x / 140 + base * 9) * h * amp); g.lineTo(w, h); g.fill(); } }
    else { g.fillStyle = "#fff4d8"; g.beginPath(); g.arc(128, 150, 54, Math.PI, 0); g.fill(); g.fillRect(40, 150, 176, 6); }
    return c.toDataURL("image/png").split(",")[1];
  }, kind);
  return Buffer.from(data, "base64");
}
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });
const step = (page: Page, name: string) => { const label = new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`);
  return page.getByRole("button", { name: label }).or(page.getByRole("link", { name: label })).or(page.getByRole("tab", { name: label })).first(); };
const saved = (page: Page) => expect(page.locator('[data-save-state="saved"]:visible, [role="status"]:has-text("Draft saved.")').first()).toBeVisible();

/** One scene at 390 and 1440 px in both schemes: axe (WCAG 2.0 to 2.2 A and AA), no sideways overflow, 44px targets on a phone, and a screenshot. */
async function audit(pub: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await pub.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // The page picks its scheme from the device when it loads; apply the same on the open page so a flow keeps its state.
    await pub.evaluate((mode) => { const d = document.documentElement; d.dataset.theme = mode; d.classList.toggle("dark", mode === "dark"); }, scheme);
    for (const [label, width, height] of [["390", 390, 844], ["1440", 1440, 900]] as const) {
      await pub.setViewportSize({ width, height });
      await settleForAxe(pub);
      const found = (await new AxeBuilder({ page: pub }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect(found.map((v) => `${name} ${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await pub.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 390) expect(await pub.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-public-ministry] a, [data-public-ministry] button, [data-public-ministry] [role=tab], [data-public-ministry] select")]
        .filter((el) => el.getClientRects().length > 0 && !el.closest("[inert]") && !el.classList.contains("sr-only")).filter((el) => { const r = el.getBoundingClientRect(); return r.height < 43.5 || (r.width < 43.5 && !el.closest("[data-public-rsvp]")); })
        .map((el) => `${el.tagName} ${el.textContent?.trim().slice(0, 24)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`)), `${name} ${scheme} targets`).toEqual([]);
      await pub.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await pub.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await pub.setViewportSize({ width: 1280, height: 900 });
}

/** The person's own pages at 390 and 1440 in both schemes: axe, no sideways scroll, and a screenshot. */
async function accountAudit(me: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await me.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await me.evaluate((mode) => { const d = document.documentElement; d.dataset.theme = mode; d.classList.toggle("dark", mode === "dark"); }, scheme);
    for (const [label, width, height] of [["390", 390, 844], ["1440", 1440, 900]] as const) {
      await me.setViewportSize({ width, height });
      await settleForAxe(me);
      const found = (await new AxeBuilder({ page: me }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect(found.map((v) => `${name} ${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await me.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await me.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png` });
    }
  }
  await me.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await me.setViewportSize({ width: 390, height: 844 });
}

test("public ministry page", async ({ page, browser }) => {
  test.setTimeout(600000);
  const handle = `open-fields-${Date.now().toString(36)}`;
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Open Fields Ministry", audience: "church" })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  // Two ways to give (nothing is paid or sent) and a Ways to give block on the page.
  for (const method of [{ kind: "paypal", label: "PayPal", url: "https://paypal.me/openfields" }, { kind: "bank_transfer", label: "Bank transfer", iban: "GB82WEST12345698765432", bic: "WESTGB2L", accountHolder: "Open Fields Ministry" }])
    expect((await post(page, `/api/workspaces/${tenant}/giving/methods`, { ...method, enabled: true })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByLabel("Short bio (one line)").fill("Preaching the Gospel. Making disciples.");
  await page.locator('[data-testid="cover-input"]').first().setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: await drawn(page, "cover") });
  await expect(page.getByText("Cover updated.").first()).toBeVisible({ timeout: 90_000 });
  await page.locator('[data-testid="cover-input"]').nth(1).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await drawn(page, "logo") });
  await expect(page.getByText("Photo updated.").first()).toBeVisible({ timeout: 90_000 });
  await step(page, "Links and blocks").click();
  await page.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByLabel("Label").first().fill("Watch services");
  await page.getByLabel("Link", { exact: true }).first().fill("https://example.org/watch");
  await page.getByRole("button", { name: "Add block" }).click();
  await page.getByRole("menuitem", { name: /^Give/ }).click();
  await step(page, "Publish").click();
  await page.getByLabel("Address name").fill(handle);
  await expect(page.getByText("Available.")).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });

  // One fundraiser with a public page (amount shown, so its currency is known) and one that stays a draft.
  const idem = () => ({ "idempotency-key": crypto.randomUUID() });
  const fund = await (await page.request.post(`/api/workspaces/${tenant}/fundraising`, { headers: { origin, ...idem() }, data: { title: "Local outreach", goalCents: "500000", currency: "EUR" } })).json();
  expect((await page.request.put(`/api/workspaces/${tenant}/fundraising/${fund.id}/page`, { headers: { origin }, data: { slug: `local-outreach-${handle}`.slice(0, 40), description: "Helps teams reach families in the city.", showAmount: true } })).status()).toBe(200);
  expect((await page.request.patch(`/api/workspaces/${tenant}/fundraising/${fund.id}`, { headers: { origin }, data: { version: 1, action: "open" } })).status()).toBe(200);

  // Publish > Pages lists the ministry's own giving page, at its address, and opens the ways to give.
  await page.goto(`/workspaces/${tenant}/pages`);
  const ownRow = page.locator('[data-website-row="givePage"]');
  await expect(ownRow).toContainText("Your giving page");
  await expect(ownRow).toContainText(`/@${handle}/give`);
  await expect(ownRow.locator("a")).toHaveAttribute("href", `/workspaces/${tenant}/giving/ways-to-give`);

  // Two public events, one in person and one online, and one that stays private.
  const day = (days: number, hour: number) => new Date(Date.now() + days * 86_400_000 + hour * 3_600_000).toISOString();
  const slugs: string[] = [];
  for (const [title, online, listed] of [["Sunday gathering", false, true], ["Christmas prayer night", true, true], ["Staff retreat", false, false]] as const) {
    const id = crypto.randomUUID();
    const base = { version: 0, title, description: `${title}: worship together and share a meal.`, timeZone: "America/New_York", startsAt: day(slugs.length + 3, 10), endsAt: day(slugs.length + 3, 12), capacity: 40, joinUrl: null, location: "12 Main Street, Orlando" };
    expect((await page.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: base })).status()).toBe(200);
    expect((await page.request.patch(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } })).status()).toBe(200);
    const listing = await page.request.put(`/api/workspaces/${tenant}/events/${id}/public-page`, { headers: { origin }, data: { listed, online, showLocation: !online } });
    expect(listing.status()).toBe(200);
    if (listed) slugs.push((await listing.json()).slug);
  }

  const visitor = await browser.newContext({ baseURL: origin, reducedMotion: "reduce" });
  const pub = await visitor.newPage();
  await expect(async () => { expect((await pub.goto(`/@${handle}/ministry`))?.status()).toBe(200); }).toPass();
  // At the end of the page the last line stands clear of the floating Give bar (24px at least), on a phone.
  const before = pub.viewportSize()!;
  await pub.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => pub.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    return document.querySelector("[data-public-ministry] > footer")!.getBoundingClientRect().top - document.querySelector("[data-made-with-harvest]")!.getBoundingClientRect().bottom;
  })).toBeGreaterThanOrEqual(24);
  await pub.setViewportSize(before);
  await expect(pub.getByRole("heading", { name: "Open Fields Ministry", level: 1 })).toBeVisible();
  await expect(pub.getByText(`@${handle}`).first()).toBeVisible();
  await expect(pub.getByRole("tab")).toHaveCount(3);
  // Events: date-box rows (listed events only), the All / In person / Online chips and the detail sheet. A signed-out visitor is sent to sign in to RSVP.
  await expect(pub.getByRole("button", { name: /Sunday gathering/ })).toBeVisible();
  await expect(pub.getByText("Staff retreat")).toHaveCount(0);
  await pub.getByRole("tab", { name: "Events" }).click();
  await pub.getByRole("button", { name: "Online", exact: true }).click();
  await expect(pub.getByRole("button", { name: /Christmas prayer night/ })).toBeVisible();
  await expect(pub.getByRole("button", { name: /Sunday gathering/ })).toHaveCount(0);
  await pub.getByRole("button", { name: "In person", exact: true }).click();
  await expect(pub.getByRole("button", { name: /Sunday gathering/ })).toBeVisible();
  await pub.getByRole("button", { name: /Sunday gathering/ }).click();
  await expect(pub.getByRole("dialog").getByText("12 Main Street, Orlando")).toBeVisible();
  await expect(pub.getByRole("dialog").getByRole("link", { name: "Sign in to RSVP" })).toHaveAttribute("href", new RegExp(`/sign-in\\?next=.*events%2F${slugs[0]}`));
  await pub.keyboard.press("Escape");
  await pub.getByRole("tab", { name: "Overview" }).click();
  // The event's own page: the online event never shows a place.
  expect((await pub.goto(`/@${handle}/events/${slugs[1]}`))?.status()).toBe(200);
  await expect(pub.getByRole("heading", { name: "Christmas prayer night", level: 1 })).toBeVisible();
  await expect(pub.getByText("Main Street")).toHaveCount(0);
  expect((await pub.goto(`/@${handle}/events/no-such-event`))?.status()).toBe(404);
  await pub.goto(`/@${handle}/ministry`);
  // A signed-in visitor RSVPs to a listed public event; the answer can be changed.
  const own = await page.context().newPage();
  await own.goto(`/@${handle}/events/${slugs[0]}`);
  const response = own.waitForResponse(res => res.url().endsWith(`/@${handle}/events/${slugs[0]}/rsvp`) && res.request().method() === "POST");
  await own.getByRole("button", { name: "Going", exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(own.getByText("You answered Going.")).toBeVisible();
  await own.locator("[data-answer-row]").getByRole("button", { name: "Change" }).click();
  await own.getByRole("button", { name: "Not going", exact: true }).click();
  await expect(own.getByText("You answered Not going.")).toBeVisible();
  // An email's "Going" button: the answer is made ready and nothing is recorded until the person presses it.
  const posts: string[] = [];
  own.on("request", (sent) => { if (sent.method() === "POST" && sent.url().endsWith("/rsvp")) posts.push(sent.url()); });
  await own.goto(`/@${handle}/events/${slugs[0]}?answer=going`);
  await expect(own.getByText("Press Going to confirm.")).toBeVisible();
  await own.waitForLoadState("networkidle");
  expect(posts).toEqual([]);
  await own.getByRole("button", { name: "Going", exact: true }).click();
  await expect(own.getByText("You answered Going.")).toBeVisible();
  expect(posts).toHaveLength(1);
  await own.close();
  // Signed out, the answer is kept through sign-in.
  await pub.goto(`/@${handle}/events/${slugs[0]}?answer=not-going`);
  await expect(pub.getByRole("link", { name: "Sign in to RSVP" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(`/@${handle}/events/${slugs[0]}?answer=not-going`)}`);
  // A brand-new person, through the real sign-in: straight back on the event with the answer ready and nothing recorded, and straight back on the ministry's page.
  const newcomer = async (open: (fresh: Page) => Promise<void>) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const fresh = await context.newPage(), email = `newcomer-${randomUUID()}@example.test`;
    await ownAddress(fresh);
    await open(fresh);
    await fresh.getByLabel("Email address").fill(email);
    await fresh.getByRole("button", { name: "Continue", exact: true }).click();
    let code = "";
    await expect.poll(async () => {
      const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
      code = lines.map((line) => JSON.parse(line) as { to: string; text: string }).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
      return code.length;
    }).toBe(6);
    await fresh.getByLabel("Six-digit code").fill(code);
    return { context, fresh };
  };
  const answering = await newcomer(async (fresh) => {
    await fresh.goto(`/@${handle}/events/${slugs[0]}?answer=going`);
    await fresh.getByRole("link", { name: "Sign in to RSVP" }).click();
  });
  const answers: string[] = [];
  answering.fresh.on("request", (sent) => { if (sent.method() === "POST" && sent.url().endsWith("/rsvp")) answers.push(sent.url()); });
  await answering.fresh.waitForURL(`**/@${handle}/events/${slugs[0]}?answer=going`);
  await expect(answering.fresh.getByText("Press Going to confirm.")).toBeVisible();
  await answering.fresh.waitForLoadState("networkidle");
  expect(answers).toEqual([]);
  await answering.fresh.getByRole("button", { name: "Going", exact: true }).click();
  await expect(answering.fresh.getByText("You answered Going.")).toBeVisible();
  await answering.context.close();
  const following = await newcomer(async (fresh) => {
    await fresh.goto(`/@${handle}/ministry`);
    await fresh.getByRole("link", { name: "Follow", exact: true }).click();
  });
  await following.fresh.waitForURL((url) => decodeURIComponent(url.pathname).startsWith(`/@${handle}`));
  await expect(following.fresh.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
  await following.context.close();
  // Give: the page's Give button opens the ministry's own ways to give, with no amount step. An older address with an amount opens the same page.
  await pub.goto(`/@${handle}/ministry`);
  await pub.getByRole("link", { name: "Give" }).first().click();
  await expect(pub.getByRole("heading", { name: "Open Fields Ministry", level: 1 })).toBeVisible();
  await expect(pub.locator("[data-ways-to-give]")).toContainText("PayPal");
  // Nothing is collected: no name, email or card field exists on the page.
  await expect(pub.locator("main input")).toHaveCount(0);
  await audit(pub, "give");
  await pub.goto(`/@${handle}/give?amount=40&fund=local-outreach`);
  await expect(pub.locator("[data-ways-to-give]")).toContainText("PayPal");
  await pub.goto(`/@${handle}/ministry`);
  // Share dialog shows the public link with Copy.
  await pub.getByRole("button", { name: "Share" }).click();
  await expect(pub.getByRole("dialog").getByRole("textbox")).toHaveValue(new RegExp(`/@${handle}$`));
  await expect(pub.getByRole("button", { name: "Copy link" })).toBeVisible();
  await pub.keyboard.press("Escape");
  await audit(pub, "ministry");
  // A visitor who is not signed in gets a link to sign in and come back; nothing is followed for them.
  await expect(pub.getByRole("link", { name: "Follow", exact: true })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent(`/@${handle}/ministry`)}`);
  await visitor.close();

  // A signed-in person follows the ministry, finds it under Churches > Following, sees its events on Activity, marks them read and unfollows.
  const follower = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const me = await follower.newPage();
  await signIn(me);
  expect((await post(me, "/api/account/onboarding", { action: "save", name: "Ruth Example", locale: null, cityRegion: null })).ok()).toBe(true);
  await me.goto(`/@${handle}/ministry`);
  await me.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(me.getByRole("button", { name: "Following", exact: true })).toHaveAttribute("aria-pressed", "true");
  await audit(me, "ministry-followed");
  // Only what appears after the follow is news: two events listed now.
  for (const [title, days] of [["Harvest supper", 9], ["Youth evening", 10]] as const) {
    const id = crypto.randomUUID();
    expect((await page.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { version: 0, title, description: "Synthetic.", timeZone: "America/New_York", startsAt: day(days, 10), endsAt: day(days, 12), capacity: 40, joinUrl: null, location: "12 Main Street, Orlando" } })).status()).toBe(200);
    expect((await page.request.patch(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } })).status()).toBe(200);
    expect((await page.request.put(`/api/workspaces/${tenant}/events/${id}/public-page`, { headers: { origin }, data: { listed: true, online: false, showLocation: true } })).status()).toBe(200);
  }
  await me.setViewportSize({ width: 390, height: 844 });
  await me.goto("/account/activity?kind=ministries");
  const rows = me.locator('[data-activity-row="feedEvent"]');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Open Fields Ministry");
  await expect(rows.first()).toContainText("New");
  await expect(me.locator('[data-activity-row="church"]')).toContainText("Followed Open Fields Ministry");
  await accountAudit(me, "activity-ministries");
  await me.getByRole("button", { name: "Mark all read" }).click();
  await expect(me.getByRole("button", { name: "Mark all read" })).toHaveCount(0);
  await expect(rows.first()).not.toContainText("New");
  await me.goto("/account/churches");
  // Once the page is ready Filters only changes the address, so it answers at once, also with no connection.
  // The map is still loading at first: the connection goes only once the page is quiet.
  await me.waitForLoadState("networkidle");
  const listButton = me.getByRole("button", { name: "List", exact: true });
  if (await listButton.isVisible()) await listButton.click();
  await me.context().setOffline(true);
  await showInDirectory(me, me.locator("body"), "following");
  await expect(me).toHaveURL(/show=following/);
  await me.context().setOffline(false);
  const row = me.getByTestId("ministry-row");
  await expect(row).toContainText("Open Fields Ministry");
  await accountAudit(me, "churches-following");
  // From 1024px the ministry opens in a dialog, not a full-width drawer.
  await me.setViewportSize({ width: 1440, height: 900 });
  await row.click();
  const dialog = me.getByRole("dialog", { name: "Ministry" });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(520);
  for (const scheme of ["light", "dark"] as const) {
    await me.evaluate((mode) => { const d = document.documentElement; d.dataset.theme = mode; d.classList.toggle("dark", mode === "dark"); }, scheme);
    await me.screenshot({ path: `${evidence}/churches-ministry-dialog-1440-${scheme}.png` });
  }
  await me.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await me.setViewportSize({ width: 390, height: 844 });
  await row.click();
  await expect(me.locator("[data-ministry-detail]").getByRole("link", { name: "View page" })).toHaveAttribute("href", `/@${handle}/ministry`);
  await me.locator("[data-ministry-detail]").getByRole("button", { name: "Unfollow" }).click();
  await expect(row).toHaveCount(0);
  await expect(me.getByText("You are not following any church")).toBeVisible();
  await me.goto("/account/activity?kind=ministries");
  await expect(me.locator("[data-activity-row]")).toHaveCount(0);
  await follower.close();
});
