import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { addMember, api, seedFollowUp, type SeededCase } from "./helpers/follow-up";
import { origin, signIn } from "./helpers/session";
import { pageLink, tabItem, unifiedNavOn } from "./helpers/unified-nav";

// Kit PR 6: the follow-up queue and case detail (HC-13 screens). Presentation only; the case API and the database policy stay the enforcement.
// Synthetic data, the local mock mailbox and the local intake mode only: nothing is sent.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ reducedMotion: "reduce", actionTimeout: 20_000, navigationTimeout: 60_000, deviceScaleFactor: 2 });
test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
const widths = [360, 390, 768, 1280, 1440] as const;
const evidence = "docs/screenshots/kit-pr6";

async function setMode(page: Page, mode: "light" | "dark") {
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  if (await page.locator("html").getAttribute("data-theme") !== mode) {
    await page.evaluate((value) => localStorage.setItem("harvest-color-mode", value), mode);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
  }
}
async function audit(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} overflow`).toBe(true);
}
async function tall(locator: ReturnType<Page["locator"]>, min = 44) {
  for (const item of await locator.all()) { const box = await item.boundingBox(); if (box) expect(box.height, await item.innerText().catch(() => "")).toBeGreaterThanOrEqual(min - 0.5); }
}
// The unified phone draws a chip 31px high with an invisible extension to 44px, so its tap area is proved by hit testing: a touch 21px above and
// below the chip's middle must land on the chip itself.
async function tappable(locator: ReturnType<Page["locator"]>) {
  for (const item of await locator.all()) {
    await item.scrollIntoViewIfNeeded();
    const hits = await item.evaluate((node) => { const box = node.getBoundingClientRect(), x = box.left + Math.min(box.width / 2, 12), y = box.top + box.height / 2;
      return [-21.5, 21.5].map((offset) => node.contains(document.elementFromPoint(x, y + offset))); });
    expect(hits, await item.innerText()).toEqual([true, true]);
  }
}
const userId = async (page: Page) => ((await (await page.request.get("/api/auth/get-session")).json()).user.id as string);
// A case's row is named by its person (for whoever may open the contact); each carries its case id.
const caseLinks = (page: Page) => page.locator("a[data-case]");
const caseLink = (page: Page, item: SeededCase) => page.locator(`a[data-case="${item.id}"]`);
const current = (page: Page) => page.getByRole("list", { name: "Case progress" }).locator('[aria-current="step"]');
const sheet = (page: Page, name: "menu" | "assign" | "consent") => page.locator(`[data-case-sheet="${name}"]`);
const menu = async (page: Page) => { await page.locator("[data-case-menu]:visible").click(); await expect(sheet(page, "menu")).toBeVisible(); };
const close = async (page: Page) => { await page.keyboard.press("Escape"); await expect(page.locator("[data-case-sheet]")).toHaveCount(0); };
const nav = (page: Page) => page.getByRole("navigation", { name: "Ministry navigation" });

test("follow-up queue and case: owner, assigned member, other member and viewer each see what the server allows", async ({ page, browser }) => {
  test.setTimeout(1_200_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { tenantId, root, apiRoot, cases } = await seedFollowUp(page, browser, ["Maria Ochoa", "Daniel Price", "Esther Nkem", "Paul Stone", "Lena Koch"]);
  const [c0, c1, c2, c3, c4] = cases as [SeededCase, SeededCase, SeededCase, SeededCase, SeededCase];
  for (const item of cases) expect(item.id, item.person).toMatch(/^[0-9a-f-]{36}$/);
  const queue = `${root}/connect/follow-up`, caseApi = (item: SeededCase) => `${apiRoot}/followup-cases/${item.id}`;

  const member1 = await addMember(page, browser, "member", apiRoot, { width: 390, height: 900 });
  const member2 = await addMember(page, browser, "member", apiRoot);
  const viewer = await addMember(page, browser, "viewer", apiRoot);
  const admin = await addMember(page, browser, "admin", apiRoot);
  try {
    // Names as people would have them, so the pictures can be judged.
    for (const [who, name] of [[member1, "Ruth Cole"], [member2, "James Turner"], [admin, "Ana Mendes"]] as const)
      expect((await who.page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
    const [m1, m2] = [await userId(member1.page), await userId(member2.page)];
    // c0 -> assigned to member 1, c1 -> assigned to member 2, c2 -> waiting for assignment, c3 stays requested, c4 withdrawn.
    for (const item of [c0, c1, c2]) expect((await api(page, "patch", caseApi(item), { to: "awaiting_assignment", version: 1 })).status).toBe(200);
    expect((await api(page, "patch", caseApi(c0), { assigneeId: m1, version: 2 })).status).toBe(200);
    expect((await api(page, "patch", caseApi(c1), { assigneeId: m2, version: 2 })).status).toBe(200);
    expect((await api(page, "patch", caseApi(c4), { to: "withdrawn", version: 1 })).status).toBe(200);

    await test.step("owner sees every case, every tab and the open button", async () => {
      await page.goto(queue);
      await expect(await pageLink(page, "Follow-up", { section: "Connections", tab: "Follow-up" })).toBeVisible();
      await page.keyboard.press("Escape"); // the section menu pageLink opened lies over the chips
      await expect(page.getByRole("heading", { level: 1, name: "Follow-up" })).toBeVisible();
      await expect(caseLinks(page)).toHaveCount(5);
      await expect(page.getByRole("navigation", { name: "Filter by state" }).getByRole("link")).toHaveText(["All", "New", "Mine", "Done"]);
      await page.getByRole("navigation", { name: "Filter by state" }).getByRole("link", { name: "New", exact: true }).click();
      await expect(page).toHaveURL(/view=new/);
      await expect(caseLinks(page)).toHaveCount(2); // c2 waiting and c3 requested
      // Every state stays reachable from the menu.
      const states = page.getByRole("navigation", { name: "All states" }), openStates = async () => { await page.locator("[data-follow-up-menu]:visible").click(); await expect(states).toBeVisible(); };
      await openStates();
      await expect(page.getByRole("button", { name: "Open cases", exact: true })).toBeVisible();
      await expect(states.getByRole("link")).toHaveText(["All", "Requested", "Needs assignment", "Assigned", "Attempted", "No response", "Connected", "Closed", "Withdrawn"]);
      await states.getByRole("link", { name: "Needs assignment" }).click();
      await expect(page).toHaveURL(/state=awaiting_assignment/);
      await expect(caseLinks(page)).toHaveCount(1);
      await expect(caseLink(page, c2)).toContainText(c2.person);
      await openStates();
      await states.getByRole("link", { name: "No response" }).click();
      await expect(page.getByText("No cases in this state").filter({ visible: true })).toBeVisible();
      await page.getByRole("link", { name: "Show all cases" }).click();
      await expect(caseLinks(page)).toHaveCount(5);
      // The search asks the server, so it finds a person wherever they are in the list.
      await page.getByRole("textbox", { name: "Search people" }).fill("esther");
      await expect(page).toHaveURL(/q=esther/);
      await expect(caseLinks(page)).toHaveCount(1);
      // A text longer than the page keeps (151 characters, past the field's own limit, a space at the hundredth) searches once and settles.
    let reads = 0;
    const count = (request: { url(): string; headers(): Record<string, string> }) => { if (request.headers()["rsc"] && request.url().includes("q=aaaa")) reads += 1; };
    page.on("request", count);
    await page.getByRole("textbox", { name: "Search people" }).evaluate((input: HTMLInputElement) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, `${"a".repeat(99)} ${"b".repeat(51)}`);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(page).toHaveURL(new RegExp("q=a{99}(&|$)"), { timeout: 30_000 });
    await page.waitForTimeout(3_000);
    expect(reads).toBeLessThanOrEqual(2);
    page.off("request", count);
      await page.getByRole("textbox", { name: "Search people" }).fill("");
      await expect(caseLinks(page)).toHaveCount(5);
      // Opening cases is idempotent: nothing new to open, nothing sent.
      await openStates();
      await page.getByRole("button", { name: "Open cases", exact: true }).click();
      await expect(page.getByText("No new requests").first()).toBeVisible();
    });

    await test.step("owner assigns a waiting case from the detail page", async () => {
      await page.goto(`${queue}/${c2.id}`);
      await expect(page.getByRole("heading", { level: 1, name: c2.person })).toBeVisible();
      await expect(current(page)).toContainText("Asked");
      await expect(page.locator("a[data-case-person]:visible")).toHaveAttribute("href", `${root}/crm/people/${c2.contactId}`);
      await expect(page.getByRole("list", { name: "Case events" }).getByRole("listitem")).toHaveCount(2);
      await page.locator("[data-follow-up-case]").getByRole("button", { name: "Assign", exact: true }).filter({ visible: true }).click();
      const assigning = sheet(page, "assign");
      await assigning.getByLabel("Assign to", { exact: true }).selectOption({ value: await userId(member1.page) });
      await assigning.getByRole("button", { name: "Assign", exact: true }).click();
      await expect(page.getByText("Case assigned").first()).toBeVisible();
      await expect(assigning.getByLabel("Reassign to", { exact: true })).toBeVisible();
      await expect(assigning.getByRole("button", { name: "Unassign", exact: true })).toBeVisible();
      await close(page);
      await expect(current(page)).toContainText("Assigned");
    });

    await test.step("assigned member sees only their own cases and progress actions", async () => {
      const m = member1.page;
      await m.goto(queue);
      await expect(m.getByRole("heading", { level: 1, name: "Follow-up" })).toBeVisible();
      await expect(caseLinks(m)).toHaveCount(2); // c0 and the case the owner just assigned (c2)
      await expect(caseLink(m, c1)).toHaveCount(0);
      await expect(m.getByRole("button", { name: "Open cases" })).toHaveCount(0);
      await expect(m.getByRole("navigation", { name: "Filter by state" }).getByRole("link")).toHaveText(["All", "Done"]);
      await m.goto(`${queue}/${c0.id}`);
      await expect(m.getByRole("heading", { level: 1, name: c0.person })).toBeVisible();
      await expect(m.getByRole("button", { name: "Not reached" })).toBeVisible();
      await menu(m);
      await expect(sheet(m, "menu").getByRole("button", { name: "Mark attempted" })).toBeVisible();
      for (const name of ["Withdraw", "Unassign", "Close case", "Ready for assignment", "Assign", "Reassign"]) await expect(sheet(m, "menu").getByRole("button", { name, exact: true })).toHaveCount(0);
      await close(m);
      // Consent: a member may record a withdrawal, never an opt-in; follow-up consent is shown as text.
      await m.locator('[data-case-row="consent"]:visible').first().click();
      await expect(m.getByRole("list", { name: "Follow-up consent" }).getByText("Opted in", { exact: true })).toBeVisible();
      await expect(m.getByRole("button", { name: /^Record withdrawal for/ })).toHaveCount(1);
      await expect(m.getByRole("button", { name: /^Record opt-in for/ })).toHaveCount(0);
      await close(m);
      await menu(m);
      await sheet(m, "menu").getByRole("button", { name: "Mark attempted" }).click();
      await expect(m.getByText("Case updated").first()).toBeVisible();
      await expect(current(m)).toContainText("Called");
      await expect(m.getByRole("button", { name: "Connected", exact: true })).toBeVisible();
      await expect(m.getByRole("button", { name: "Not reached" })).toBeVisible();
      await menu(m);
      await expect(sheet(m, "menu").getByRole("button", { name: "Mark connected" })).toBeVisible();
      await expect(sheet(m, "menu").getByRole("button", { name: "Mark attempted" })).toHaveCount(0);
      await close(m);
    });

    await test.step("another member gets the same refusal for a case that is not theirs, and for an unknown id", async () => {
      const m = member2.page;
      await m.goto(queue);
      await expect(caseLinks(m)).toHaveCount(1);
      await expect(caseLink(m, c1)).toBeVisible();
      await m.goto(`${queue}/${c0.id}`);
      await expect(m.getByRole("heading", { name: "You don't have access to this case" })).toBeVisible();
      await expect(m.locator("[data-case-menu]")).toHaveCount(0);
      const other = await api(m, "get", caseApi(c0)), unknown = await api(m, "get", `${apiRoot}/followup-cases/00000000-0000-4000-8000-000000000000`);
      expect(other.status).toBe(403); expect(unknown.status).toBe(403); expect(other.body).toEqual(unknown.body);
      expect((await api(m, "patch", caseApi(c0), { to: "attempted", version: 99 })).status).toBe(403);
      expect((await api(m, "post", `${apiRoot}/followup-cases`, {})).status).toBe(403);
    });

    await test.step("a viewer has no nav item, no queue and no case", async () => {
      const v = viewer.page;
      await v.goto(`${root}/crm/companies`);
      // Plain viewers read no CRM people (#345), so People is not offered; Organizations shows the sidebar has loaded.
      await expect(await pageLink(v, "Organizations", { section: "People", tab: "Organizations" })).toBeVisible();
      // The People page itself (the tab with the earlier menus) is not offered; the section that holds Organizations is.
      await expect(unifiedNavOn ? await tabItem(v, "People") : nav(v).getByRole("link", { name: "People", exact: true })).toHaveCount(0);
      if (unifiedNavOn) {
        // Follow-up is a page of Connections. A viewer has one page there, so the title has no dropdown at all: the section is open and current, and nothing offers Follow-up.
        await v.goto(`${root}/connect/links`);
        await expect(nav(v).getByRole("link", { name: "Connections", exact: true })).toHaveAttribute("aria-current", "page");
        await expect(v.locator("[data-section-page-menu]:visible")).toHaveCount(0);
        await expect(v.getByRole("link", { name: "Follow-up", exact: true })).toHaveCount(0);
      } else await expect(await pageLink(v, "Follow-up", { section: "Connections", tab: "Follow-up" })).toHaveCount(0);
      await v.goto(queue);
      await expect(v.getByRole("heading", { level: 1, name: "Ministry access denied" })).toBeVisible();
      await expect(caseLinks(v)).toHaveCount(0);
      await v.goto(`${queue}/${c0.id}`);
      await expect(v.getByRole("heading", { level: 1, name: "Ministry access denied" })).toBeVisible();
      expect((await api(v, "get", `${apiRoot}/followup-cases`)).status).toBe(403);
      expect((await api(v, "get", caseApi(c0))).status).toBe(403);
    });

    await test.step("an admin works like the owner: every case, assignment and the same controls", async () => {
      const a = admin.page;
      await a.goto(queue);
      await expect(caseLinks(a)).toHaveCount(5);
      await a.locator("[data-follow-up-menu]:visible").click();
      await expect(a.getByRole("button", { name: "Open cases", exact: true })).toBeVisible();
      await a.keyboard.press("Escape");
      await a.goto(`${queue}/${c3.id}`);
      await menu(a);
      await expect(sheet(a, "menu").getByRole("button", { name: "Ready for assignment" })).toBeVisible();
      await expect(sheet(a, "menu").getByRole("button", { name: "Withdraw", exact: true })).toBeVisible();
      await close(a);
      await a.locator("[data-case-channel]:visible").first().click();
      await expect(a.getByRole("button", { name: /^Record opt-in for/ }).or(a.getByRole("button", { name: /^Record withdrawal for/ }))).toHaveCount(1);
    });

    await test.step("owner withdraws a case after a confirmation; a withdrawn case has no controls", async () => {
      await page.goto(`${queue}/${c3.id}`);
      const withdraw = async () => { await menu(page); await sheet(page, "menu").getByRole("button", { name: "Withdraw", exact: true }).click(); };
      await withdraw();
      const dialog = page.getByRole("alertdialog", { name: "Withdraw this case?" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await close(page);
      await expect(current(page)).toContainText("Asked");
      await withdraw();
      await page.getByRole("alertdialog", { name: "Withdraw this case?" }).getByRole("button", { name: "Withdraw", exact: true }).click();
      await expect(page.locator("[data-case-ended]")).toHaveText("Withdrawn");
      await page.goto(`${queue}/${c4.id}`);
      await menu(page);
      await expect(sheet(page, "menu").getByRole("button", { name: /Withdraw|Mark|Assign|Close case/ })).toHaveCount(0);
      await close(page);
    });

    // Responsive and theme sweep: owner queue and case, the assigned member's case on the narrowest phones.
    for (const width of widths) for (const mode of ["light", "dark"] as const) {
      const label = `${width}-${mode}`, shot = async (p: Page, name: string) => { if (width === 360 || width === 1280) await p.screenshot({ path: `${evidence}/${name}-${label}.png` }); };
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(queue); await setMode(page, mode);
      await expect(caseLinks(page)).toHaveCount(5);
      await expect(page.getByRole("list", { name: "Follow-up cases" })).toBeVisible();
      if (width < 1024) { await tall(caseLinks(page)); await tall(page.locator("[data-follow-up-menu]:visible")); await tappable(page.getByRole("navigation", { name: "Filter by state" }).getByRole("link")); }
      await audit(page, `queue ${label}`); await shot(page, "queue");
      await page.goto(`${queue}/${c2.id}`);
      await expect(page.getByRole("heading", { level: 1, name: c2.person })).toBeVisible();
      if (width < 1024) await tall(page.locator("[data-follow-up-case]").getByRole("button"));
      await audit(page, `case ${label}`); await shot(page, "case");
    }
    await member1.page.setViewportSize({ width: 360, height: 900 });
    for (const mode of ["light", "dark"] as const) {
      await member1.page.goto(`${queue}/${c0.id}`); await setMode(member1.page, mode);
      await expect(member1.page.getByRole("heading", { level: 1, name: c0.person })).toBeVisible();
      await tall(member1.page.locator("[data-follow-up-case]").getByRole("button"));
      await audit(member1.page, `member case ${mode}`);
      await member1.page.goto(queue); await expect(caseLinks(member1.page)).toHaveCount(2); await audit(member1.page, `member queue ${mode}`);
      if (mode === "light") await member1.page.screenshot({ path: `${evidence}/member-queue-360-${mode}.png` });
    }
    // The tenant stays the one the cases were made in.
    expect(tenantId).toMatch(/^[0-9a-f-]{36}$/);
  } finally { await Promise.all([member1, member2, viewer, admin].map((entry) => entry.context.close())); }
});
