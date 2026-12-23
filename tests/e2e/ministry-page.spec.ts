import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { expectFullWidthShell } from "./helpers/layout";
import { smallTouchTargets } from "./helpers/touch-targets";
import { tabItem, unifiedNavOn } from "./helpers/unified-nav";

// Ministry > Ministry page (ministry administration screens, 5 Dec 2026): the profile and its locations on one page at 1280 and 390, light and
// dark, with axe, sideways-scroll and 44px checks; fields with who sees them, logo and cover from Storage, links, service times, locations (add,
// primary, remove), publishing (a public name is required), the public preview, a page changed elsewhere (Reload), the admin's contact rule and
// the neutral refusal for a plain member. Synthetic data only. Screenshots go to PROFILE_SHOTS (default under test-results); never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const dir = process.env.PROFILE_SHOTS ?? "test-results/profile-shots";
// Only where "Your page" is off (production today): the CI job "browser earlier menus" runs this with HARVEST_LINK_IN_BIO=disabled.
test.skip(process.env.HARVEST_LINK_IN_BIO !== "disabled", '"Your page" has replaced this editor here; its redirect is covered in church-page-redirect.spec.ts');
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
// A 1x1 neutral grey PNG.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4ceIMAAS4Al30Cj5QAAAAAElFTkSuQmCC", "base64");
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main input"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone: boolean) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
    // The shell scrolls inside, so the lower sections get their own shot.
    for (const section of ["contact", "locations"]) {
      await page.locator(`[data-ministry-section="${section}"]`).evaluate((element) => element.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${dir}/${name}-${section}-${mode}.png` });
    }
    await page.locator("[data-shell-content]").evaluate((element) => element.scrollIntoView({ block: "start" }));
  }
  await scheme(page, "light");
}
async function upload(page: Page, tenant: string, name: string) {
  const created = await (await page.request.post(`/api/workspaces/${tenant}/files`, { headers: { origin }, data: { name, mime: "image/png", size: png.length, checksum: createHash("sha256").update(png).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: png })).ok()).toBe(true);
  expect((await page.request.post(`/api/workspaces/${tenant}/files/${created.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);
}
async function visibility(page: Page, field: string, from: string, to: string) {
  await page.getByRole("button", { name: `${field}: visible to ${from}` }).first().click();
  await page.getByRole("menuitemradio", { name: to }).click();
}

test("ministry page: profile and locations, desktop and phone, light and dark; publishing, preview, conflict; admins and members", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (const name of ["grace-logo.png", "grace-cover.png"]) await upload(page, tenant, name);
  const url = `/workspaces/${tenant}/church-profile`, api = `/api/workspaces/${tenant}/profile`;

  // Desktop (1280): inside the shell with its sidebar entry; an empty page to start.
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Ministry page", level: 1 })).toBeVisible();
  await hydrated(page);
  await expectFullWidthShell(page);
  // With the unified menu the ministry page is a tab of Publish's Pages section.
  await expect(unifiedNavOn ? await tabItem(page, "Ministry page") : page.locator("[data-sidebar=sidebar]").getByRole("link", { name: "Ministry page" })).toBeVisible();
  // The empty page in both schemes: the empty cover and logo use the muted token (dark in dark mode), before any test image is chosen.
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    await page.screenshot({ path: `${dir}/ministry-1280-empty-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
  // Phone (390), still empty: the top of the page, and the logo's round button with its menu (Add logo, who sees it).
  const early = await phoneContext(browser, page);
  await early.goto(url);
  await hydrated(early);
  for (const mode of ["light", "dark"] as const) {
    await scheme(early, mode);
    await early.screenshot({ path: `${dir}/ministry-390-top-${mode}.png` });
    await early.getByRole("button", { name: "Logo options" }).click();
    await expect(early.getByRole("menuitem", { name: "Add logo" })).toBeVisible();
    await expect(early.getByRole("menuitem", { name: "Remove logo" })).toHaveCount(0);
    await early.screenshot({ path: `${dir}/ministry-390-logo-menu-${mode}.png` });
    await early.keyboard.press("Escape");
  }
  await early.context().close();

  // Identity, contact, links and service times, each with who sees it.
  await page.getByLabel("Name", { exact: true }).fill("Grace Community Church");
  await page.getByLabel("Tradition", { exact: true }).fill("Evangelical");
  await page.getByLabel("Description", { exact: true }).fill("A church family in the heart of the city.");
  await page.getByLabel("Website", { exact: true }).fill("https://grace.example");
  await page.getByLabel("Email", { exact: true }).fill("hello@grace.example");
  await page.getByLabel("Phone", { exact: true }).fill("+1 555 0100");
  for (const field of ["Tradition", "Description", "Website", "Email", "Phone"]) await visibility(page, field, "Staff", "Public");
  // Each image's round button opens its menu: Add (then Change and Remove) and who sees it.
  for (const [field, file] of [["Logo", "grace-logo.png"], ["Cover", "grace-cover.png"]] as const) {
    await page.getByRole("button", { name: `${field} options` }).click();
    await page.getByRole("menuitem", { name: `Add ${field.toLowerCase()}` }).click();
    await page.getByRole("dialog", { name: `Choose a ${field.toLowerCase()}` }).getByRole("button", { name: file }).click();
    await page.getByRole("button", { name: `${field} options` }).click();
    await expect(page.getByRole("menuitem", { name: `Remove ${field.toLowerCase()}` })).toBeVisible();
    await page.getByRole("menuitemradio", { name: "Public" }).click();
  }
  await page.getByRole("button", { name: "Add link" }).click();
  await page.getByLabel("Link 1 label", { exact: true }).fill("Sermons");
  await page.getByLabel("Link 1 address", { exact: true }).fill("https://video.example/grace");
  await visibility(page, "Links", "Staff", "Public");
  await page.locator('[data-ministry-list="serviceTimes"]').getByRole("button", { name: "Add service time" }).click();
  await page.getByLabel("Service time 1", { exact: true }).fill("Sunday 10:00");
  await visibility(page, "Service times", "Staff", "Public");

  // Two locations; the second becomes primary.
  for (const [name, street, city] of [["Main campus", "1 Main Street", "Springfield"], ["North chapel", "40 North Road", "Shelbyville"]]) {
    await page.locator("[data-location-add]").click();
    const dialog = page.getByRole("dialog", { name: "Add location" });
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await dialog.getByLabel("Address", { exact: true }).fill(street);
    await dialog.getByLabel("City", { exact: true }).fill(city);
    await dialog.getByLabel("Postcode", { exact: true }).fill("12345");
    await dialog.getByLabel("Country", { exact: true }).fill("United States");
    await dialog.getByRole("button", { name: "Add service time" }).click();
    await dialog.getByLabel("Service time 1", { exact: true }).fill("Sunday 9:00");
    await visibility(page, "Location", "Staff", "Public");
    if (name === "Main campus") await page.screenshot({ path: `${dir}/ministry-1280-location-light.png` });
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
  }
  await expect(page.locator("[data-location-row]")).toHaveCount(2);
  await page.getByRole("button", { name: "Actions for North chapel" }).click();
  await page.getByRole("menuitem", { name: "Make primary" }).click();
  await expect(page.locator('[data-location-row="North chapel"]')).toContainText("Primary");

  // Publish and save; the saved page reloads with the values and the primary location first.
  await page.getByRole("switch", { name: "Published" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Ministry page saved")).toBeVisible();
  await page.reload();
  await hydrated(page);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Grace Community Church");
  await expect(page.getByLabel("Link 1 label", { exact: true })).toHaveValue("Sermons");
  await expect(page.locator("[data-location-row]").first()).toHaveAttribute("data-location-row", "North chapel");
  await expect(page.getByRole("switch", { name: "Published" })).toBeChecked();
  const published = await page.request.get(`/api/public/ministries/${tenant}/profile`);
  expect(published.status()).toBe(200);
  expect(JSON.stringify(await published.json())).toContain("Grace Community Church");
  await audit(page, "ministry-1280", false);

  // The public preview shows only Public fields.
  await page.locator("[data-ministry-preview-open]").click();
  const preview = page.locator("[data-ministry-preview]");
  await expect(preview).toContainText("Grace Community Church");
  await expect(preview).toContainText("Sermons");
  await expect(preview).toContainText("Main campus");
  for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.screenshot({ path: `${dir}/ministry-1280-preview-${mode}.png` }); }
  await scheme(page, "light");
  await page.keyboard.press("Escape");

  // Publishing needs a public name.
  await visibility(page, "Name", "Public", "Members");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Publishing needs a name set to Public")).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).click();

  // Remove a location (saved with the page).
  await page.getByRole("button", { name: "Actions for Main campus" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("[data-location-row]")).toHaveCount(1);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Ministry page saved")).toBeVisible();

  // Changed elsewhere: Save refuses to overwrite and offers Reload.
  const current = await (await page.request.get(api)).json();
  expect((await page.request.put(api, { headers: { origin }, data: { version: current.version, fields: { tradition: { value: "Baptist", visibility: "public" } } } })).status()).toBe(200);
  await page.getByLabel("Tradition", { exact: true }).fill("Reformed");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("[data-ministry-conflict]")).toBeVisible();
  await page.screenshot({ path: `${dir}/ministry-1280-conflict-light.png` });
  await page.locator("[data-ministry-conflict]").getByRole("button", { name: "Reload" }).click();
  await expect(page.getByLabel("Tradition", { exact: true })).toHaveValue("Baptist");

  // Phone (390 and 360): the section pills read in full with nothing else in the top bar; Preview and More are round 44px buttons at the end of the
  // Published row; no visible title; 44px targets; the location opens full screen.
  const phone = await phoneContext(browser, page);
  for (const width of [390, 360]) {
    await phone.setViewportSize({ width, height: 844 });
    await phone.goto(url);
    await hydrated(phone);
    expect((await phone.getByRole("heading", { name: "Ministry page", level: 1 }).boundingBox())!.width).toBeLessThanOrEqual(1);
    await expect(phone.locator("[data-shell-header-page] button")).toHaveCount(0);
    expect(await phone.locator("[data-phone-sections] [data-section-pill]").evaluateAll((pills) => pills.filter((pill) => [pill, ...pill.querySelectorAll("*")].some((node) => node.scrollWidth > node.clientWidth + 1)).map((pill) => pill.textContent)), `${width} truncated pills`).toEqual([]);
    const actions = phone.locator("[data-ministry-phone-actions]");
    await expect(actions.getByRole("button", { name: "Preview" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "More actions" })).toBeVisible();
    await audit(phone, `ministry-${width}`, true);
  }
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(url);
  await hydrated(phone);
  const bar = phone.locator("[data-ministry-phone-actions]");
  // With a logo chosen, its round button on the circle opens Change and Remove; no separate image rows.
  await expect(phone.getByRole("button", { name: "Change logo" })).toHaveCount(0);
  await phone.getByRole("button", { name: "Logo options" }).click();
  await expect(phone.getByRole("menuitem", { name: "Change logo" })).toBeVisible();
  await expect(phone.getByRole("menuitem", { name: "Remove logo" })).toBeVisible();
  await phone.keyboard.press("Escape");
  await phone.locator('[data-location-row="North chapel"] button').first().click();
  const sheet = phone.getByRole("dialog", { name: "Edit location" });
  await expect(sheet).toBeVisible();
  expect((await sheet.boundingBox())!.width).toBeGreaterThanOrEqual(389);
  for (const mode of ["light", "dark"] as const) { await scheme(phone, mode); await phone.screenshot({ path: `${dir}/ministry-390-location-${mode}.png` }); }
  await scheme(phone, "light");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await bar.getByRole("button", { name: "Preview" }).click();
  await expect(phone.locator("[data-ministry-preview]")).toContainText("Grace Community Church");
  for (const mode of ["light", "dark"] as const) { await scheme(phone, mode); await phone.screenshot({ path: `${dir}/ministry-390-preview-${mode}.png` }); }
  await phone.context().close();

  // An admin edits the page but may not make the contact email public (the owner's choice).
  const admin = await asRole(browser, page, tenant, "admin");
  await admin.goto(url);
  await hydrated(admin);
  await admin.getByRole("button", { name: "Phone: visible to Public" }).click();
  await expect(admin.getByRole("menuitemradio", { name: "Public" })).toBeDisabled();
  await admin.keyboard.press("Escape");
  // With the owner's public phone in place, an admin still saves other changes; the phone is left as the owner set it.
  const phoneOf = async (from: Page) => (await (await from.request.get(api)).json()).settings.phone;
  expect(await phoneOf(admin)).toMatchObject({ visibility: "public" });
  await admin.getByLabel("Description", { exact: true }).fill("A church family in the heart of the city, edited by an admin.");
  const adminSave = admin.waitForResponse((response) => response.url().endsWith(api) && response.request().method() === "PUT");
  await admin.getByRole("button", { name: "Save", exact: true }).click();
  expect((await adminSave).status()).toBe(200);
  await expect(admin.getByText("Ministry page saved")).toBeVisible();
  expect(await phoneOf(admin)).toMatchObject({ visibility: "public" });
  await admin.context().close();

  // A plain member: no menu entry, the neutral access state and a refused save.
  const member = await asRole(browser, page, tenant, "member");
  await member.goto(url);
  await expect(member.getByRole("heading", { level: 1 })).toHaveText(/access/i);
  await expect(member.getByRole("link", { name: "Ministry page" })).toHaveCount(0);
  expect((await member.request.put(api, { headers: { origin }, data: { version: 99, fields: { tradition: null } } })).status()).toBe(404);
  await member.screenshot({ path: `${dir}/ministry-1280-member-light.png` });
  await member.context().close();
  expect(errors).toEqual([]);
});

async function phoneContext(browser: Browser, owner: Page) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}
async function asRole(browser: Browser, owner: Page, tenant: string, role: "admin" | "member") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  const email = await signIn(page);
  expect((await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role } })).status()).toBe(200);
  return page;
}
