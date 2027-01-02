import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { expect as playwrightExpect, test, type Page } from "./helpers/test";
import { contrastRatio } from "../../src/lib/theme";
import { themeRegistry } from "../../src/lib/theme-registry";
// Themes from Harvest Mobile (3 Dec 2026): Original (the default) and one other theme stand in for the dropped Harvest and Studio pair.
const themeNames = { original: "Original", terracotta: "Terracotta" } as const;
import AxeBuilder from "@axe-core/playwright";
import { unifiedNavOn } from "./helpers/unified-nav";
import { startMinistry } from "./helpers/ministry";
// First navigation can include development route compilation in the shared browser harness.
const expect = playwrightExpect.configure({ timeout: 15_000 });
const evidence = "docs/screenshots/pr01b";
const origin = `http://127.0.0.1:${process.env.E2E_PORT ?? "3100"}`;
const accessibility: { screen: string; violations: number; checks: number }[] = [];
const shellSurfaces: Record<string, string | number>[] = [];
const workspaceName = "PR 01b browser seed — a workspace with a deliberately long name for switcher truncation";
const radioContrast: { palette: string; ratio: number }[] = [];
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", timezoneId: "Europe/Berlin" });
async function signIn(page: Page, email: string) {
  const [a, b, c] = createHash("sha256").update(email).digest();
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Six-digit code")).toBeVisible();
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    const mail = lines.map((line) => JSON.parse(line)).find((message) => message.to === email);
    code = mail?.text.match(/\b\d{6}\b/)?.[0] ?? ""; return code.length;
  }).toBe(6);
  // The sixth digit signs in by itself (decision G8); no second click.
  await page.getByLabel("Six-digit code").fill(code);
  // The landing rule decides (17 Dec 2026): a new account goes to account setup, a person with a ministry to its Home.
  await expect(page).not.toHaveURL(/\/sign-in/);
}
async function openAppearance(page: Page) {
  const account = page.getByRole("button", { name: "Account menu", exact: true });
  if (await account.getAttribute("aria-expanded") !== "true") await account.click();
  await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Appearance", exact: true }).click();
}
async function selectBrand(page: Page, brand: string) {
  await page.locator('[data-sidebar="footer"]').or(page.getByRole("combobox", { name: "Brand theme", exact: true })).first().waitFor();
  if (await page.locator('[data-sidebar="footer"]').count()) {
    // The brand theme is chosen in Settings > Appearance (the account menu follows the founder's mockup and has no theme rows).
    await openAppearance(page);
    await page.getByRole("dialog").getByTestId(`appearance-theme-${brand.toLowerCase().replace(/ /g, "-")}`).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The address drops ?settings= a moment after the pop-up is gone; theme() reads it.
    await expect(page).not.toHaveURL(/[?&]settings=/);
  } else {
    await page.getByRole("combobox", { name: "Brand theme", exact: true }).click();
    await page.getByRole("option", { name: brand, exact: true }).click();
  }
}
async function theme(page: Page, brand: keyof typeof themeNames, mode: "light" | "dark") {
  // /appearance is the Settings pop-up, which hides the account menu behind it: choose on its own tiles there.
  const popup = new URL(page.url()).searchParams.get("settings") === "appearance";
  if (popup) {
    await page.getByRole("dialog").getByTestId(`appearance-theme-${brand}`).click();
    await page.getByRole("dialog").getByTestId(`appearance-mode-${mode}`).click();
  } else await selectBrand(page, themeNames[brand]);
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", brand);
  if (await page.locator("html").getAttribute("data-theme") !== mode) await page.getByRole("button", { name: new RegExp(`^Switch to ${mode}`) }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
  await expect(page.locator("body")).toHaveCSS("font-family", /-apple-system|Segoe UI|Roboto/);
  const surface = themeRegistry[brand][mode]["--surface"].match(/[0-9a-f]{2}/g)!.map((pair) => parseInt(pair, 16));
  await expect(page.locator("body")).toHaveCSS("background-color", `rgb(${surface.join(", ")})`);
}
async function capture(page: Page, name: string) {
  const shell = page.locator('[data-slot="sidebar-wrapper"]');
  if (await shell.count()) await expect(shell).toHaveAttribute("data-hydrated", "true");
  // The document title can stream in after the screen itself is visible.
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/${name}.png`, fullPage: true, animations: "disabled" });
  const result = await new AxeBuilder({ page }).analyze();
  accessibility.push({ screen: name, violations: result.violations.length, checks: result.passes.length });
  expect(result.violations, `axe: ${name}`).toEqual([]);
}
async function surfaces(page: Page, palette: string) {
  const colors = await page.evaluate(() => {
    // A mixed theme colour (the desktop frame) computes to color(srgb r g b) with channels from 0 to 1.
    const hex = (rgb: string) => "#" + rgb.match(/[\d.]+/g)!.slice(0, 3).map((value) => Math.round(Number(value) * (rgb.startsWith("color(srgb") ? 255 : 1)).toString(16).padStart(2, "0")).join("");
    const panel = getComputedStyle(document.querySelector('[data-slot="sidebar-inset"]')!);
    return {
      canvas: hex(getComputedStyle(document.querySelector('[data-slot="sidebar-wrapper"]')!).backgroundColor),
      panel: hex(panel.backgroundColor), foreground: hex(panel.color),
      cards: [...document.querySelectorAll('#main-content [data-slot="card"]')].map((card) => {
        const css = getComputedStyle(card);
        return { color: hex(css.backgroundColor), border: css.borderTopColor, borderWidth: parseFloat(css.borderTopWidth), borderStyle: css.borderTopStyle };
      }),
    };
  });
  if (palette === "original-light") {
    // Desktop frame (founder, 22 Dec 2026): the frame is the header colour, the sidebar lies on it without a box, the sheet is the page colour.
    expect(colors.panel).toBe(themeRegistry.original.light["--surface"]);
    expect(await page.locator('[data-slot="sidebar-wrapper"]').evaluate((frame) => {
      const probe = document.createElement("div");
      probe.style.background = "var(--hv-header)";
      frame.append(probe);
      const header = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return getComputedStyle(frame).backgroundColor === header;
    })).toBe(true);
    await expect(page.locator('[data-sidebar="sidebar"]').first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
  expect(colors.cards.length).toBeGreaterThan(0);
  for (const card of colors.cards) {
    // Cards keep a border as well as their own surface colour.
    expect(card.borderWidth).toBeGreaterThanOrEqual(1);
    expect(card.borderStyle).toBe("solid");
    expect(card.border).not.toBe("rgba(0, 0, 0, 0)");
  }
  return { palette, canvas: colors.canvas, panel: colors.panel, card: colors.cards[0].color,
    foreground: colors.foreground, panelToCanvas: contrastRatio(colors.panel, colors.canvas),
    cardToPanel: contrastRatio(colors.cards[0].color, colors.panel), foregroundToPanel: contrastRatio(colors.foreground, colors.panel) };
}
async function matrix(page: Page, screen: string) {
  // The sign-in page has no brand or Day/Night controls (17 Dec 2026): it follows the device, so only the device's light and dark are captured.
  if (screen === "sign-in") {
    for (const mode of ["light", "dark"] as const) {
      // The theme is applied on load from the device setting, so reload after the emulated change.
      await page.emulateMedia({ colorScheme: mode });
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
      await capture(page, `${screen}-${mode}`);
    }
    await page.emulateMedia({ colorScheme: "light" });
    return;
  }
  for (const brand of ["original", "terracotta"] as const) for (const mode of ["light", "dark"] as const) {
    await theme(page, brand, mode);
    if (screen === "contact-detail") await surfaces(page, `${brand}-${mode}`);
    if (screen === "appearance") {
      // The selected theme tile's outline (the radio itself is unseen) against the pop-up it sits on.
      const colors = await page.locator('[data-testid^="appearance-theme-"]:has([data-state="checked"])').first().evaluate((tile) => {
        let behind: Element | null = tile.parentElement;
        while (behind && getComputedStyle(behind).backgroundColor === "rgba(0, 0, 0, 0)") behind = behind.parentElement;
        return { border: getComputedStyle(tile).borderTopColor, background: getComputedStyle(behind!).backgroundColor };
      });
      const luminance = (color: string) => {
        const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((value) => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const a = luminance(colors.border), b = luminance(colors.background);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      expect(ratio, `${brand}-${mode} selected tile outline contrast`).toBeGreaterThanOrEqual(3);
      radioContrast.push({ palette: `${brand}-${mode}`, ratio });
    }
    await capture(page, `${screen}-${brand}-${mode}`);
  }
}

async function shellMatrix(page: Page) {
  // The collapsed rail shows one icon per section (the earlier menu) or per destination (the unified menu): People lives under Connect there.
  const railSection = unifiedNavOn ? "Connect" : "People";
  await page.setViewportSize({ width: 1280, height: 800 });
  const sidebar = page.locator('[data-slot="sidebar"][data-variant="floating"]');
  const inset = page.locator('[data-slot="sidebar-inset"]');
  const footer = page.locator('[data-sidebar="footer"]');
  const navigation = page.getByRole("navigation", { name: "Ministry navigation" });
  await expect(navigation.locator('[data-sidebar="footer"]')).toHaveCount(0);
  await expect(navigation.getByRole("button", { name: "Account menu" })).toHaveCount(0);
  // The ministry switcher lives in the profile-picture (account) menu, not in the sidebar navigation.
  await expect(navigation.getByRole("button", { name: /^Switch ministry/ })).toHaveCount(0);
  await expect(navigation.locator('[data-workspace-name]')).toHaveCount(0);
  await footer.getByRole("button", { name: "Account menu" }).click();
  const current = page.getByRole("menuitem").filter({ has: page.locator('[data-workspace-name]', { hasText: workspaceName }) });
  await expect(current).toHaveAttribute("href", /\/workspaces\/.+\/crm\/people$/);
  await expect(current).toHaveAttribute("aria-current", "true");
  expect(await current.locator('[data-workspace-name]').evaluate((label) => label.scrollWidth > label.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await page.mouse.move(1000, 0);
  // The sidebar is collapsed from the top bar only (founder, 22 Dec 2026).
  const trigger = page.locator('[data-shell-header] [data-sidebar="trigger"]');
  await expect(footer.locator('[data-sidebar="trigger"]')).toHaveCount(0);
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  // The desktop frame's sheet (founder, 22 Dec 2026).
  await expect(inset).toHaveCSS("border-radius", "20px");
  for (const edge of ["top", "right", "bottom"]) await expect(inset).toHaveCSS(`margin-${edge}`, "10px");
  await expect(inset).toHaveCSS("border-top-width", "0px");
  await expect(trigger).toBeVisible();
  await expect(footer.getByRole("button", { name: /^Switch to/ })).toBeVisible();
  await expect(sidebar.locator("[data-ministry-header]")).toBeVisible();
  await expect(sidebar.locator("[data-ministry-header] [data-ministry-mark]")).not.toBeEmpty();
  // Keyboard access to the relocated brand radio group.
  for (const [name, slug] of [["Original", "original"], ["Terracotta", "terracotta"]] as const) {
    await openAppearance(page);
    await page.getByRole("dialog").getByRole("radiogroup", { name: "Themes" }).getByRole("radio", { name: new RegExp(`^${name}`) }).focus();
    await page.keyboard.press("Space");
    await expect(page.locator("html")).toHaveAttribute("data-brand-theme", slug);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]settings=/);
  }
  for (const brand of ["original", "terracotta"] as const) for (const mode of ["light", "dark"] as const) {
    await theme(page, brand, mode);
    await expect(sidebar.locator("[data-ministry-header]")).toHaveCSS("font-family", /-apple-system|Segoe UI|Roboto/);
    await expect(page.getByRole("heading", { name: /^People/ })).toHaveCSS("font-family", /-apple-system|Segoe UI|Roboto/);
    shellSurfaces.push(await surfaces(page, `${brand}-${mode}`));
    await capture(page, `shell-expanded-${brand}-${mode}`);
    await footer.getByRole("button", { name: "Account menu" }).click();
    await expect(page.locator("[data-account-menu]")).toBeVisible();
    await capture(page, `shell-account-menu-${brand}-${mode}`);
    await page.keyboard.press("Escape");
    await trigger.click();
    await expect(sidebar).toHaveAttribute("data-collapsible", "icon");
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-collapsible", "icon");
    await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
    await expect(page.locator("html")).toHaveAttribute("data-brand-theme", brand);
    // The shell can render before the streamed People page replaces its loading skeleton.
    await expect(page.getByRole("heading", { name: /^People/, level: 1 })).toBeVisible();
    await expect(sidebar.locator("[data-ministry-header] [data-ministry-mark]")).toBeVisible();
    // The rail shows section icons (founder, 4 Dec 2026); People is the People section's icon, its pages open in a flyout.
    await expect(sidebar.getByRole("button", { name: railSection, exact: true })).toBeVisible();
    await expect(footer.getByRole("button", { name: "Account menu" })).toBeVisible();
    await expect(sidebar.getByRole("button", { name: /Switch ministry$/ })).toHaveCount(1);
    if (brand === "terracotta" && mode === "dark") {
      await footer.getByRole("button", { name: "Account menu" }).click();
      await expect(current).toBeVisible();
      await capture(page, "shell-account-switcher-terracotta-dark");
    }
    await page.keyboard.press("Escape");
    await page.mouse.move(1000, 0, { steps: 5 });
    await expect(page.locator('[data-slot="tooltip-content"]')).toHaveCount(0);
    await capture(page, `shell-collapsed-${brand}-${mode}`);
    // A closed section still opens its pages from the collapsed rail's flyout.
    // Expanded, the earlier menu's section header is the folding button; the unified menu's is a link beside a Collapse/Expand chevron. In the rail both are one icon button.
    const folder = unifiedNavOn ? sidebar.getByRole("button", { name: /^(Hide|Show) Connect sections$/ }) : sidebar.getByRole("button", { name: railSection, exact: true });
    await trigger.click();
    await folder.click();
    await expect(sidebar.getByRole("link", { name: "People", exact: true })).toBeHidden();
    await page.keyboard.press("Control+b");
    await sidebar.getByRole("button", { name: railSection, exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "People", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+b");
    await folder.click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(inset).toHaveCSS("margin-top", "0px");
    await expect(inset).toHaveCSS("border-radius", "0px");
    // Phones get the phone menu (founder default, 4 Dec 2026): no sidebar toggle in the top bar; the bottom tabs carry the navigation.
    await expect(page.locator('[data-shell-header] [data-sidebar="trigger"]')).toBeHidden();
    const tabs = page.getByRole("navigation", { name: "Main menu" });
    await expect(tabs).toBeVisible();
    await capture(page, `shell-mobile-${brand}-${mode}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await tabs.getByRole("link", { name: "People", exact: true }).click();
    await expect(page.getByRole("heading", { name: /^People/, level: 1 })).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
  }
  // Flip the footer toggle itself and verify its stored mode survives reload.
  const previous = await page.locator("html").getAttribute("data-theme");
  await footer.getByRole("button", { name: /^Switch to/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", previous === "dark" ? "light" : "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", previous === "dark" ? "light" : "dark");
  await theme(page, "terracotta", "dark");
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test("PR 01b real UI: contacts, consent, themes, workspace isolation and responsive states", async ({ page, browser }) => {
  test.setTimeout(600_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  // Next's dev-only issues badge sits in the bottom-left corner, over the collapsed sidebar's footer trigger, and
  // swallows clicks whenever a dev warning has been logged. It is tooling, not the app (page errors are still asserted).
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal { display: none !important; }";
    document.head.append(style);
  }));
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/sign-in");
  // The sign-in page has no theme controls (17 Dec 2026): it follows the device's colour scheme, so only that is captured here.
  for (const scheme of ["light", "dark"] as const) { await page.emulateMedia({ colorScheme: scheme }); await page.screenshot({ path: `${evidence}/sign-in-${scheme}.png`, fullPage: true }); }
  await page.emulateMedia({ colorScheme: null });
  const marker = Date.now(), ownerEmail = `pr01b-owner-${marker}@example.test`, viewerEmail = `pr01b-viewer-${marker}@example.test`;
  await signIn(page, ownerEmail);
  await startMinistry(page, workspaceName);
  await matrix(page, "workspace");
  await page.goto(`/workspaces/${new URL(page.url()).pathname.split("/")[2]}/crm/people`);
  // The People route compiles on its first visit in the dev server (about 20 s cold), which can exceed the 15 s expectation.
  await expect(page.getByRole("heading", { name: /^People/ })).toBeVisible({ timeout: 60_000 });
  const base = new URL(page.url()).pathname, tenantId = base.split("/")[2], api = `/api/workspaces/${tenantId}/contacts`;
  await matrix(page, "contacts-empty");
  expect((await page.request.get("/api/workspaces/not-a-uuid/contacts")).status()).toBe(400);
  expect((await page.request.get(`${api}?page=-1`)).status()).toBe(400);
  expect((await page.request.post(api, { headers: { origin }, data: { name: "Injected", tenantId } })).status()).toBe(400);
  expect((await page.request.post(api, { headers: { origin: "https://untrusted.example.test" }, data: { name: "Forbidden" } })).status()).toBe(403);
  await page.getByRole("button", { name: "Add person", exact: true }).first().click();
  // The fields are looked for in the form: the list's search behind it is named with the same words (name, email, phone, handle).
  const adding = page.getByRole("dialog");
  await adding.getByLabel("Full name").fill("Synthetic Ada Rivers");
  await adding.getByLabel("Email address").fill(`ada-${marker}@example.test`);
  await adding.getByLabel("Phone", { exact: false }).fill("+49 123 456789");
  await adding.getByLabel("Social handle", { exact: false }).fill("@synthetic-ada");
  await adding.getByLabel("Notes", { exact: false }).fill("Synthetic browser seed for the contacts workflow.");
  await page.route(`**${api}`, (route) => route.request().method() === "POST" ? route.abort("failed") : route.continue());
  await page.getByRole("button", { name: "Save person", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("No answer came back, so this may already be saved.");
  await capture(page, "contact-create-error-terracotta-dark");
  await page.unroute(`**${api}`);
  await page.getByRole("button", { name: "Save person", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Synthetic Ada Rivers", exact: true })).toBeVisible();
  const detail = new URL(page.url()).pathname, contactId = detail.split("/").at(-1)!;
  // Pressed twice around the lost answer: one person.
  const saved = (await (await page.request.get(`${api}?q=${encodeURIComponent(`ada-${marker}@example.test`)}`)).json()) as { rows: unknown[] };
  expect(saved.rows).toHaveLength(1);
  const consentData = { purpose: "marketing", noticeVersion: "notice-v1", channel: "email", status: "granted", source: "Test", evidence: "Test" };
  expect((await page.request.patch(`${api}/${contactId}`, { headers: { origin }, data: { name: "Injected", tenantId } })).status()).toBe(400);
  expect((await page.request.post(`${api}/${contactId}/consents`, { headers: { origin }, data: { ...consentData, tenantId } })).status()).toBe(400);
  expect((await page.request.patch(`/api/workspaces/${tenantId}/appearance`, { headers: { origin }, data: { brandTheme: "terracotta", tenantId } })).status()).toBe(400);
  expect((await page.request.post(`${api}/${contactId}/erase`, { headers: { origin }, data: { confirm: "erase", tenantId } })).status()).toBe(400);
  // Notes are edited inline on the CRM record page (CRM-02); consent lives in its tab.
  await page.getByRole("button", { name: /^Edit Notes: Synthetic browser seed/ }).click();
  await page.getByRole("textbox", { name: "Notes" }).fill("Synthetic note updated through the real UI.");
  await page.getByRole("textbox", { name: "Notes" }).press("Control+Enter");
  await expect(page.getByRole("button", { name: "Edit Notes: Synthetic note updated through the real UI." })).toBeVisible();
  await page.getByRole("tab", { name: "Consent history" }).click();
  await expect(page.getByText("No consent recorded", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Record consent", exact: true }).click();
  await page.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "Granted", exact: true }).click();
  await page.getByLabel("Source", { exact: true }).fill("Synthetic preference form");
  await page.getByLabel("Evidence", { exact: true }).fill("Synthetic browser evidence reference PR01b.");
  await page.getByLabel("Consent date (UTC)", { exact: true }).click();
  const calendar = page.locator('[data-slot="calendar"]');
  await expect(calendar).toBeVisible();
  await capture(page, "consent-calendar-terracotta-dark");
  const selected = calendar.locator('[data-selected-single="true"]');
  await selected.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(calendar).toHaveCount(0);
  const chosenDate = await page.getByLabel("Consent date (UTC)", { exact: true }).getAttribute("data-date-field");
  await page.getByLabel("Time (UTC)", { exact: true }).fill("12:30");
  await capture(page, "consent-dialog-terracotta-dark");
  await page.getByRole("button", { name: "Save consent record", exact: true }).click();
  await expect(page.getByText("Synthetic preference form", { exact: true })).toBeVisible();
  const storedConsent = await (await page.request.get(`${api}/${contactId}`)).json();
  expect(storedConsent.consents[0].occurredAt).toBe(`${chosenDate}T12:30:00.000Z`);
  await page.reload();
  expect((await page.request.post(`${api}/${contactId}/consents`, { headers: { origin }, data: { ...consentData, occurredAt: new Date(Date.now() + 6 * 60_000).toISOString() } })).status()).toBe(400);
  expect((await page.request.post(`${api}/${contactId}/consents`, { headers: { origin }, data: { ...consentData, status: "withdrawn", occurredAt: "2026-10-01T12:00:00Z" } })).status()).toBe(201);
  await page.reload();
  await expect(page.getByText("Marketing preferences").locator("../..")).toContainText("Withdrawn");
  const effective = await (await page.request.get(`${api}/${contactId}`)).json();
  expect(effective.effectiveConsents.find((row: { channel: string }) => row.channel === "email").status).toBe("withdrawn");
  // A historical grant recorded after the withdrawal must not resubscribe.
  expect((await page.request.post(`${api}/${contactId}/consents`, { headers: { origin }, data: { ...consentData, occurredAt: "2026-09-01T12:00:00Z" } })).status()).toBe(201);
  const backdated = await (await page.request.get(`${api}/${contactId}`)).json();
  expect(backdated.consents[0].status).toBe("granted");
  expect(backdated.effectiveConsents.find((row: { channel: string }) => row.channel === "email").status).toBe("withdrawn");
  await page.reload();
  await page.getByRole("tab", { name: "Consent history" }).click();
  await expect(page.getByRole("tabpanel").getByRole("listitem").first().getByText("Did not override withdrawal", { exact: true })).toBeVisible();
  await expect(page.getByText("Marketing preferences").locator("../..")).toContainText("Withdrawn");
  await matrix(page, "contact-detail");
  expect((await page.request.post(api, { headers: { origin }, data: { name: "Duplicate", email: `ADA-${marker}@example.test` } })).status()).toBe(409);
  await page.getByRole("link", { name: "All people", exact: true }).click();
  await expect(page.getByRole("link", { name: "Synthetic Ada Rivers", exact: true })).toBeVisible();
  await matrix(page, "contacts-list");
  await shellMatrix(page);

  await page.getByRole("searchbox", { name: /^Search by name, email/ }).fill("no-such-contact");
  await page.getByRole("searchbox", { name: /^Search by name, email/ }).press("Enter");
  await expect(page.getByRole("heading", { name: "No matching people" })).toBeVisible();
  await capture(page, "contacts-no-results-terracotta-dark");
  await page.getByRole("link", { name: "Reset view" }).click();
  await page.goto(`/workspaces/${tenantId}/appearance`);
  // The person's own choice (Terracotta, from the account menu above) is checked; the ministry theme is still the default, Original.
  const terracottaRadio = page.getByRole("radio", { name: "Terracotta", exact: true });
  await expect(terracottaRadio).toBeEnabled();
  await terracottaRadio.focus();
  await expect(terracottaRadio).toBeChecked();
  // Original and the 12 Harvest Mobile themes, each with its own preview; Day, Night and System beside them.
  await expect(page.getByRole("radiogroup", { name: "Themes" }).getByRole("radio")).toHaveCount(13);
  await expect(page.getByRole("radiogroup", { name: "Color mode" }).getByRole("radio")).toHaveCount(3);
  await expect(page.locator('[data-preview-brand="original"]').first()).toBeVisible();
  await expect(page.locator('[data-preview-brand="terracotta"]').first()).toBeVisible();
  // Only each person's own theme is offered: there is no ministry theme control (founder decision, 13 Dec 2026).
  await expect(page.getByRole("combobox", { name: "Ministry theme" })).toHaveCount(0);
  expect((await page.request.patch(`/api/workspaces/${tenantId}/appearance`, { headers: { origin }, data: { brandTheme: "studio" } })).status()).toBe(400);
  expect((await page.request.patch(`/api/workspaces/${tenantId}/appearance`, { headers: { origin }, data: { brandTheme: "terracotta" } })).status()).toBe(200);
  await page.getByTestId("appearance-theme-original").click();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "original");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "original");
  await expect(page.locator("html")).toHaveAttribute("data-workspace-theme", "terracotta");
  // With no choice of their own on this browser, a person gets the ministry's stored theme.
  await page.evaluate(() => localStorage.removeItem("harvest-brand-theme"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", "terracotta");
  await matrix(page, "appearance");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Account menu" }).click();
  await capture(page, "account-menu-terracotta-dark");
  await page.keyboard.press("Escape");
  // The server sends the tenant default in the blocking head script, independent of hydration.
  const html = await (await page.request.get(base)).text();
  expect(html).toContain('w="terracotta"');
  await page.goto(`${base}/${randomUUID()}`);
  await expect(page.getByRole("heading", { name: "Person not found" })).toBeVisible();
  await capture(page, "contact-not-found-terracotta-dark");
  // A second verified account exercises reader permissions and its own isolated workspace.
  const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  const viewer = await viewerContext.newPage();
  viewer.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(viewer, viewerEmail);
  expect((await page.request.put(`/api/workspaces/${tenantId}/members`, { headers: { origin }, data: { email: viewerEmail, role: "viewer" } })).status()).toBe(200);
  expect((await page.request.put(`/api/workspaces/${tenantId}/members`, { headers: { origin }, data: { email: viewerEmail, role: "collaborator", grants: { crm: "view" } } })).status()).toBe(200);
  await viewer.goto(base);
  await expect(viewer.getByText("You have view-only access.", { exact: false }).filter({ visible: true })).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Add person", exact: true })).toHaveCount(0);
  expect((await viewer.request.post(api, { headers: { origin }, data: { name: "Forbidden" } })).status()).toBe(403);
  expect((await viewer.request.patch(`${api}/${contactId}`, { headers: { origin }, data: { name: "Forbidden", version: 1 } })).status()).toBe(403);
  expect((await viewer.request.post(`${api}/${contactId}/consents`, { headers: { origin }, data: { purpose: "marketing", noticeVersion: "notice-v1", channel: "email", status: "granted", source: "Test", evidence: "Test" } })).status()).toBe(403);
  expect((await viewer.request.patch(`/api/workspaces/${tenantId}/appearance`, { headers: { origin }, data: { brandTheme: "original" } })).status()).toBe(403);
  expect((await viewer.request.post(`${api}/${contactId}/erase`, { headers: { origin }, data: { confirm: "erase" } })).status()).toBe(403);
  await capture(viewer, "contacts-viewer-terracotta-light");
  await startMinistry(viewer, "PR 01b isolated browser seed");
  const otherWorkspaces = await (await viewer.request.get("/api/workspaces")).json();
  const other = otherWorkspaces.find((workspace: { name: string }) => workspace.name === "PR 01b isolated browser seed");
  await expect.poll(() => viewer.getByText("PR 01b isolated browser seed", { exact: true }).count()).toBeGreaterThanOrEqual(1); // the header names the ministry too
  expect(other).toBeTruthy();
  const foreignApi = `/api/workspaces/${other.tenantId}/contacts`;
  expect((await page.request.get(foreignApi)).status()).toBe(403);
  expect((await page.request.get(`${foreignApi}/${contactId}`)).status()).toBe(403);
  expect((await page.request.post(foreignApi, { headers: { origin }, data: { name: "Forbidden" } })).status()).toBe(403);
  expect((await page.request.patch(`${foreignApi}/${contactId}`, { headers: { origin }, data: { name: "Forbidden", version: 1 } })).status()).toBe(403);
  expect((await page.request.post(`${foreignApi}/${contactId}/consents`, { headers: { origin }, data: consentData })).status()).toBe(403);
  expect((await page.request.post(`${foreignApi}/${contactId}/erase`, { headers: { origin }, data: { confirm: "erase" } })).status()).toBe(403);
  expect((await page.request.patch(`/api/workspaces/${other.tenantId}/appearance`, { headers: { origin }, data: { brandTheme: "terracotta" } })).status()).toBe(403);
  expect((await viewer.request.get(`/api/workspaces/${other.tenantId}/contacts/${contactId}`)).status()).toBe(404);
  await page.goto(`/workspaces/${other.tenantId}/contacts`);
  await expect(page.getByRole("heading", { name: "Ministry access denied" })).toBeVisible();
  await capture(page, "contacts-unauthorized-original-dark");
  await viewerContext.close();
  await page.goto(detail);
  for (const brand of ["original", "terracotta"] as const) for (const mode of ["light", "dark"] as const) {
    // The brand and mode controls sit in the desktop sidebar footer; phones get the phone menu (founder default, 4 Dec 2026), so pick them wide.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await theme(page, brand, mode);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await capture(page, `contact-detail-mobile-${brand}-${mode}`);
    // A record is a full-screen phone page (founder default phone menu, 4 Dec 2026): a 44px back button, no sidebar toggle and no bottom tabs.
    const back = page.locator("[data-shell-header] [data-phone-back]");
    await expect(back).toBeVisible();
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('[data-shell-header] [data-sidebar="trigger"]')).toBeHidden();
    await page.goto(base);
    await expect(page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "People", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: /^People/ })).toBeVisible();
    await capture(page, `contacts-list-mobile-${brand}-${mode}`);
    await page.getByRole("link", { name: /^Synthetic Ada Rivers/ }).click();
    await expect(page.getByRole("heading", { name: "Synthetic Ada Rivers", exact: true })).toBeVisible();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Real 21-contact pagination: the existing contact plus twenty persisted records.
  for (let index = 0; index < 20; index++) expect((await page.request.post(api, { headers: { origin }, data: { name: `Synthetic page ${String(index).padStart(2, "0")}` } })).status()).toBe(201);
  await page.goto(base);
  await expect(page.getByRole("row")).toHaveCount(21);
  await expect(page.getByRole("link", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Go to next page" }).click();
  await expect(page.getByRole("row")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Page 2", exact: true })).toHaveAttribute("aria-current", "page");
  await capture(page, "contacts-pagination-terracotta-dark");
  await page.getByRole("link", { name: "Go to previous page" }).click();
  await expect(page.getByRole("row")).toHaveCount(21);
  await expect(page.getByRole("link", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto(detail);
  await page.getByRole("button", { name: "Erase contact", exact: true }).click();
  await expect(page.getByText("Messages stay on the social platform.", { exact: false })).toBeVisible();
  await capture(page, "contact-erasure-dialog-terracotta-dark");
  await page.screenshot({ path: "audit-shots/contact-erasure-dialog.png" });
  await page.getByRole("button", { name: "Erase personal data", exact: true }).click();
  await expect(page).toHaveURL(`${origin}${base}`);
  await expect(page.getByRole("heading", { name: /^People/, level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Synthetic Ada Rivers", exact: true })).toHaveCount(0);
  expect((await page.request.get(`${api}/${contactId}`)).status()).toBe(404);
  await capture(page, "contacts-after-erasure-terracotta-dark");
  await page.getByRole("button", { name: "Account menu" }).click();
  await writeFile(`${evidence}/contrast-results.json`, `${JSON.stringify({ unselectedRadio: radioContrast, shellSurfaces }, null, 2)}\n`);
  await writeFile(`${evidence}/axe-results.json`, `${JSON.stringify(accessibility, null, 2)}\n`);
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto(detail); await expect(page).toHaveURL(/\/sign-in(\?back=[^#]*)?$/);
  expect((await page.request.get(api)).status()).toBe(401);
  expect(pageErrors).toEqual([]);
});
