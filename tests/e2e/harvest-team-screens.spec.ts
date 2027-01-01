import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";
import { settleForAxe } from "./helpers/settle";

// The team's Home, Ministries, Team and History (harvest-team drawing), phone and computer, light and dark.
async function look(page: Page, name: string) {
  await settleForAxe(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name).toBe(true);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, name).toEqual([]);
  if (process.env.TEAM_SHOTS) await page.screenshot({ path: `${process.env.TEAM_SHOTS}/s-${name}.png` });
}

test("an owner sees Home, a ministry, the team and the history", async ({ page }) => {
  test.setTimeout(600_000);
  const email = `staff-screens-${randomUUID()}@example.test`;
  await signIn(page, email);
  const admin = await discoverAdmin();
  try {
    await admin.q("update users set name = 'Daniel Park' where email = $1", [email]);
    const [me] = await admin.q<{ id: string }>("select id from users where email = $1", [email]);
    const tenant = randomUUID(), name = `Grace Church ${tenant.slice(0, 4)}`;
    await admin.q("select set_config('app.platform_ministries', 'on', false)");
    await admin.q("insert into workspaces(tenant_id, name, created_by) values ($1, $2, $3)", [tenant, name, me!.id]);
    await admin.q("insert into ministry_plans(tenant_id, plan) values ($1, 'pro')", [tenant]);
    await admin.grantStaff(email, "owner");

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/platform");
    await expect(page.locator("[data-staff-hero]")).toContainText("Daniel", { timeout: 180_000 });
    await look(page, "home-desk");
    await page.goto("/platform/ministries");
    await page.getByRole("searchbox", { name: "Search ministries" }).fill(name);
    await page.getByRole("searchbox", { name: "Search ministries" }).press("Enter");
    await expect(page.locator("[data-staff-ministries] li")).toHaveCount(1, { timeout: 180_000 });
    // The words searched for are never in the address.
    expect(new URL(page.url()).search).toBe("");
    await look(page, "ministries-desk");
    await page.getByRole("link", { name }).click();
    await expect(page.locator("[data-staff-ministry]")).toContainText("Public page", { timeout: 180_000 });
    await look(page, "ministry-desk");
    await page.goto("/platform/team");
    await expect(page.locator("[data-staff-team]")).toContainText("Daniel Park", { timeout: 180_000 });
    await look(page, "team-desk");
    await page.getByRole("button", { name: "Add someone" }).click();
    await page.getByRole("textbox", { name: "Email" }).fill("joel@example.test");
    await look(page, "add-desk");
    await page.getByRole("button", { name: "Invite" }).click();
    await expect(page.locator("[data-staff-link]")).toHaveValue(/\/platform\/join\?invite=/, { timeout: 180_000 });
    await page.getByRole("button", { name: "Close" }).first().click();
    await expect(page.locator("[data-staff-invited]")).toContainText("joel@example.test", { timeout: 180_000 });
    await page.goto("/platform/history");
    await expect(page.locator("[data-staff-history]").first()).toContainText(`Opened ${name}`, { timeout: 180_000 });
    await look(page, "history-desk");

    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path, shot, marker] of [["/platform/home", "home", "[data-staff-hero]"], ["/platform/ministries", "ministries", "[data-staff-ministries]"],
      [`/platform/ministries/${tenant}`, "ministry", "[data-staff-ministry]"], ["/platform/team", "team", "[data-staff-team]"], ["/platform/history", "history", "[data-staff-history]"]] as const) {
      await page.goto(path);
      await expect(page.locator(marker).first()).toBeVisible({ timeout: 180_000 });
      await look(page, shot);
    }
    await page.goto("/platform/team");
    await page.getByRole("button", { name: "Add someone" }).click();
    await look(page, "add");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/platform/home");
    await expect(page.locator("[data-staff-hero]")).toBeVisible({ timeout: 180_000 });
    await look(page, "home-dark");
  } finally { await admin.end(); }
});

test("choosing a role only marks it, by tap or arrow key, until the question is answered", async ({ page }) => {
  test.setTimeout(600_000);
  const stamp = randomUUID().slice(0, 8), owner = `staff-role-owner-${stamp}@example.test`, other = `staff-role-other-${stamp}@example.test`;
  await signIn(page, owner);
  const admin = await discoverAdmin();
  try {
    const otherId = randomUUID();
    await admin.q("insert into users (id, name, email, email_verified) values ($1, 'Ruth Cole', $2, true)", [otherId, other]);
    await admin.grantStaff(owner, "owner");
    await admin.grantStaff(other, "admin");
    const role = async () => { await admin.q("select set_config('app.platform_staff', 'on', false)"); return (await admin.q<{ role: string }>("select role from platform_staff where user_id = $1 and revoked_at is null", [otherId]))[0]!.role; };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/platform/team");
    const row = page.getByRole("button", { name: /Ruth Cole/ });
    await row.click();
    const change = page.getByRole("button", { name: "Change role" });
    // A tap on Owner marks it and changes nothing.
    await page.getByRole("radio", { name: /^Owner/ }).click();
    await expect(change).toBeVisible();
    expect(await role()).toBe("admin");
    // Nor do the arrow keys.
    await page.getByRole("radio", { name: /^Admin/ }).click();
    await page.keyboard.press("ArrowDown", { delay: 100 }); // held as a finger holds it: the group moves focus a tick after the key goes down
    await expect(page.getByRole("radio", { name: /^Helper/ })).toBeChecked();
    expect(await role()).toBe("admin");
    await change.click();
    const question = page.getByRole("alertdialog", { name: "Make Ruth Cole a Helper?" });
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Cancel" }).click();
    expect(await role()).toBe("admin");
    await change.click();
    await question.getByRole("button", { name: "Change role" }).click();
    await expect.poll(role).toBe("helper");
    // Escape leaves the sheet and the focus is back on the row.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Change role" })).toHaveCount(0);
    await expect(row).toBeFocused();
    // Taking an invitation back asks first.
    await page.getByRole("button", { name: "Add someone" }).click();
    await page.getByRole("textbox", { name: "Email" }).fill(`invited-${stamp}@example.test`);
    await page.getByRole("button", { name: "Invite" }).click();
    await expect(page.locator("[data-staff-link]")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).first().click();
    await page.getByRole("button", { name: new RegExp(`invited-${stamp}`) }).click();
    await page.getByRole("button", { name: "Take back the invitation" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator("[data-staff-invited]")).toContainText(`invited-${stamp}`);
    await page.getByRole("button", { name: "Take back the invitation" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Take back the invitation" }).click();
    await expect(page.getByText(`invited-${stamp}@example.test`)).toHaveCount(0);
  } finally { await admin.end(); }
});

test("Show more on a search adds the rows and puts the keyboard on the first new one", async ({ page }) => {
  test.setTimeout(600_000);
  const stamp = randomUUID().slice(0, 8), owner = `staff-more-${stamp}@example.test`;
  await signIn(page, owner);
  const admin = await discoverAdmin();
  try {
    await admin.grantStaff(owner, "owner");
    const [me] = await admin.q<{ id: string }>("select id from users where email = $1", [owner]);
    await admin.q("select set_config('app.platform_ministries', 'on', false)");
    for (let n = 0; n < 55; n++) await admin.q("insert into workspaces(tenant_id, name, created_by) values ($1, $2, $3)", [randomUUID(), `Parish ${stamp} ${String(n).padStart(2, "0")}`, me!.id]);
    await page.goto("/platform/ministries");
    const search = page.getByRole("searchbox", { name: "Search ministries" });
    await search.fill(`Parish ${stamp}`);
    await search.press("Enter");
    const rows = page.locator("[data-staff-ministries] li"), more = page.getByRole("button", { name: "Show more" });
    // The full list has 50 rows too: the button (a link there) says the search has answered.
    await expect(more).toBeVisible({ timeout: 180_000 });
    await expect(rows).toHaveCount(50);
    const names = () => rows.getByRole("link").allTextContents(), firstPart = await names();
    // The next part fails, then is refused: the rows stay, the button stays, and pressing again asks for the same part.
    const offsets: number[] = [], answers = [500, 429];
    await page.route("**/api/platform/ministries/search", (route) => {
      offsets.push((route.request().postDataJSON() as { offset: number }).offset);
      const status = answers.shift();
      return status ? route.fulfill({ status, json: {} }) : route.fallback();
    });
    for (const text of ["That search did not work", "Too many searches"]) {
      await more.click();
      await expect(page.getByRole("alert").filter({ hasText: text })).toBeVisible();
      await expect(rows).toHaveCount(50);
    }
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(55);
    expect(offsets).toEqual([50, 50, 50]);
    const all = await names();
    expect(all.slice(0, 50)).toEqual(firstPart);
    expect(new Set(all.map((text) => /Parish \w+ (\d\d)/.exec(text)![1])).size).toBe(55);
    await expect(page.getByRole("alert").filter({ hasText: /try again/i })).toHaveCount(0);
    await expect(rows.nth(50).getByRole("link")).toBeFocused();
    await expect(more).toHaveCount(0);
    // A new search starts over.
    await search.fill(`Parish ${stamp} 0`);
    await search.press("Enter");
    await expect(rows).toHaveCount(10);
  } finally { await admin.end(); }
});

test("the phone's team page names itself once", async ({ page }) => {
  test.setTimeout(600_000);
  const owner = `staff-once-${randomUUID().slice(0, 8)}@example.test`;
  await signIn(page, owner);
  const admin = await discoverAdmin();
  try { await admin.grantStaff(owner, "owner"); } finally { await admin.end(); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/platform/team");
  await expect(page.locator("[data-staff-team]")).toBeVisible({ timeout: 180_000 });
  // The header shows the name; the only heading beside it is the page's own, for screen readers, and no section repeats it.
  await expect(page.locator("[data-staff-phone-header]").getByText("Team", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Team", exact: true })).toHaveCount(1);
});
