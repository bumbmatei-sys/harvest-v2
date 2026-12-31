import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Missing screens `pledges`, `givers` and the gifts page on a computer (`money`): owners and admins only; currencies side by side, never added.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const evidence = "audit-shots/money";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const longName = "Bartholomew-Alexander Featherstonehaugh of the Northern Valley Fellowship Outreach Team";

/** A long name stays inside a phone window: nothing is wider than it, and Close stays on screen. */
async function fits(window: Locator, name: string) {
  await expect.poll(() => window.evaluate((node) => Math.max(node.scrollWidth - node.clientWidth,
    ...[...node.querySelectorAll("*")].filter((item) => item.getClientRects().length && !item.closest(".sr-only, .truncate"))
      .map((item) => Math.round(item.getBoundingClientRect().right - node.getBoundingClientRect().right)))), { message: name }).toBeLessThanOrEqual(0);
}

async function look(page: Page, name: string, scope: string, widths: readonly (readonly [number, number])[] = [[390, 844], [820, 1180], [1440, 900]]) {
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of widths) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload();
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await page.setViewportSize({ width, height });
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width < 1024) expect(await page.locator(scope).locator("a:visible, button:visible").evaluateAll((all) => all.filter((item) => item.getBoundingClientRect().height < 44).map((item) => item.outerHTML.slice(0, 120)))).toEqual([]);
    await page.screenshot({ path: `${evidence}/${name}-${width}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
}

test("pledges, givers and the gift totals: owners see them, members do not", async ({ page, browser }) => {
  test.setTimeout(600000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const post = async (path: string, data: unknown, headers: Record<string, string> = {}) => {
    const response = await page.request.post(`${api}${path}`, { headers: { origin, ...headers }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return response.json();
  };
  // Nothing yet: each empty screen shows the way forward.
  await page.goto(`/workspaces/${tenant}/giving/pledges`);
  await expect(page.locator("[data-pledges]").getByRole("link", { name: "New fundraiser" })).toBeVisible();
  await page.goto(`/workspaces/${tenant}/giving/donors`);
  await expect(page.locator("[data-givers]").getByRole("button", { name: "Record gift" })).toBeVisible();
  const people: Record<string, string> = {};
  for (const name of ["Ruth Cole", "James Turner", "Lena Koch", "Esther Nkem"]) people[name] = (await post("/contacts", { name, email: `${name.split(" ")[0]!.toLowerCase()}@example.test` })).id as string;
  const roof = (await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" }, { "idempotency-key": randomUUID() })).id as string;
  const trip = (await post("/fundraising", { title: "Mission trip", goalCents: "200000", currency: "EUR" }, { "idempotency-key": randomUUID() })).id as string;
  const pledge = (fundraising: string, name: string, amountCents: string, expectedOn: string) => post(`/fundraising/${fundraising}/pledges`, { amountCents, contactId: people[name], expectedOn }, { "idempotency-key": randomUUID() });
  const ruth = (await pledge(roof, "Ruth Cole", "50000", day(60))).id as string;
  await pledge(roof, "James Turner", "120000", day(150));
  await pledge(trip, "Lena Koch", "25000", day(-6));
  const gift = (path: string, data: Record<string, unknown>) => post(path, { giftDate: day(0), confirmed: true, ...data }, { "idempotency-key": randomUUID() });
  await gift(`/fundraising/${roof}/gifts`, { amountCents: "20000", pledgeId: ruth, methodLabel: "Bank transfer" });
  await gift("/giving/gifts", { amountCents: "8000", currency: "USD", contactId: people["Esther Nkem"], methodLabel: "Cash" });
  await gift("/giving/gifts", { amountCents: "5000", currency: "EUR", contactId: people["Esther Nkem"], methodLabel: "Card" });
  await post("/contacts", { name: longName });
  await post("/giving/recurrences", { contactId: people["Ruth Cole"], amountCents: "15000", currency: "USD", frequency: "monthly", startsOn: day(-40) });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/giving/pledges`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const pledges = page.locator("[data-pledges]");
  // One total for each currency.
  await expect(pledges.locator('[data-pledge-total="USD"]')).toContainText("$1,500");
  await expect(pledges.locator('[data-pledge-total="EUR"]')).toContainText("€250");
  await expect(pledges.locator('[data-pledge="Ruth Cole"]')).toContainText("$300 left");
  await expect(pledges.getByRole("button", { name: "Late, 1" })).toBeVisible();
  await look(page, "pledges", "[data-pledges]");
  await pledges.locator('[data-pledge="James Turner"]').click();
  const drawer = page.locator("[data-pledge-drawer]");
  await drawer.getByRole("button", { name: "Accept pledge" }).click();
  await expect(drawer.getByRole("button", { name: "Accept pledge" })).toHaveCount(0);
  await drawer.getByRole("button", { name: "Cancel pledge" }).click();
  await expect(drawer.getByRole("button", { name: "Cancel pledge" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await pledges.getByRole("button", { name: "Done", exact: true }).click();
  await expect(pledges.locator('[data-pledge="James Turner"]')).toContainText("Cancelled");
  await pledges.locator("[data-pledge-new]:visible").click();
  const adding = page.locator("[data-pledge-new-drawer]");
  // The drawer starts on the newest fundraiser; this pledge is for the roof.
  await adding.locator("#pledge-fundraising").selectOption(roof);
  // Someone who is not in People yet is added from the search, and what is typed in the form stays.
  await adding.getByLabel("Amount").fill("75");
  await adding.locator("[data-pledge-person]").click();
  await page.getByPlaceholder("Search people").fill("Bartholomew");
  await page.getByRole("option", { name: longName, exact: true }).click();
  await fits(adding, "new pledge");
  await adding.getByRole("button", { name: "Clear person" }).click();
  await adding.locator("[data-pledge-person]").click();
  await page.getByPlaceholder("Search people").fill("Paul Stone");
  await page.getByRole("option", { name: "Create person “Paul Stone”" }).click();
  await expect(adding.locator("[data-pledge-person]")).toHaveText("Paul Stone");
  await expect(adding.getByLabel("Or type a name")).toHaveCount(0);
  await expect(adding.getByLabel("Amount")).toHaveValue("75");
  await adding.getByRole("button", { name: "Add", exact: true }).click();
  await expect(adding).toHaveCount(0);
  await pledges.getByRole("button", { name: "Open", exact: true }).click();
  await expect(pledges.locator('[data-pledge="Paul Stone"]')).toBeVisible();

  // The fundraiser's own windows choose a person too, and a gift towards a pledge asks for nobody.
  await page.goto(`/workspaces/${tenant}/giving/fundraising/${roof}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  // A long name keeps both of the fundraiser's windows the width of the phone.
  for (const [open, title] of [["Record pledge", "Record a pledge"], ["Record gift", "Record a confirmed gift"]] as const) {
    await page.getByRole("button", { name: open }).click();
    const window = page.getByRole("dialog", { name: title });
    await window.getByRole("button", { name: "Choose person" }).click();
    await page.getByPlaceholder("Search people").fill("Bartholomew");
    await page.getByRole("option", { name: longName, exact: true }).click();
    await expect(window.locator("[data-gift-person]")).toHaveText(longName);
    await fits(window, open);
    await page.keyboard.press("Escape");
    const discard = page.getByRole("alertdialog").getByRole("button", { name: "Discard" });
    if (await discard.isVisible()) await discard.click();
    await expect(window).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Record gift" }).click();
  const direct = page.getByRole("dialog", { name: "Record a confirmed gift" });
  await direct.getByLabel("Amount").fill("30");
  await direct.getByRole("combobox", { name: "Pledge" }).click();
  await page.getByRole("option", { name: /Paul Stone/ }).click();
  await expect(direct.locator("[data-gift-person]")).toHaveCount(0);
  await direct.getByRole("combobox", { name: "Pledge" }).click();
  await page.getByRole("option", { name: "No pledge" }).click();
  await direct.getByRole("button", { name: "Choose person" }).click();
  await page.getByPlaceholder("Search people").fill("Nora Hill");
  await page.getByRole("option", { name: "Create person “Nora Hill”" }).click();
  await expect(direct.locator("[data-gift-person]")).toHaveText("Nora Hill");
  await direct.getByLabel("Our ministry confirmed this gift outside Harvest.").check();
  await direct.getByRole("button", { name: "Record gift" }).click();
  await expect(direct).toHaveCount(0);
  await expect(page.getByText("Nora Hill").first()).toBeVisible();

  await page.goto(`/workspaces/${tenant}/giving/donors`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const givers = page.locator("[data-givers]");
  await expect(givers.locator('[data-giver="Esther Nkem"]')).toHaveCount(1);
  await expect(givers.locator('[data-giver="Esther Nkem"]')).toContainText("$80");
  await expect(givers.locator('[data-giver="Esther Nkem"]')).toContainText("€50");
  await expect(givers.locator('[data-giver="Ruth Cole"]')).toContainText("Every month");
  await look(page, "givers", "[data-givers]");
  await givers.getByRole("button", { name: "Recurring" }).click();
  await expect(givers.locator("[data-giver]")).toHaveCount(1);
  await givers.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search givers" }).fill("esth");
  await expect(givers.locator("[data-giver]")).toHaveCount(1);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/giving/gifts`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const totals = page.locator("[data-gift-totals]");
  // $200 to the roof, $80 from Esther and the $30 just recorded for Nora.
  await expect(totals).toContainText("$310");
  await expect(totals).toContainText("€50");
  await expect(totals).toContainText("$150");
  await expect(page.getByText("Bank transfer").filter({ visible: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "This month" }).filter({ visible: true }).click();
  await expect(page.getByText("Bank transfer").filter({ visible: true }).first()).toBeVisible();
  await look(page, "gifts", "[data-gifts-screen]", [[1440, 900]]);
  // On a computer: Gifts leads to Givers, Fundraising to Pledges.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("[data-gifts-givers]").click();
  await expect(page.locator("[data-givers]")).toBeVisible();
  await page.goto(`/workspaces/${tenant}/giving/fundraising`);
  await page.locator("[data-fundraising-pledges]").click();
  await expect(page.locator("[data-pledges]")).toBeVisible();

  // A member sees neither screen.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const member = await context.newPage();
  const email = await signIn(member);
  expect((await page.request.put(`${api}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
  for (const [path, mark] of [["pledges", "[data-pledges]"], ["donors", "[data-givers]"]] as const) {
    await member.goto(`/workspaces/${tenant}/giving/${path}`);
    await expect(member.locator("main")).not.toContainText("Ruth Cole");
    await expect(member.locator(mark)).toHaveCount(0);
  }
  await context.close();
});
