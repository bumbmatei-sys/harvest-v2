import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { expectBackLinkAligned, expectFullWidthShell } from "./helpers/layout";
import { openPage, pageLink } from "./helpers/unified-nav";
import { settleForAxe } from "./helpers/settle";

// CRM-01/02 browser proof: real database, real routes, mocked email only.
const expect = baseExpect.configure({ timeout: 20_000 });
const evidence = "docs/screenshots/crm";
const desktop = { width: 1440, height: 1000 }, wide = { width: 1920, height: 1080 }, mobile = { width: 390, height: 844 };
test.use({ reducedMotion: "reduce", viewport: desktop, timezoneId: "Europe/Berlin" });

type Report = { screen: string; violations: number };
const report: Report[] = [];

/**
 * After a full document load (goto, reload, or a plain <a> such as the list's page links) the server HTML is
 * visible before React hydrates. A click on a Radix trigger in that window is lost and nothing retries it,
 * so wait for the shell to report hydration before using client-only controls.
 */
async function hydrated(page: Page) {
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
}
async function setMode(page: Page, mode: "light" | "dark") {
  await hydrated(page);
  if (await page.locator("html").getAttribute("data-theme") === mode) return;
  const toggle = page.getByRole("button", { name: new RegExp(`^Switch to ${mode}`) }).first();
  // Below 1024px the toggle lives in the closed sidebar sheet; use the stored preference it writes.
  if (await toggle.isVisible()) await toggle.click();
  else { await page.evaluate((value) => localStorage.setItem("harvest-color-mode", value), mode); await page.reload(); }
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
}
async function capture(page: Page, name: string, { axe = true } = {}) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveTitle(/Harvest/);
  expect(await page.locator("body").innerText()).not.toContain("MISSING_MESSAGE");
  // The shell scrolls inside <main>; grow the viewport so the capture holds the whole screen.
  const size = page.viewportSize()!;
  const overflow = await page.evaluate(() => { const main = document.querySelector("main"); return main ? main.scrollHeight - main.clientHeight : 0; });
  if (overflow > 0) await page.setViewportSize({ width: size.width, height: size.height + overflow });
  await page.screenshot({ path: `${evidence}/${name}.png`, fullPage: true, animations: "disabled" });
  if (overflow > 0) await page.setViewportSize(size);
  if (axe) {
    // The page heading renders after the shell; scanning before it flakes page-has-heading-one. A CSS locator, because an open dialog hides the page behind it from the accessibility tree.
    await expect(page.locator("h1").first()).toBeVisible();
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).analyze();
    report.push({ screen: name, violations: result.violations.length });
    expect(result.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`), name).toEqual([]);
  }
}
async function both(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) { await setMode(page, mode); await capture(page, `${name}-${mode}`); }
  await setMode(page, "light");
}
async function api(page: Page, method: "get" | "post" | "put" | "patch" | "delete", path: string, data?: unknown) {
  const response = await page.request[method](path, { headers: { origin }, data });
  return { status: response.status(), body: await response.json().catch(() => ({})) };
}

test("CRM: company People tab truncates long names, roles and emails without sideways scrolling", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const workspace = await api(page, "post", "/api/workspaces", { audience: "church", name: "Company People layout regression" });
  expect(workspace.status).toBe(201);
  const root = `/workspaces/${workspace.body.tenantId}`, apiRoot = `/api${root}`;
  const company = await api(page, "post", `${apiRoot}/companies`, { name: "Riverside Community Trust" });
  expect(company.status).toBe(201);
  const name = "Dr. Oluwaseun Adebayo-Whitfield Castellanos-Rodríguez";
  const title = "Director of Community Partnerships, International Development and Volunteer Outreach";
  const email = "oluwaseun.adebayo-whitfield@stbartholomewscommunitydevelopmenttrust.org.uk";
  const person = await api(page, "post", `${apiRoot}/contacts`, { name, title, email, companyId: company.body.id });
  expect(person.status).toBe(201);

  // The sidebar leaves ~688px of shell content at 1024px; the detail grid and
  // card padding constrain this table further. Wider cases exercise Role/Email.
  for (const width of [320, 390, 768, 1024, 2560]) await test.step(`${width}px, sidebar expanded`, async () => {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "sidebar_state", value: "true", url: origin }]);
    await page.goto(`${root}/crm/companies/${company.body.id}`);
    await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
    if (width >= 1024) await expect(page.locator('[data-slot="sidebar"][data-state]')).toHaveAttribute("data-state", "expanded");
    // Below 768px each person is a People-style row (avatar, name, role and email on one truncated line); wider screens keep the table.
    const cards = width < 768;
    const table = cards ? page.locator("main [data-phone-rows]") : page.getByRole("table");
    const link = table.getByRole("link", { name: new RegExp(name) });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", `${root}/crm/people/${person.body.id}`);
    await page.evaluate(() => document.fonts.ready);
    await expectFullWidthShell(page);
    const fit = await link.evaluate((element, fullName) => {
      const cell = element.closest("td, li")!, text = [...element.querySelectorAll("span")].find((span) => span.textContent === fullName)!;
      const box = element.getBoundingClientRect(), bounds = cell.getBoundingClientRect();
      return { inCell: box.left >= bounds.left && box.right <= bounds.right + 1, truncated: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow };
    }, name);
    expect(fit.inCell).toBe(true);
    // At 768px the phone record page (phone menu) draws the cards as plain sections, so the table is wider and the long name may fit; it must still
    // never overflow its cell and keeps the ellipsis style.
    const roomy = width === 768;
    if (!roomy) expect(fit.truncated).toBe(true);
    expect(fit.ellipsis).toBe("ellipsis");
    // Check whichever role representation the container exposes, including the
    // mobile subtitle; clipping the whole card must not hide overflowing text.
    const roles = table.getByText(cards ? `${title} · ${email}` : title, { exact: true });
    let visibleRoles = 0;
    for (const role of await roles.all()) if (await role.isVisible()) {
      visibleRoles += 1;
      // A phone row keeps one line and ends it with an ellipsis, so rows never grow into each other.
      const fitRole = await role.evaluate((element) => ({ truncated: element.scrollWidth > element.clientWidth, ellipsis: getComputedStyle(element).textOverflow }));
      if (roomy) expect(fitRole.ellipsis).toBe("ellipsis");
      else expect(fitRole).toEqual({ truncated: true, ellipsis: "ellipsis" });
    }
    expect(visibleRoles).toBe(1);
    if (cards) expect((await table.locator("li").first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    if (width === 768 || width === 2560) await expect(table.getByRole("columnheader", { name: "Role", exact: true })).toBeVisible();
    if (width === 2560) {
      const emailCell = table.getByRole("cell", { name: email, exact: true });
      await expect(emailCell).toBeVisible();
      expect(await emailCell.evaluate((element) => ({ truncated: element.scrollWidth > element.clientWidth, ellipsis: getComputedStyle(element).textOverflow }))).toEqual({ truncated: true, ellipsis: "ellipsis" });
      await expect(link.getByText("Primary", { exact: true })).toBeVisible();
    }
    const actions = table.getByRole("button", { name: `Actions for ${name}`, exact: true });
    if (cards) await actions.scrollIntoViewIfNeeded();
    await expect(actions).toBeInViewport();
    if (cards) { const box = await actions.boundingBox(); expect(box!.height).toBeGreaterThanOrEqual(44); expect(box!.width).toBeGreaterThanOrEqual(44); }
    await actions.click();
    await expect(page.getByRole("menuitem", { name: "Open person" })).toHaveAttribute("href", `${root}/crm/people/${person.body.id}`);
    await expect(page.getByRole("menuitem", { name: "Remove from organization" })).toBeVisible();
    await page.keyboard.press("Escape");
  });
});

test("CRM: people and companies create, edit, link, filter, isolate and render in every state", async ({ page, browser }) => {
  test.setTimeout(420_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const workspace = await api(page, "post", "/api/workspaces", { audience: "church", name: "Harvest CRM browser workspace" });
  expect(workspace.status).toBe(201);
  const tenantId = workspace.body.tenantId as string, root = `/workspaces/${tenantId}`, apiRoot = `/api${root}`;

  // Empty states and navigation.
  await page.goto(`${root}/contacts`);
  await expect(page).toHaveURL(`${root}/crm/people`);
  await expect(page.getByRole("heading", { name: "Every connection starts somewhere" })).toBeVisible();
  await expect(await pageLink(page, "People", { section: "People" })).toHaveAttribute("aria-current", "page");
  await both(page, "people-empty");
  await openPage(page, "Organizations", { section: "People", tab: "Organizations" });
  await expect(page.getByRole("heading", { name: "No organizations yet" })).toBeVisible();
  await both(page, "companies-empty");

  // Create a company through the dialog; the pasted URL is reduced to a domain.
  await page.getByRole("button", { name: "Add organization" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Organization name").fill("Riverside Community Trust");
  await dialog.getByLabel("Domain").fill("https://www.Riverside-Trust.example/about");
  await capture(page, "company-create-dialog-light");
  await dialog.getByRole("button", { name: "Save organization" }).click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/companies/[0-9a-f-]{36}$`));
  const companyId = page.url().split("/").pop()!;
  await expect(page.getByRole("link", { name: "riverside-trust.example" })).toHaveAttribute("href", "https://riverside-trust.example");
  await expect(page.getByText("No people at this organization yet")).toBeVisible();

  // Inline edit: description saves on blur, Escape cancels.
  await page.getByRole("button", { name: /^Edit Description/ }).click();
  await page.getByRole("textbox", { name: "Description" }).fill("Synthetic partner organisation for the CRM browser test.");
  await page.getByRole("textbox", { name: "Description" }).press("Control+Enter");
  await expect(page.getByRole("button", { name: /^Edit Description: Synthetic partner/ })).toBeVisible();
  await page.getByRole("heading", { name: "Riverside Community Trust" }).getByRole("button").click();
  await page.getByRole("textbox", { name: "Name" }).fill("Discarded name");
  await page.getByRole("textbox", { name: "Name" }).press("Escape");
  await expect(page.getByRole("heading", { name: "Riverside Community Trust" })).toBeVisible();

  // Create a person directly at this company, with a role.
  await page.getByRole("button", { name: "New person" }).click();
  await page.getByRole("dialog").getByLabel("Full name").fill("Synthetic Grace Okafor");
  await page.getByRole("dialog").getByLabel("Email address").fill("Grace@Example.test");
  await page.getByRole("dialog").getByLabel("Role at Riverside Community Trust").fill("Volunteer coordinator");
  await page.getByRole("dialog").getByRole("button", { name: "Save person" }).click();
  await expect(page.getByRole("table").getByRole("link", { name: /Synthetic Grace Okafor/ })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Volunteer coordinator" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "linked Synthetic Grace Okafor" })).toBeVisible();
  await both(page, "company-detail");

  // Person record: inline identifier edits, company linking with inline create, primary switch.
  await page.getByRole("link", { name: /Synthetic Grace Okafor/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`${root}/crm/people/[0-9a-f-]{36}$`));
  const personId = page.url().split("/").pop()!;
  await expect(page.getByRole("link", { name: "grace@example.test" })).toHaveAttribute("href", "mailto:grace@example.test");
  await page.getByRole("button", { name: "Edit Phone: Add" }).click();
  await page.getByRole("textbox", { name: "Phone" }).fill("12345");
  await page.getByRole("textbox", { name: "Phone" }).press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "international phone number" })).toBeVisible();
  await page.getByRole("textbox", { name: "Phone" }).fill("+44 20 7946 0123");
  await page.getByRole("textbox", { name: "Phone" }).press("Enter");
  await expect(page.getByRole("link", { name: "+442079460123" })).toBeVisible();
  await page.getByRole("button", { name: "Link organization" }).click();
  await page.getByPlaceholder("Search organizations").fill("Northgate Fellowship");
  await page.getByRole("option", { name: "Create organization “Northgate Fellowship”" }).click();
  await expect(page.getByRole("link", { name: "Northgate Fellowship" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Actions for Northgate Fellowship" }).click();
  await page.getByRole("menuitem", { name: "Make primary" }).click();
  await expect(page.getByRole("link", { name: "Northgate Fellowship" }).first()).toBeVisible();
  await expect(page.locator("main").getByText("Primary", { exact: true })).toHaveCount(1);
  await page.getByRole("textbox", { name: "Role at Northgate Fellowship" }).fill("Elder");
  await page.getByRole("textbox", { name: "Role at Northgate Fellowship" }).press("Enter");
  await expect(page.getByRole("link", { name: "Elder at Northgate Fellowship" })).toBeVisible();
  await page.getByRole("button", { name: "Edit Notes: Add a note…" }).click();
  await page.getByRole("textbox", { name: "Notes" }).fill("Met at the synthetic community lunch.");
  await page.getByRole("textbox", { name: "Notes" }).press("Control+Enter");
  await expect(page.getByRole("button", { name: /^Edit Notes: Met at/ })).toBeVisible();
  await expect(page.getByText("updated Phone")).toBeVisible();
  await both(page, "person-detail");

  // A duplicate identifier is rejected inline and nothing is merged.
  const other = await api(page, "post", `${apiRoot}/contacts`, { name: "Synthetic Grace Okafor", email: "grace.other@example.test" });
  expect(other.status).toBe(201);
  await page.getByRole("button", { name: "Edit Email" }).click();
  await page.getByRole("textbox", { name: "Email" }).fill("GRACE.OTHER@example.test");
  await page.getByRole("textbox", { name: "Email" }).press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "already has this email or phone" })).toBeVisible();
  await capture(page, "person-inline-duplicate-error-light");
  await page.getByRole("textbox", { name: "Email" }).press("Escape");
  await page.reload();
  await expect(page.getByText("Another person has the same name")).toBeVisible();
  await hydrated(page);
  await capture(page, "person-possible-duplicate-light");

  // Stale writes: another tab changes the record first.
  const fresh = await api(page, "get", `${apiRoot}/contacts/${personId}`);
  expect((await api(page, "patch", `${apiRoot}/contacts/${personId}`, { social: "@grace", version: fresh.body.version })).status).toBe(200);
  expect((await api(page, "patch", `${apiRoot}/contacts/${personId}`, { social: "@stale", version: fresh.body.version })).status).toBe(409);
  await page.getByRole("button", { name: "Edit Social handle: Add" }).click();
  await page.getByRole("textbox", { name: "Social handle" }).fill("@older-tab");
  await page.getByRole("textbox", { name: "Social handle" }).press("Enter");
  await expect(page.getByText("Someone else changed this record")).toBeVisible();
  await capture(page, "person-stale-version-light");
  await page.getByRole("button", { name: "Reload" }).click();
  await page.goto(`${root}/crm/people/${personId}`);
  await expect(page.getByRole("button", { name: "Edit Social handle: @grace" })).toBeVisible();

  // Seed enough rows for pagination, then exercise search, filters, sort and empty results.
  for (let index = 0; index < 22; index += 1) {
    expect((await api(page, "post", `${apiRoot}/contacts`, { name: `Synthetic Member ${String(index).padStart(2, "0")}`, ...(index % 3 ? { email: `member${index}@example.test` } : {}), ...(index % 4 === 0 ? { companyId } : {}) })).status).toBe(201);
  }
  await page.goto(`${root}/crm/people`);
  await expect(page.getByRole("grid", { name: "People" })).toBeVisible();
  await expect(page.getByText("Showing 1–20 of 24")).toBeVisible();
  await both(page, "people-list");
  await page.getByRole("link", { name: "Page 2" }).click();
  await expect(page.getByText("Showing 21–24 of 24")).toBeVisible();
  // Page links are plain anchors: this was a full load, so the Sort menu needs hydration first.
  await hydrated(page);
  // Sort and Columns are in Filters on the computer (founder, point 56.2).
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: /^Sort/ }).click();
  await page.getByRole("menuitemradio", { name: "Added" }).click();
  await expect(page).toHaveURL(/sort=created/);
  if (!await page.getByRole("button", { name: /^Sort/ }).isVisible()) await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("button", { name: /^Sort/ }).click();
  await page.getByRole("menuitemradio", { name: "Descending" }).click();
  await expect(page).toHaveURL(/sort=-created/);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/page=2/);
  await page.getByRole("button", { name: /^Filter/ }).click();
  await page.getByRole("option", { name: /^Organization$/ }).click();
  await page.getByPlaceholder("Search records").fill("Riverside");
  await page.getByRole("option", { name: /Riverside Community Trust/ }).click();
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(page).toHaveURL(new RegExp(`f=company(~|%7E)is(~|%7E)${companyId}`));
  await expect(page.getByRole("listitem").filter({ hasText: "Organization is Riverside Community Trust" })).toBeVisible();
  await expect(page.getByRole("grid", { name: "People" }).getByRole("row")).toHaveCount(8);
  await page.getByRole("button", { name: /^Filter/ }).click();
  await page.getByRole("option", { name: /^Email$/ }).click();
  await page.getByLabel("Condition").selectOption("is_empty");
  await page.getByRole("button", { name: "Show results" }).click();
  await expect(page).toHaveURL(/f=email(~|%7E)is_empty(~|%7E)/);
  await capture(page, "people-filtered-light");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(`${root}/crm/people?sort=-created`);
  await page.getByRole("searchbox", { name: /^Search by name, email/ }).fill("northgate");
  await page.getByRole("searchbox", { name: /^Search by name, email/ }).press("Enter");
  await expect(page.getByRole("link", { name: /Synthetic Grace Okafor/ })).toHaveCount(1);
  await page.getByRole("searchbox", { name: /^Search by name, email/ }).fill("no-such-person");
  await page.getByRole("searchbox", { name: /^Search by name, email/ }).press("Enter");
  await expect(page.getByRole("heading", { name: "No matching people" })).toBeVisible();
  await both(page, "people-no-results");
  await page.goto(`${root}/crm/people?sort=sideways`);
  await expect(page.getByText("This list has settings that are no longer valid, so the default list is shown.")).toBeVisible();

  // Companies list, duplicate domain conflict and its recovery link.
  await page.goto(`${root}/crm/companies`);
  await expect(page.getByRole("grid", { name: "Organizations" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View 7 people at Riverside Community Trust" })).toBeVisible();
  await both(page, "companies-list");
  await page.getByRole("button", { name: "Add organization" }).click();
  await page.getByRole("dialog").getByLabel("Organization name").fill("Riverside duplicate");
  await page.getByRole("dialog").getByLabel("Domain").fill("RIVERSIDE-TRUST.example");
  await page.getByRole("dialog").getByRole("button", { name: "Save organization" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Open the existing organization" })).toHaveAttribute("href", `${root}/crm/companies/${companyId}`);
  await capture(page, "company-duplicate-domain-light");
  await page.keyboard.press("Escape");

  // Loading state: a real slow query. Hold a lock on the disposable test database
  // while the page streams; the shell and its loading boundary render first.
  const lock = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.database`, "utf8") });
  await lock.connect();
  await lock.query("begin");
  await lock.query("lock table contacts in access exclusive mode");
  const navigation = page.goto(`${root}/crm/people?company=${companyId}`);
  await expect(page.getByRole("status", { name: "Loading people" })).toBeVisible();
  await capture(page, "people-loading-light", { axe: false });
  await lock.query("rollback"); await lock.end();
  await navigation;
  await expect(page.getByRole("grid", { name: "People" })).toBeVisible();

  // A second account: viewer access, then two-way tenant isolation through the HTTP API.
  const viewerContext = await browser.newContext({ viewport: desktop, reducedMotion: "reduce" });
  const viewer = await viewerContext.newPage();
  const viewerEmail = await signIn(viewer);
  expect((await api(page, "put", `${apiRoot}/members`, { email: viewerEmail, role: "viewer" })).status).toBe(200);
  expect((await api(viewer, "get", `${apiRoot}/contacts`)).status).toBe(403);
  expect((await api(viewer, "get", `${apiRoot}/contacts/${personId}`)).status).toBe(403);
  expect((await api(viewer, "patch", `${apiRoot}/contacts/${personId}`, { name: "Denied", version: 1 })).status).toBe(403);
  expect((await api(viewer, "post", `${apiRoot}/companies`, { name: "Denied" })).status).toBe(403);
  expect((await api(viewer, "post", `${apiRoot}/contacts/${personId}/companies`, { companyId })).status).toBe(403);
  const own = await api(viewer, "post", "/api/workspaces", { audience: "church", name: `Second CRM tenant ${randomUUID().slice(0, 8)}` });
  const tenantB = own.body.tenantId as string, apiB = `/api/workspaces/${tenantB}`;
  const companyB = (await api(viewer, "post", `${apiB}/companies`, { name: "Riverside Community Trust", domain: "riverside-trust.example" })).body.id as string;
  const personB = (await api(viewer, "post", `${apiB}/contacts`, { name: "Synthetic Grace Okafor", email: "grace@example.test" })).body.id as string;
  expect(companyB).toMatch(/^[0-9a-f-]{36}$/); expect(personB).toMatch(/^[0-9a-f-]{36}$/);
  // A -> B: workspace A's owner cannot read, list, link or patch B's records, by URL or by ID.
  expect((await api(page, "get", `${apiB}/companies`)).status).toBe(403);
  expect((await api(page, "get", `${apiRoot}/companies/${companyB}`)).status).toBe(404);
  expect((await api(page, "get", `${apiRoot}/contacts/${personB}`)).status).toBe(404);
  expect((await api(page, "post", `${apiRoot}/contacts/${personId}/companies`, { companyId: companyB })).status).toBe(404);
  expect((await api(page, "patch", `${apiRoot}/companies/${companyB}`, { name: "Hijack", version: 1 })).status).toBe(404);
  expect((await api(page, "get", `${apiRoot}/companies/${companyB}/activity`)).body).toEqual([]);
  expect((await api(page, "get", `${apiRoot}/contacts?company=${companyB}`)).body.total).toBe(0);
  // B -> A: the second account (a viewer in A) still cannot pull A's records into B.
  expect((await api(viewer, "post", `${apiB}/contacts/${personB}/companies`, { companyId })).status).toBe(404);
  expect((await api(viewer, "post", `${apiB}/contacts`, { name: "Cross link", companyId })).status).toBe(404);
  expect((await api(viewer, "get", `${apiB}/contacts/${personId}`)).status).toBe(404);
  expect((await api(viewer, "get", `${apiB}/contacts?q=okafor`)).body.total).toBe(1);
  expect((await api(viewer, "get", `${apiB}/companies/${companyB}`)).body.people).toEqual([]);
    expect((await page.request.post(`${apiRoot}/companies`, { headers: { origin: "https://untrusted.example.test" }, data: { name: "Bad origin" } })).status()).toBe(403);
  await page.goto(`/workspaces/${tenantB}/crm/companies`);
  await expect(page.getByRole("heading", { name: "Ministry access denied" })).toBeVisible();
  await page.goto(`${root}/crm/companies/${companyB}`);
  await expect(page.getByRole("heading", { name: "Organization not found" })).toBeVisible();
  await capture(page, "company-not-found-light");
  await viewerContext.close();

  // Tablet regression (review blocker): at 1024px with the sidebar EXPANDED the list
  // card is only ~688px wide. With realistic long names, emails and domains no table
  // may scroll or clip; columns follow the card width, not the viewport.
  const longCompany = (await api(page, "post", `${apiRoot}/companies`, { name: "St. Bartholomew's Community Development Trust and Mission Centre", domain: "https://www.stbartholomewscommunitydevelopmenttrust.org.uk/about" })).body.id as string;
  expect((await api(page, "post", `${apiRoot}/contacts`, { name: "Dr. Oluwaseun Adebayo-Whitfield Castellanos-Rodríguez", email: "oluwaseun.adebayo-whitfield@stbartholomewscommunitydevelopmenttrust.org.uk", phone: "+44 20 7946 0999", companyId: longCompany, title: "Director of Community Partnerships and Outreach" })).status).toBe(201);
  const sidebar = page.locator('[data-slot="sidebar"][data-state]');
  for (const [label, size, expanded] of [["tablet", { width: 1024, height: 900 }, true], ["tablet-collapsed", { width: 1024, height: 900 }, false], ["laptop", { width: 1280, height: 900 }, true], ["laptop-wide", { width: 1366, height: 900 }, true], ["small-tablet", { width: 768, height: 900 }, true]] as const) {
    await page.setViewportSize(size);
    await page.context().addCookies([{ name: "sidebar_state", value: String(expanded), url: origin }]);
    for (const [path, name, longName] of [[`${root}/crm/people`, "people-list", "Dr. Oluwaseun Adebayo-Whitfield Castellanos-Rodríguez"], [`${root}/crm/companies`, "companies-list", "St. Bartholomew's Community Development Trust and Mission Centre"]] as const) {
      await page.goto(path);
      if (size.width < 1024) {
        // Below 1024px the phone menu's list rows replace the grid (Harvest Mobile, founder default 4 Dec 2026): the long name stays inside its row (truncating when it does not fit).
        const row = page.getByRole("list", { name: name === "people-list" ? "People" : "Organizations" }).getByRole("link").filter({ hasText: longName }).first();
        await expect(row).toBeVisible();
        await expectFullWidthShell(page);
        const fit = await row.evaluate((link, full) => {
          const text = [...link.querySelectorAll("span")].find((span) => span.textContent === full)!;
          return { inRow: text.getBoundingClientRect().right <= link.getBoundingClientRect().right + 1, ellipsis: getComputedStyle(text).textOverflow };
        }, longName);
        expect(fit, `${label} ${name}`).toEqual({ inRow: true, ellipsis: "ellipsis" });
        continue;
      }
      await expect(page.getByRole("grid")).toBeVisible();
      if (size.width >= 1024) await expect(sidebar).toHaveAttribute("data-state", expanded ? "expanded" : "collapsed");
      await expectFullWidthShell(page);
      // The long name is truncated inside its cell instead of widening the table.
      const nameLink = page.getByRole("grid").getByRole("link").filter({ hasText: longName }).first();
      await expect(nameLink).toBeVisible();
      const fit = await nameLink.evaluate((link, full) => {
        const cell = link.closest("td")!, text = [...link.querySelectorAll("span")].find((span) => span.textContent === full)!;
        return { inCell: link.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 1, truncated: text.scrollWidth > text.clientWidth };
      }, longName);
      expect(fit.inCell, `${label} ${name}`).toBe(true);
      if (label === "tablet") expect(fit.truncated, `${label} ${name} truncates`).toBe(true);
      if (label === "tablet") await both(page, `${name}-tablet`);
    }
    if (label === "tablet") {
      // At ~688px People keeps Name, Email and Phone (the tags and later columns wait for room; People list, 17 Dec 2026).
      await page.goto(`${root}/crm/people`);
      await expect(page.getByRole("columnheader", { name: "Email", exact: true })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Phone", exact: true })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Tags", exact: true })).toBeHidden();
      await expectFullWidthShell(page);
    }
  }
  await page.context().addCookies([{ name: "sidebar_state", value: "true", url: origin }]);

  // Keyboard-focus regression (review B1-r3, CRM-03 grid): keyboard focus lands on the
  // grid cell itself (roving tabindex) with an inset ring, so it can never be clipped;
  // the long domain inside truncates and keeps its full text in the cell title.
  // (Below 1024px the phone menu's list rows replace the grid; the row check follows this loop.)
  for (const [label, size] of [["tablet expanded", { width: 1024, height: 900 }]] as const) {
    await page.setViewportSize(size);
    await page.context().addCookies([{ name: "sidebar_state", value: "true", url: origin }]);
    await page.goto(`${root}/crm/companies`);
    const domainLink = page.getByRole("grid").getByRole("link", { name: "stbartholomewscommunitydevelopmenttrust.org.uk" });
    await expect(domainLink).toBeVisible();
    await page.locator("main").getByRole("searchbox", { name: "Search by name or domain" }).focus();
    let inGrid = false;
    for (let step = 0; step < 40 && !inGrid; step += 1) {
      await page.keyboard.press("Tab");
      inGrid = await page.evaluate(() => document.activeElement?.getAttribute("role") === "gridcell");
    }
    expect(inGrid, `${label}: Tab reaches the grid`).toBe(true);
    const domainCell = page.getByRole("grid").locator(`td[role="gridcell"][title="stbartholomewscommunitydevelopmenttrust.org.uk"]`);
    for (let step = 0; step < 10 && !(await domainCell.evaluate((cell) => cell.parentElement === document.activeElement?.parentElement)); step += 1) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await expect(domainCell).toBeFocused();
    const focus = await domainCell.evaluate((cell) => {
      const style = getComputedStyle(cell), link = cell.querySelector("a")!;
      return { ring: style.boxShadow !== "none", inset: style.boxShadow.includes("inset"), truncated: link.scrollWidth > link.clientWidth, title: cell.getAttribute("title"), inside: link.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 1 };
    });
    expect(focus.ring, `${label}: a visible focus indicator`).toBe(true);
    expect(focus.inset, `${label}: ring is inset`).toBe(true);
    expect(focus.inside, `${label}: the link stays inside the cell`).toBe(true);
    expect(focus.truncated, `${label}: the anchor text truncates`).toBe(true);
    expect(focus.title).toBe("stbartholomewscommunitydevelopmenttrust.org.uk");
    await expectFullWidthShell(page);
    await capture(page, `companies-domain-focus-${size.width}-light`);
  }
  // Small tablet (768px), phone menu: Tab reaches the organization's row, which shows a focus ring and keeps the long domain inside the row.
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto(`${root}/crm/companies`);
  const domainRow = page.getByRole("list", { name: "Organizations" }).getByRole("link").filter({ hasText: "stbartholomewscommunitydevelopmenttrust.org.uk" });
  await expect(domainRow).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  let onRow = false;
  for (let step = 0; step < 80 && !onRow; step += 1) {
    await page.keyboard.press("Tab");
    onRow = await domainRow.evaluate((link) => link === document.activeElement);
  }
  expect(onRow, "small tablet: Tab reaches the row").toBe(true);
  const rowFocus = await domainRow.evaluate((link) => {
    const caption = [...link.querySelectorAll("span")].find((span) => span.textContent?.startsWith("stbartholomews"))!;
    return { ring: getComputedStyle(link).boxShadow !== "none", ellipsis: getComputedStyle(caption).textOverflow, inside: caption.getBoundingClientRect().right <= link.getBoundingClientRect().right + 1 };
  });
  expect(rowFocus).toEqual({ ring: true, ellipsis: "ellipsis", inside: true });
  await expectFullWidthShell(page);
  await capture(page, "companies-domain-focus-768-light");
  await page.context().addCookies([{ name: "sidebar_state", value: "true", url: origin }]);

  // Full-width layout: wide desktop and phone, both colour modes, with geometry checks.
  const screens = [[`${root}/crm/people`, "people-list", null], [`${root}/crm/people/${personId}`, "person-detail", "All people"], [`${root}/crm/companies`, "companies-list", null], [`${root}/crm/companies/${companyId}`, "company-detail", "All organizations"]] as const;
  await page.setViewportSize(wide);
  for (const [path, name, back] of screens) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    await expectFullWidthShell(page);
    if (back) await expectBackLinkAligned(page, back);
    await both(page, `${name}-wide`);
  }
  // From 2xl (the 1920px capture) the record regions form three columns side by side.
  await page.goto(`${root}/crm/people/${personId}`);
  const regions = await page.locator("[data-record-region]").evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)));
  expect(new Set(regions).size).toBe(1);
  // Between lg and 2xl, profile and context share a row and history spans the next.
  await page.setViewportSize(desktop);
  await expectFullWidthShell(page);
  // Poll: after a resize the grid can report the previous layout for a frame on slower runners.
  await expect.poll(async () => {
    const tops = await page.locator("[data-record-region]").evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)));
    return tops[0] === tops[1] && tops[2] > tops[0];
  }).toBe(true);
  await page.setViewportSize(mobile);
  for (const [path, name] of [[`${root}/crm/people`, "people-list-mobile"], [`${root}/crm/people/${personId}`, "person-detail-mobile"], [`${root}/crm/companies`, "companies-list-mobile"], [`${root}/crm/companies/${companyId}`, "company-detail-mobile"]] as const) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expectFullWidthShell(page);
    await both(page, name);
  }
  await page.goto(`${root}/crm/people/${personId}`);
  await hydrated(page);
  await page.getByRole("button", { name: "Edit Social handle: @grace" }).click();
  await page.getByRole("textbox", { name: "Social handle" }).fill("@grace.mobile");
  await page.getByRole("textbox", { name: "Social handle" }).press("Enter");
  await expect(page.getByRole("button", { name: "Edit Social handle: @grace.mobile" })).toBeVisible();

  expect(pageErrors).toEqual([]);
  await writeFile(`${evidence}/accessibility.json`, `${JSON.stringify(report, null, 2)}\n`);
});
