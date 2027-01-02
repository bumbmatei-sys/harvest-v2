import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings rework, part 2: Ministry profile (details with rename, public identity, branding, locations). 390 px screenshots when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");
async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  return tenant;
}
async function open(page: Page, tenant: string, key: string) {
  await page.goto(`/workspaces/${tenant}/crm/people?settings=${key}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await expect(content(page).locator('[data-slot="skeleton"], [aria-busy="true"]')).toHaveCount(0);
}
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-${name}-390-${scheme}.png`, animations: "disabled" }); }
}
const profile = async (page: Page, tenant: string) => (await page.request.get(`/api/workspaces/${tenant}/profile`)).json();

// One test per screen and scheme: each has the whole time limit to itself, so a slow machine does not fail a long walk.
for (const scheme of ["light", "dark"] as const) {
  for (const [key, name, ready] of [
    ["ministry", "ministry-details", (p: Page) => content(p).getByLabel("Ministry name")],
    ["ministry/public", "ministry-public", (p: Page) => content(p).getByLabel("Handle", { exact: true })],
    ["ministry/branding", "ministry-branding", (p: Page) => content(p).getByRole("button", { name: "Upload logo" })],
    ["ministry/locations", "ministry-locations", (p: Page) => content(p).getByRole("heading", { name: "No locations" })],
    ["ministry/social", "ministry-social", (p: Page) => content(p).getByRole("button", { name: "Add link" })],
  ] as const) {
    test(`Ministry profile screens pass axe, ${scheme}: ${name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const tenant = await ministry(page);
      await open(page, tenant, key);
      await expect(ready(page)).toBeVisible();
      await audit(page, name, scheme);
    });
  }
}

test("renaming the ministry and editing its details saves by itself", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  await content(page).getByLabel("Ministry name").fill("Grace Fellowship");
  await content(page).getByLabel("Description").fill("A church that serves its city.");
  await content(page).getByLabel("Website").fill("https://example.org");
  await expect.poll(async () => { const p = await profile(page, tenant); return [p.settings?.name?.value, p.settings?.description?.value, p.settings?.website?.value]; })
    .toEqual(["Grace Fellowship", "A church that serves its city.", "https://example.org"]);
  expect((await (await page.request.get(`/api/workspaces`)).text())).toContain("Grace Fellowship");
  await page.reload();
  await expect(content(page).getByLabel("Ministry name")).toHaveValue("Grace Fellowship");
  await expect(content(page).getByLabel("Denomination")).toBeVisible();
  // The reference's group order, and the organisation tile instead of initials.
  const titles = await content(page).getByRole("heading", { level: 2 }).allInnerTexts();
  expect(titles.filter((title) => ["Ministry identity", "Public identity", "Contact information", "Regional settings"].includes(title))).toEqual(["Ministry identity", "Public identity", "Contact information", "Regional settings"]);
  await expect(content(page).getByRole("button", { name: /^Handle and public page/ })).toBeVisible();
  await expect(content(page).getByRole("button", { name: /^Preview public page/ })).toContainText("Draft");
  await expect(content(page).getByText("GC", { exact: true })).toHaveCount(0);
});

for (const screen of ["ministry", "ministry/church"]) {
  test(`renaming on ${screen} leaves a public name someone chose`, async ({ page }) => {
    const tenant = await ministry(page);
    const current = await profile(page, tenant);
    expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: current.version ?? 0, fields: { name: { value: "Harbor Church Downtown", visibility: "public" } } } })).ok()).toBe(true);
    await open(page, tenant, screen);
    const name = content(page).getByLabel("Ministry name");
    await name.fill("Grace Fellowship");
    await name.blur();
    await expect.poll(async () => (await (await page.request.get("/api/workspaces")).text()).includes("Grace Fellowship")).toBe(true);
    // Any other edit saves the whole draft: the chosen name goes out with it unchanged.
    const saved = page.waitForResponse((response) => response.url().endsWith(`/api/workspaces/${tenant}/profile`) && response.request().method() === "PUT");
    await content(page).getByLabel(/^Website/).first().fill("https://example.org");
    expect((await saved).ok()).toBe(true);
    await expect.poll(async () => (await profile(page, tenant)).settings?.website?.value).toBe("https://example.org");
    expect((await profile(page, tenant)).settings?.name?.value).toBe("Harbor Church Downtown");
    // Typing passes through the chosen name and is saved there; what is typed after it does not take the public name along.
    const named = async (value: string) => {
      const answered = page.waitForResponse((response) => response.url().endsWith(`/api/workspaces/${tenant}/name`) && response.request().method() === "PATCH");
      await name.fill(value);
      await name.blur();
      expect((await answered).ok()).toBe(true);
    };
    await named("Harbor Church Downtown");
    await named("Harbor Church Downtown Office");
    await content(page).getByLabel(/^Website/).first().fill("https://example.org/office");
    await expect.poll(async () => (await profile(page, tenant)).settings?.website?.value).toBe("https://example.org/office");
    expect((await profile(page, tenant)).settings?.name?.value).toBe("Harbor Church Downtown");
  });
}

test("a screen opened before a rename elsewhere still takes the public name along", async ({ page }) => {
  const tenant = await ministry(page);
  const current = await profile(page, tenant);
  expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: current.version ?? 0, fields: { name: { value: "Grace Community Church", visibility: "public" } } } })).ok()).toBe(true);
  // The page is loaded with the old name; the other window renames, and only then is Ministry profile opened here, without a reload.
  await open(page, tenant, "ministry/social");
  expect((await page.request.patch(`/api/workspaces/${tenant}/name`, { headers, data: { name: "Grace One" } })).ok()).toBe(true);
  await dialog(page).getByRole("button", { name: "Ministry details", exact: true }).click();
  const name = content(page).getByLabel("Ministry name");
  await name.fill("Grace Two");
  await name.blur();
  await expect.poll(async () => (await profile(page, tenant)).settings?.name?.value).toBe("Grace Two");
});

test("a rename never loads the draft again over what is being typed", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  // Any further read of the page is held until the typing is done: a reload on rename would then land on top of it.
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`**/api/workspaces/${tenant}/profile`, async (route) => { if (route.request().method() === "GET") await held; await route.continue(); });
  await content(page).getByLabel("Ministry name").fill("Grace Fellowship");
  await expect.poll(async () => (await (await page.request.get("/api/workspaces")).text()).includes("Grace Fellowship")).toBe(true);
  await content(page).getByLabel("Website").fill("https://example.org");
  release();
  await expect.poll(async () => (await profile(page, tenant)).settings?.website?.value).toBe("https://example.org");
  await expect(content(page).getByLabel("Website")).toHaveValue("https://example.org");
  await expect(content(page).getByLabel("Ministry name")).toHaveValue("Grace Fellowship");
});

test("public identity: the address shows /@handle, can be changed before publication, and public fields follow the switches", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  await content(page).getByLabel("Description").fill("Public words.");
  await expect.poll(async () => (await profile(page, tenant)).settings?.description?.value).toBe("Public words.");
  await open(page, tenant, "ministry/public");
  // Looking creates no public page; choosing a handle does.
  const peek = async () => (await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio?peek=1`)).json()).handle as string | null;
  await expect(content(page).getByLabel("Handle", { exact: true })).toHaveValue("");
  expect(await peek()).toBeNull();
  await expect(content(page).getByRole("button", { name: /^Copy/ })).toBeDisabled();
  await expect(content(page).locator(".st-intro")).toHaveCount(0);
  await expect(content(page).getByRole("button", { name: "Preview public page" })).toBeVisible();
  await expect(content(page).getByTestId("public-address")).toContainText("/@");
  expect(await content(page).getByTestId("public-address").innerText()).not.toMatch(/^https?:/);
  const handle = content(page).getByLabel("Handle", { exact: true });
  await expect(handle).toBeEnabled();
  const next = `grace-${Date.now().toString(36)}`.slice(0, 30);
  await handle.fill(next);
  await expect(content(page).getByRole("status").filter({ hasText: "Available." })).toBeVisible();
  await expect(content(page).getByTestId("public-address")).toContainText(`/@${next}`);
  await content(page).getByRole("switch", { name: "Show ministry description" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.description?.visibility).toBe("public");
  await expect.poll(peek).toBe(next);
  await expect(content(page).getByRole("button", { name: /^Copy/ })).toBeEnabled();
  await page.reload();
  await expect(content(page).getByLabel("Handle", { exact: true })).toHaveValue(next);
});

// Leaving right after typing: nothing is lost, and an address the check has not passed is never sent (it is a public address).
for (const leave of ["reload", "back"] as const) test(`public identity: ${leave === "reload" ? "reloading" : "going back"} keeps a confirmed handle and never sends an unchecked one`, async ({ page }) => {
  const tenant = await ministry(page);
  const stored = async () => (await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio`)).json()).handle as string;
  const go = async () => { if (leave === "reload") await page.reload(); else await page.getByTestId("settings-back-bar").getByRole("button").first().click(); };
  const enter = async () => { await open(page, tenant, "ministry"); await open(page, tenant, "ministry/public"); await expect(content(page).getByLabel("Handle", { exact: true })).toBeEnabled(); };
  await enter();
  const confirmed = `leave-${Date.now().toString(36)}`.slice(0, 30);
  await content(page).getByLabel("Handle", { exact: true }).fill(confirmed);
  await expect(content(page).getByRole("status").filter({ hasText: "Available." })).toBeVisible();
  await go();
  await expect.poll(stored).toBe(confirmed);
  await enter();
  // The check is held back, so the next address is still unchecked when the person leaves.
  await page.route("**/link-in-bio/handle?*", () => {});
  let sent = 0;
  page.on("request", (request) => { if (request.method() === "PUT" && request.url().includes("/link-in-bio")) sent++; });
  await content(page).getByLabel("Handle", { exact: true }).fill(`${confirmed}-x`.slice(0, 30));
  await page.waitForTimeout(1_500);
  await go();
  await page.waitForTimeout(1_500);
  expect(sent).toBe(0);
  expect(await stored()).toBe(confirmed);
});

test("public identity: a failed availability check says so, sends nothing and keeps Copy off until it can be checked", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  await open(page, tenant, "ministry/public");
  const handle = content(page).getByLabel("Handle", { exact: true }), status = content(page).getByRole("status").filter({ hasText: "Couldn't check this address, so it isn't saved." });
  const copy = content(page).getByRole("button", { name: /^Copy/ }), retry = content(page).getByRole("button", { name: "Try again" });
  await expect(handle).toBeEnabled();
  await page.route("**/link-in-bio/handle?*", (route) => route.fulfill({ status: 500, json: { error: "down" } }));
  let sent = 0;
  page.on("request", (request) => { if (request.method() === "PUT" && request.url().includes("/link-in-bio")) sent++; });
  const next = `down-${Date.now().toString(36)}`.slice(0, 30);
  await handle.fill(next);
  await expect(status).toBeVisible();
  await expect(copy).toBeDisabled();
  expect(sent).toBe(0);
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.unroute("**/link-in-bio/handle?*");
  await retry.click();
  await expect(content(page).getByRole("status").filter({ hasText: "Available." })).toBeVisible();
  await expect.poll(async () => (await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio?peek=1`)).json()).handle).toBe(next);
  await expect(copy).toBeEnabled();
  await expect(retry).toBeHidden();
});

// The other fields save through the same autosave: text typed just before leaving is stored.
for (const leave of ["reload", "back"] as const) test(`ministry profile: a description typed just before ${leave === "reload" ? "reloading" : "going back"} is saved`, async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  const words = `Typed just before leaving (${leave}).`;
  await content(page).getByLabel("Description").fill(words);
  if (leave === "reload") await page.reload(); else await page.getByTestId("settings-back-bar").getByRole("button").first().click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.description?.value).toBe(words);
});

async function addLocation(page: Page, name: string, city: string) {
  await content(page).getByRole("button", { name: "Add location" }).click();
  await expect(page.getByTestId("settings-back-bar").getByRole("heading", { name: "Location details" })).toBeVisible();
  await content(page).getByLabel("Location name").fill(name);
  await content(page).getByLabel("Country").fill("Romania");
  await content(page).getByLabel("Street address").fill("1 Church Street");
  await content(page).getByLabel("City").fill(city);
}

test("locations: add, list, make primary, service times, public switch and remove", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry/locations");
  await expect(content(page).locator(".st-intro")).toHaveCount(0);
  await addLocation(page, "Main campus", "Cluj-Napoca");
  for (const [day, time, name] of [["Sunday", "10:00", "Sunday service"], ["Wednesday", "19:00", "Bible study"]]) {
    await content(page).getByRole("button", { name: "Add service" }).click();
    const row = content(page).locator("[data-service-rows] section").last();
    await row.getByLabel("Day").selectOption({ label: day });
    await row.getByLabel("Time").fill(time);
    await row.getByLabel("Service name").fill(name);
  }
  await expect.poll(async () => (await profile(page, tenant)).locations?.map((l: { name: string; services: { day: number; time: string; name: string }[] }) => [l.name, l.services])).toEqual([["Main campus", [{ day: 7, time: "10:00", name: "Sunday service" }, { day: 3, time: "19:00", name: "Bible study" }]]]);
  await page.getByTestId("settings-back-bar").getByRole("button", { name: "Locations and service times" }).click();
  const row = content(page).getByRole("button", { name: /^Main campus/ });
  await expect(row).toContainText("Cluj-Napoca, Romania");
  await expect(row).toContainText("Primary");
  await addLocation(page, "Youth house", "Turda");
  await expect.poll(async () => (await profile(page, tenant)).locations?.length).toBe(2);
  await content(page).getByRole("button", { name: "Make primary location" }).click();
  await expect(content(page).getByText("Primary location", { exact: true })).toBeVisible();
  await content(page).getByRole("switch", { name: "Show on public page" }).click();
  await expect.poll(async () => (await profile(page, tenant)).locations?.find((l: { name: string }) => l.name === "Youth house")?.visibility).toBe("public");
  await content(page).getByRole("button", { name: "Remove location" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove location" }).click();
  await expect.poll(async () => (await profile(page, tenant)).locations?.map((l: { name: string }) => l.name)).toEqual(["Main campus"]);
  await expect(content(page).getByRole("button", { name: /^Main campus/ })).toBeVisible();
  if (shots) await audit(page, "ministry-locations-list", "dark");
});

const names = async (page: Page, tenant: string) => (await profile(page, tenant)).locations?.map((l: { name: string }) => l.name).sort();
const toList = async (page: Page) => page.getByTestId("settings-back-bar").getByRole("button", { name: "Locations and service times" }).click();
const asking = (page: Page) => page.getByRole("alertdialog", { name: "Discard your changes?" });

test("locations: an unfinished one never blocks the others, Discard removes it, and a removal is not asked about twice", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry/locations");
  await addLocation(page, "Main campus", "Cluj-Napoca");
  await toList(page);
  await addLocation(page, "Youth house", "Turda");
  await content(page).getByRole("switch", { name: "Show on public page" }).click();
  await expect.poll(async () => (await profile(page, tenant)).locations?.find((l: { name: string }) => l.name === "Youth house")?.visibility).toBe("public");
  await toList(page);

  // A new, empty location: leaving asks, and Discard takes it out of the list. A later edit to another one is stored.
  await content(page).getByRole("button", { name: "Add location" }).click();
  await expect(content(page).getByLabel("Location name")).toHaveValue("");
  await content(page).getByLabel("Location name").fill("Half");
  await content(page).getByLabel("City").fill("Dej");
  for (const missing of ["Country is required.", "Street address is required."]) await expect(content(page).getByRole("alert").filter({ hasText: missing })).toBeVisible();
  await toList(page);
  await asking(page).getByRole("button", { name: "Discard", exact: true }).click();
  await expect(content(page).locator('[data-settings-group="locations"] button')).toHaveCount(2);
  await expect(content(page).locator("[data-autosave]")).toHaveCount(0);
  await content(page).getByRole("button", { name: /^Main campus/ }).click();
  await content(page).getByLabel("City").fill("Dej");
  await expect.poll(async () => (await profile(page, tenant)).locations?.find((l: { name: string }) => l.name === "Main campus")?.city).toBe("Dej");

  // What was typed over a stored one and left unfinished is given up too.
  await content(page).getByLabel("City").fill("");
  await toList(page);
  await asking(page).getByRole("button", { name: "Discard", exact: true }).click();
  await expect(content(page).getByRole("button", { name: /^Main campus/ })).toContainText("Dej");

  // Removing an unfinished new one: one confirmation, no second question.
  await content(page).getByRole("button", { name: "Add location" }).click();
  await content(page).getByRole("button", { name: "Remove location" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove location" }).click();
  await expect(content(page).locator('[data-settings-group="locations"] button')).toHaveCount(2);
  await expect(asking(page)).toHaveCount(0);

  // A public location removed while another is unfinished goes offline.
  await content(page).getByRole("button", { name: /^Youth house/ }).click();
  await content(page).getByRole("button", { name: "Remove location" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove location" }).click();
  await expect(asking(page)).toHaveCount(0);
  await expect.poll(() => names(page, tenant)).toEqual(["Main campus"]);
});

test("a wrong website is named at its field and the stored one stays", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  const website = content(page).getByLabel("Website");
  await website.fill("http://example.org");
  await expect(content(page).getByRole("alert").filter({ hasText: "The address must start with https://." })).toBeVisible();
  await expect(website).toHaveAttribute("aria-invalid", "true");
  await website.fill("https://example.org");
  await expect(website).not.toHaveAttribute("aria-invalid", "true");
  await expect.poll(async () => (await profile(page, tenant)).settings?.website?.value).toBe("https://example.org");
});

test("an admin sees the contact email and phone read-only, with the owner-only line", async ({ page, browser }) => {
  const tenant = await ministry(page);
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), admin = await context.newPage();
  const email = await signIn(admin);
  expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers, data: { email, role: "admin" } })).status()).toBe(200);
  await open(admin, tenant, "ministry");
  await expect(content(admin).getByLabel("Contact email")).toHaveAttribute("readonly", "");
  await expect(content(admin).getByLabel("Phone number")).toHaveAttribute("readonly", "");
  await expect(content(admin).getByText("Only the owner can change the contact email and phone.")).toBeVisible();
  await expect(content(admin).getByLabel("Website")).not.toHaveAttribute("readonly", "");
  await open(page, tenant, "ministry");
  await expect(content(page).getByLabel("Contact email")).not.toHaveAttribute("readonly", "");
  await context.close();
});

/** "Add link" asks for the network first, then the field takes a name or a link. */
async function addSocial(page: Page, network: string) {
  await content(page).getByRole("button", { name: "Add link" }).click();
  await content(page).getByRole("group", { name: "Choose a network" }).getByRole("button", { name: network, exact: true }).click();
  await expect(content(page).getByLabel(network, { exact: true })).toBeFocused();
}

test("social media links save by themselves, keep other labels, and the details screen lists owner and creation month", async ({ page }) => {
  const tenant = await ministry(page);
  expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: (await profile(page, tenant)).version, published: false, locations: [],
    fields: { socialLinks: { value: [{ label: "Podcast", url: "https://example.org/podcast" }], visibility: "staff" } } } })).status()).toBe(200);
  await open(page, tenant, "ministry/social");
  await expect(content(page).getByLabel("Podcast")).toHaveValue("https://example.org/podcast");
  await addSocial(page, "Facebook");
  await content(page).getByLabel("Facebook").fill("http://facebook.com/grace");
  await expect(content(page).getByText("Enter a name without spaces, or a link that starts with https://")).toBeVisible();
  await content(page).getByLabel("Facebook").fill("");
  await addSocial(page, "Instagram");
  await content(page).getByLabel("Instagram").fill("@grace");
  await content(page).getByRole("switch", { name: "Show social links publicly" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.socialLinks).toEqual({ value: [{ label: "Podcast", url: "https://example.org/podcast" }, { label: "Instagram", url: "https://instagram.com/grace" }], visibility: "public" });
  await open(page, tenant, "ministry");
  await expect(content(page).locator('[data-settings-row="social"] [data-settings-value]')).toHaveText("2");
  await expect(content(page).locator('[data-settings-row="owner"]')).toBeVisible();
  await expect(content(page).locator('[data-settings-row="created"] [data-settings-value]')).toHaveText(/\b20\d\d$/);
});

test("social links: a cleared extra keeps its field and label, and two links with one label edit separately", async ({ page }) => {
  const tenant = await ministry(page);
  expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: (await profile(page, tenant)).version, published: false, locations: [],
    fields: { socialLinks: { value: [{ label: "Podcast", url: "https://example.org/one" }, { label: "Podcast", url: "https://example.org/two" }], visibility: "staff" } } } })).status()).toBe(200);
  await open(page, tenant, "ministry/social");
  const fields = content(page).getByLabel("Podcast");
  await expect(fields).toHaveCount(2);
  await fields.first().fill("");
  await expect(fields).toHaveCount(2);
  await fields.first().fill("https://example.org/new");
  await expect.poll(async () => (await profile(page, tenant)).settings?.socialLinks?.value).toEqual([{ label: "Podcast", url: "https://example.org/new" }, { label: "Podcast", url: "https://example.org/two" }]);
});

test("an unfinished address never reads as saved: the rest still saves, and leaving asks", async ({ page }) => {
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  await content(page).getByLabel("Website").fill("https://example.org");
  await expect.poll(async () => (await profile(page, tenant)).settings?.website?.value).toBe("https://example.org");
  await content(page).getByLabel("Website").fill("http://exa");
  await expect(content(page).getByText("Not saved yet")).toBeVisible();
  await content(page).getByLabel("Description").fill("Saved beside an unfinished address.");
  await expect.poll(async () => { const p = await profile(page, tenant); return [p.settings?.description?.value, p.settings?.website?.value]; }).toEqual(["Saved beside an unfinished address.", "https://example.org"]);
  await expect(content(page).getByText("Not saved yet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog", { name: "Discard your changes?" })).toBeVisible();
});

test("an unfinished social link never keeps the links public: switching them off is saved and the screen says what is not", async ({ page }) => {
  const tenant = await ministry(page);
  expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: (await profile(page, tenant)).version, published: false, locations: [],
    fields: { socialLinks: { value: [{ label: "Instagram", url: "https://instagram.com/grace" }], visibility: "public" } } } })).status()).toBe(200);
  await open(page, tenant, "ministry/social");
  await addSocial(page, "Facebook");
  await content(page).getByLabel("Facebook").fill("http://face");
  await content(page).getByRole("switch", { name: "Show social links publicly" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.socialLinks).toEqual({ value: [{ label: "Instagram", url: "https://instagram.com/grace" }], visibility: "staff" });
  await expect(content(page).getByText("Not saved yet")).toBeVisible();
  await expect(content(page).getByText("Changes saved")).toHaveCount(0);
});

test("church profile: what is switched on is on the church page, what is off is not", async ({ page }) => {
  test.setTimeout(90_000);
  const tenant = await ministry(page);
  await open(page, tenant, "ministry/locations");
  await addLocation(page, "Main campus", "Cluj-Napoca");
  await expect.poll(async () => (await profile(page, tenant)).locations?.length).toBe(1);
  await open(page, tenant, "ministry");
  await content(page).getByRole("button", { name: "Church profile" }).click();
  await expect(content(page).getByRole("button", { name: /Main campus/ })).toContainText("1 Church Street");
  // A service changes nothing about what is shown: the address stays off until the person switches it on.
  const place = content(page).getByRole("switch", { name: "Show address and services" });
  await expect(place).not.toBeChecked();
  await content(page).getByRole("button", { name: "Add service" }).click();
  await content(page).getByLabel("Service name").fill("Sunday service");
  await expect(content(page).getByText("Not shown on your profile yet")).toBeVisible();
  await expect(place).not.toBeChecked();
  await content(page).getByRole("switch", { name: "Publish church profile" }).click();
  await expect.poll(async () => { const p = await profile(page, tenant); return [p.published, p.locations?.[0]?.visibility, p.locations?.[0]?.services?.length]; }).toEqual([true, "staff", 1]);
  await page.goto(`/account/churches/${tenant}`);
  await expect(page.locator("[data-church-page]")).toBeVisible();
  for (const hidden of ["Sunday service", "1 Church Street"]) await expect(page.locator("[data-church-page]").getByText(hidden)).toHaveCount(0);
  await open(page, tenant, "ministry/church");
  await content(page).getByRole("switch", { name: "Publish church profile" }).click();
  await page.getByRole("alertdialog", { name: "Unpublish this profile?" }).getByRole("button", { name: "Unpublish" }).click();
  await expect.poll(async () => (await profile(page, tenant)).published).toBe(false);
  await content(page).getByRole("button", { name: "Show address and services" }).click();
  await expect(place).toBeChecked();
  await expect(content(page).getByText("Not shown on your profile yet")).toHaveCount(0);
  // A switch the person set stays as set, also after the field is emptied and filled again.
  const website = content(page).getByRole("switch", { name: "Show on profile: website" });
  await content(page).getByLabel("Website", { exact: true }).fill("https://example.com");
  await expect(website).toBeChecked();
  await website.click();
  await content(page).getByLabel("Website", { exact: true }).fill("");
  await content(page).getByLabel("Website", { exact: true }).fill("https://example.org");
  await expect(website).not.toBeChecked();
  await website.click();
  await addSocial(page, "WhatsApp");
  await content(page).getByLabel("WhatsApp", { exact: true }).fill("+40 700 000 000");
  await expect(content(page).getByRole("switch", { name: "Show on profile: social links" })).toBeChecked();
  await content(page).getByLabel("Pastor", { exact: true }).fill("Daniel Brooks");
  await content(page).getByRole("switch", { name: "Show on profile: pastor" }).click();
  await expect(content(page).getByRole("switch", { name: "Publish church profile" })).not.toBeChecked();
  await content(page).getByRole("switch", { name: "Publish church profile" }).click();
  // Typed but left switched off.
  await content(page).getByLabel("Email (optional)").fill("office@example.org");
  await content(page).getByLabel("Phone (optional)").fill("+40 711 111 111");
  await expect.poll(async () => { const p = await profile(page, tenant); return [p.published, p.settings?.pastor, p.settings?.website?.visibility, p.settings?.socialLinks, p.settings?.email?.visibility, p.settings?.phone?.value, p.locations?.[0]?.visibility, p.locations?.[0]?.services]; })
    .toEqual([true, { value: "Daniel Brooks", visibility: "public" }, "public", { value: [{ label: "WhatsApp", url: "https://wa.me/40700000000" }], visibility: "public" }, "staff", "+40 711 111 111", "public", [{ day: 7, time: "10:00", name: "Sunday service" }]]);

  for (const off of ["email", "phone"]) await expect(content(page).getByRole("switch", { name: `Show on profile: ${off}` })).not.toBeChecked();

  const shown = async (scope: ReturnType<Page["locator"]>) => {
    for (const text of ["Daniel Brooks", "Sunday service", "1 Church Street", "Website"]) await expect(scope.getByText(text, { exact: false }).first()).toBeVisible();
    await expect(scope.locator('a[href="https://wa.me/40700000000"]')).toHaveCount(1);
    for (const hidden of ["office@example.org", "+40 711 111 111"]) await expect(scope.getByText(hidden)).toHaveCount(0);
  };
  await content(page).getByRole("button", { name: "Preview church profile" }).click();
  await shown(page.locator("[data-church-preview]"));
  await page.keyboard.press("Escape");
  await audit(page, "church-profile", "light");
  await page.goto(`/account/churches/${tenant}`);
  await shown(page.locator("[data-church-page]"));
  // On a published profile a part filled for the first time stays off until it is switched on.
  await open(page, tenant, "ministry/church");
  await content(page).getByRole("combobox", { name: "Denomination" }).selectOption("Baptist");
  await expect.poll(async () => (await profile(page, tenant)).settings?.tradition).toEqual({ value: "Baptist", visibility: "staff" });
  await expect(content(page).getByRole("switch", { name: "Show on profile: denomination" })).not.toBeChecked();
  // Switching a part off takes it off the page.
  await open(page, tenant, "ministry/church");
  await content(page).getByRole("switch", { name: "Show on profile: pastor" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.pastor?.visibility).toBe("staff");
  await page.goto(`/account/churches/${tenant}`);
  await expect(page.locator("[data-church-page]").getByText("Sunday service")).toBeVisible();
  await expect(page.locator("[data-church-page]").getByText("Daniel Brooks")).toHaveCount(0);
});

test("church profile: languages and access are on the church page only when ticked", async ({ page }) => {
  test.setTimeout(90_000);
  const tenant = await ministry(page);
  await open(page, tenant, "ministry/church");
  await content(page).getByRole("switch", { name: "Publish church profile" }).click();
  await expect.poll(async () => (await profile(page, tenant)).published).toBe(true);
  await page.goto(`/account/churches/${tenant}`);
  await expect(page.locator("[data-church-page]")).toBeVisible();
  await expect(page.locator("[data-church-page]").getByText("Good to know")).toHaveCount(0);
  await open(page, tenant, "ministry/church");
  await content(page).getByLabel("Add a language").selectOption("ro");
  await content(page).getByLabel("Add a language").selectOption("en");
  await content(page).getByRole("switch", { name: "Step-free entrance" }).click();
  await content(page).getByRole("switch", { name: "Parking" }).click();
  await expect.poll(async () => { const p = await profile(page, tenant); return [p.settings?.languages, p.settings?.accessibility]; })
    .toEqual([{ value: ["ro", "en"], visibility: "public" }, { value: ["step_free", "parking"], visibility: "public" }]);
  for (const scheme of ["light", "dark"]) { await page.emulateMedia({ colorScheme: scheme as "light" | "dark" }); await audit(page, "church-facts-form", scheme); }
  await page.goto(`/account/churches/${tenant}`);
  const church = page.locator("[data-church-page]");
  for (const text of ["Good to know", "Romanian, English", "Step-free entrance", "Parking"]) await expect(church.getByText(text)).toBeVisible();
  await expect(church.getByText("Hearing support")).toHaveCount(0);
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme as "light" | "dark" });
    // The personal pages take the system's scheme when they load.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await expect(church.getByText("Good to know")).toBeVisible();
    await settleForAxe(page);
    await church.getByText("Good to know").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${shots}/church-facts-page-390-${scheme}.png`, animations: "disabled" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `${shots}/church-facts-page-1440-${scheme}.png`, animations: "disabled" });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  // Ten is the most: the list to add from gives way to a line saying so.
  await open(page, tenant, "ministry/church");
  await expect(content(page).getByText("Up to 10 languages")).toHaveCount(0);
  for (const code of ["de", "es", "fr", "hu", "it", "nl", "pl", "pt"]) await content(page).getByLabel("Add a language").selectOption(code);
  await expect(content(page).getByText("Up to 10 languages")).toBeVisible();
  await expect(content(page).getByLabel("Add a language")).toHaveCount(0);
  await expect.poll(async () => (await profile(page, tenant)).settings?.languages?.value?.length).toBe(10);
  for (const name of ["German", "Spanish", "French", "Hungarian", "Italian", "Dutch", "Polish", "Portuguese"]) await content(page).getByRole("button", { name: `Remove ${name}` }).click();
  // Stored before the page is left, or the last removal is cut off with it.
  await expect.poll(async () => (await profile(page, tenant)).settings?.languages?.value).toEqual(["ro", "en"]);
  // Taking the last one away removes the fact, not "no".
  await open(page, tenant, "ministry/church");
  await content(page).getByRole("button", { name: "Remove Romanian" }).click();
  await content(page).getByRole("button", { name: "Remove English" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.languages ?? null).toBeNull();
});

test("church profile: a picture is added from storage, shown as a thumbnail and changed", async ({ page }) => {
  // Its own poll allows 60 s, more than the default limit of the whole test.
  test.setTimeout(120_000);
  const tenant = await ministry(page);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  for (const name of ["first-cover.png", "second-cover.png"]) {
    const created = await (await page.request.post(`/api/workspaces/${tenant}/files`, { headers, data: { name, mime: "image/png", size: png.length, checksum: createHash("sha256").update(png).digest("hex"), visibility: "private" } })).json();
    expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: png })).ok()).toBe(true);
    expect((await page.request.post(`/api/workspaces/${tenant}/files/${created.file.id}/confirm`, { headers })).status()).toBe(200);
  }
  await open(page, tenant, "ministry/church");
  const card = content(page).locator('[data-church-picture="cover"]'), shown = content(page).getByRole("switch", { name: "Show on profile: cover image" });
  await expect(shown).toHaveCount(0);
  await card.getByRole("button", { name: "Add cover" }).click();
  await page.getByRole("button", { name: "first-cover.png" }).click();
  await expect(card.locator("img")).toBeVisible();
  await expect.poll(async () => card.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(shown).toBeChecked();
  await expect.poll(async () => Boolean((await profile(page, tenant)).settings?.cover?.value)).toBe(true);
  const first = (await profile(page, tenant)).settings.cover.value;
  await card.getByRole("button", { name: "Change cover image" }).click();
  await page.getByRole("button", { name: "second-cover.png" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.cover?.value).not.toBe(first);
  await audit(page, "church-profile-cover", "light");

  // A logo too: Your page follows both pictures.
  await open(page, tenant, "ministry/church");
  const logo = content(page).locator('[data-church-picture="logo"]');
  await logo.getByRole("button").first().click();
  await page.getByRole("button", { name: "first-cover.png" }).click();
  await expect(logo.locator("img")).toBeVisible();
  await expect.poll(async () => (await profile(page, tenant)).settings?.logo?.visibility).toBe("public");

  // On a desktop each followed picture keeps its 64px and "Use another" stays inside its row.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const pictures = page.locator("[data-bio-from-profile]").filter({ has: page.locator("img") });
  for (const [width, height] of [[1024, 800], [1280, 800], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await expect(pictures).toHaveCount(2);
    for (const row of await pictures.all()) {
      await expect.poll(async () => Math.round((await row.locator("img").boundingBox())!.width)).toBe(64);
      const outer = (await row.boundingBox())!, button = (await row.getByRole("button", { name: "Use another" }).boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Your page follows that cover; after a real upload of its own, "Use ministry profile" goes back to following.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const slot = page.locator('[data-builder-screen] [data-image-slot="cover"]');
  await expect(slot.locator("img")).toBeVisible();
  const own = async () => (await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio`)).json()).coverFileId as string | null;
  expect(await own()).toBeNull();
  await slot.locator('input[type="file"]').setInputFiles({ name: "own.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect.poll(own, { timeout: 60_000 }).not.toBeNull();
  await slot.locator("[data-image-change]").click();
  await page.getByRole("button", { name: "Use ministry profile" }).click();
  await expect.poll(own).toBeNull();
  await expect(slot.locator("img")).toBeVisible();
});

test("Your page: the followed name and short bio keep a readable width on a desktop", async ({ page }) => {
  const tenant = await ministry(page);
  const bio = "A church that serves its city. Sundays at ten, and everyone is welcome to come.";
  await open(page, tenant, "ministry");
  await content(page).getByLabel("Description").fill(bio);
  await expect.poll(async () => (await profile(page, tenant)).settings?.description?.value).toBe(bio);
  await open(page, tenant, "ministry/public");
  await content(page).getByRole("switch", { name: "Show ministry description" }).click();
  await expect.poll(async () => (await profile(page, tenant)).settings?.description?.visibility).toBe("public");
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const followed = page.locator("[data-bio-followed-bio]");
  for (const [width, height] of [[1280, 800], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await expect(followed).toHaveText(bio);
    await expect.poll(async () => (await followed.boundingBox())!.width).toBeGreaterThan(220);
  }
});

for (const [width, height] of [[1280, 800], [1440, 900]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`church profile on desktop ${width} ${scheme}: centred form and the page preview`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      const tenant = await ministry(page), open_ = (value: unknown) => ({ value, visibility: "public" });
      // A filled, published church, so the pictures show what a real one looks like.
      expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: (await profile(page, tenant)).version, published: true,
        fields: { name: open_("Grace Community Church"), tradition: open_("Baptist"), pastor: open_("Daniel Brooks"), website: open_("https://example.org"), email: open_("office@example.org"),
          socialLinks: open_([{ label: "Instagram", url: "https://instagram.com/grace" }, { label: "YouTube", url: "https://youtube.com/@grace" }]) },
        locations: [{ name: "Main campus", address1: "1 Church Street", city: "Cluj-Napoca", country: "Romania", serviceTimes: [], primary: true, visibility: "public",
          services: [{ day: 7, time: "10:00", name: "Sunday service" }, { day: 3, time: "19:00", name: "Bible study" }] }] } })).status()).toBe(200);
      await open(page, tenant, "ministry/church");
      const form = (await content(page).locator('[data-settings-screen="ministry/church"]').boundingBox())!, area = (await content(page).boundingBox())!;
      expect(Math.abs((form.x - area.x) - (area.x + area.width - form.x - form.width)), "centred").toBeLessThanOrEqual(16);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/church-form-${width}-${scheme}.png`, animations: "disabled" }); }
      await content(page).getByRole("button", { name: "Preview church profile" }).click();
      await expect(page.locator("[data-church-preview] [data-church-page]")).toBeVisible();
      if (shots) await page.screenshot({ path: `${shots}/church-preview-${width}-${scheme}.png`, animations: "disabled" });
    });
  }
}

test("desktop: a link that leaves the pop-up from the search asks first, and closing forgets the search", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const tenant = await ministry(page);
  await open(page, tenant, "ministry");
  await content(page).getByLabel("Website").fill("http://exa");
  await expect(content(page).getByText("Not saved yet")).toBeVisible();
  const ask = page.getByRole("alertdialog", { name: "Discard your changes?" });
  const search = dialog(page).locator("[data-settings-side-search]");
  await search.fill("delete");
  await dialog(page).locator("[data-settings-results]").getByRole("link", { name: "Delete account" }).click();
  await expect(ask).toBeVisible();
  await expect(page).toHaveURL(/settings=ministry/);
  await ask.getByRole("button", { name: /Discard/ }).click();
  await expect(page).toHaveURL(/\/account\/delete/);
  await page.goBack();
  await expect(dialog(page)).toBeVisible();
  await expect(search).toHaveValue("");
});

test("desktop: a side-list link goes straight there when nothing is unsaved", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const tenant = await ministry(page);
  await open(page, tenant, "account");
  await dialog(page).getByRole("link", { name: "Delete account" }).click();
  await expect(page).toHaveURL(/\/account\/delete/);
});

test("church profile: a picture is uploaded from the phone and chosen at once", async ({ page }) => {
  test.setTimeout(120_000);
  const tenant = await ministry(page);
  // A signed upload from the browser must not carry the sign-in helper's forwarded-for header (CORS preflight).
  await page.context().setExtraHTTPHeaders({});
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, tenant, "ministry/church");
  const card = content(page).locator('[data-church-picture="cover"]');
  await card.getByRole("button").first().click();
  const picker = page.getByRole("dialog", { name: /cover/i });
  await picker.locator('input[type="file"]').setInputFiles({ name: "hall.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await expect(picker).toHaveCount(0, { timeout: 60_000 });
  await expect(card.locator("img")).toBeVisible();
  await expect.poll(async () => Boolean((await profile(page, tenant)).settings?.cover?.value)).toBe(true);
});
