import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { addMember } from "./helpers/follow-up";

// The phone dock of the founder's navigation reference (19 Dec 2026): Home, Inbox, People, the last-used tool's button that opens the app grid inside the dock, and a
// separate round +. Synthetic data only. Screenshots go to UNIFIED_NAV_SHOTS (default test-results/unified-nav), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", hasTouch: true });
const dir = `${process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav"}/r1`;
const headers = { origin };
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}
async function checks(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode); await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png` });
  }
  await scheme(page, "light");
}
const dock = (page: Page) => page.locator("[data-app-dock]");

async function phoneToolsOpen(page: Page) {
  await dock(page).getByRole("button", { name: "Open applications" }).click(); await expect(page.locator("[data-app-grid]")).toBeVisible();
  // The page behind the grid is dimmed like the sheets: #000 at 60% with a 3px blur.
  const shade = await page.locator("[data-app-shade]").evaluate((node) => { const css = getComputedStyle(node); return { background: css.backgroundColor, filter: css.backdropFilter }; });
  expect(shade).toEqual({ background: "rgba(0, 0, 0, 0.6)", filter: "blur(3px)" });
}

test("ministry dock: Home, Inbox, People, the tools button and the +; the grid, Edit pins to Home, the last tool is remembered", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.goto(`${root}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(dock(page)).toBeVisible();
  await expect(dock(page).getByRole("link")).toHaveText(["", "", ""]);
  await expect(dock(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  for (const name of ["Home", "Inbox", "People"]) await expect(dock(page).getByRole("link", { name })).toBeVisible();
  const targets = await dock(page).locator("a, button").evaluateAll((nodes) => nodes.map((n) => { const b = n.getBoundingClientRect(); return [b.width, b.height]; }));
  for (const [w, h] of targets) { expect(w).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
  // The app-grid button is the big one (founder, 26 Dec 2026): at least 48px high and wider than a tab.
  const tools = (await dock(page).getByRole("button", { name: "Open applications" }).boundingBox())!;
  expect(tools.height).toBeGreaterThanOrEqual(48);
  expect(tools.width).toBeGreaterThan(targets[0]![0]! * 1.2);
  await checks(page, "dock");

  // The grid opens inside the dock, lists the tools this person can open, and a tool opens its real screen.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await expect(page.locator("[data-app-grid]")).toBeVisible();
  // The founder's twelve tiles in the founder's order (30 Dec 2026), each a flat square in its own colour with a white glyph.
  const names = await page.locator("[data-app-grid] [data-app-label]").allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual(["Workspace", "Finances", "Social", "Newsletter", "Forms", "Products", "Events", "Docs", "Files", "Public", "Reports", "Browser"]);
  // "Soft tinted" (31 December 2026): a very light tile of the module's colour behind a deeper glyph, nothing else, in light and dark.
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    const tiles = await page.locator("[data-app-grid] [data-app-icon]").evaluateAll((nodes) => nodes.map((node) => {
      const css = getComputedStyle(node), probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const paint = (value: string) => { probe.fillStyle = value; probe.fillRect(0, 0, 1, 1); const [r, g, b] = probe.getImageData(0, 0, 1, 1).data; const l = [r, g, b].map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!; };
      const tile = paint(css.backgroundColor), glyph = paint(css.color);
      return { id: node.getAttribute("data-app-icon"), tile, contrast: (Math.max(tile, glyph) + 0.05) / (Math.min(tile, glyph) + 0.05), extra: [css.boxShadow, css.backgroundImage, css.borderTopWidth].join(" ") };
    }));
    expect(tiles).toHaveLength(12);
    for (const tile of tiles) {
      expect(tile.contrast, `${tile.id} ${mode}`).toBeGreaterThanOrEqual(3);
      expect(tile.extra, `${tile.id} ${mode}`).toBe("none none 0px");
      if (mode === "light") expect(tile.tile, `${tile.id} is a light tint`).toBeGreaterThan(0.8); else expect(tile.tile, `${tile.id} is a dark tint`).toBeLessThan(0.1);
    }
  }
  await scheme(page, "light");
  // The drawer is the width of the screen, with the same small margin on both sides, above the bar as it was.
  const drawer = (await page.locator("[data-app-drawer]").boundingBox())!, bar = (await page.locator("[data-app-dock-panel]").boundingBox())!;
  expect([Math.round(drawer.x), Math.round(390 - drawer.x - drawer.width)]).toEqual([8, 8]);
  expect(Math.round(bar.height)).toBeLessThanOrEqual(60);
  expect(drawer.y + drawer.height).toBeLessThanOrEqual(bar.y);
  for (const box of await page.locator("[data-app-grid] a").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
  // The open grid is modal: the page behind is inert, focus is inside the dock, Escape closes it and focus returns to the tools button.
  expect(await page.evaluate(() => document.querySelector("#main-content")?.closest("[inert]") !== null)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.closest("[data-app-dock]") !== null)).toBe(true);
  await checks(page, "grid-open");
  // On the narrowest phone the larger grid fits without scrolling and nothing goes sideways.
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.locator("[data-app-grid]").evaluate((grid) => grid.scrollHeight - grid.clientHeight)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await page.locator("[data-app-grid] a > span").first().boundingBox())!.width).toBeGreaterThanOrEqual(52);
  await page.setViewportSize({ width: 390, height: 844 });

  // Edit pins and unpins Home favorites (saved in the person's Home layout), and Done leaves Edit.
  await page.locator("[data-app-edit]").click();
  await expect(page.locator("[data-app-grid] button[aria-pressed]").first()).toBeVisible();
  const docs = page.locator("[data-app-grid]").getByRole("button", { name: /^Docs, / });
  await expect(docs).toHaveAttribute("aria-pressed", "false");
  const saved = page.waitForResponse((r) => r.url().includes("/home-layout/favorites") && r.request().method() === "PUT");
  await docs.click();
  expect((await saved).ok()).toBe(true);
  await expect(docs).toHaveAttribute("aria-pressed", "true");
  await checks(page, "grid-edit");
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const layout = await (await page.request.get(`/api/workspaces/${tenant}/home-layout`)).json();
  expect(layout.favorites).toContain("docs");

  // Opening a tool remembers it: the fourth button shows its icon, and Escape closes the grid.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.locator("[data-app-grid]").getByRole("link", { name: "Workspace" }).click();
  await expect(page).toHaveURL(/\/campaigns$/);
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  // The tile's other tools are one tap away, under the header's title.
  await page.locator("button[data-phone-identity]").click();
  const picker = page.locator("[data-phone-page-sheet]");
  await expect(picker.getByRole("link")).toHaveText(["Projects", "Tasks", "Calendar"]);
  await expect(picker.getByRole("heading", { name: "Workspace" })).toBeVisible();
  await checks(page, "workspace-picker");
  await picker.getByRole("link", { name: "Tasks" }).click();
  await expect(page).toHaveURL(/\/crm\/tasks/);
  await expect(dock(page).getByRole("button", { name: "Open applications" })).toBeVisible();
  await page.goto(`${root}/home`);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("hv:tool:")).length)).toBeGreaterThan(0);
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await expect(dock(page).getByRole("button", { name: "Open applications" })).toBeFocused();
  expect(await page.evaluate(() => document.querySelector("#main-content")?.closest("[inert]") === null)).toBe(true);

  // Every phone, 320 px upwards: the drawer is the screen's width and four tiles wide; with text at twice the size it takes three, its heading is not cut,
  // no name is broken inside a word or runs into another, and every row is there whole.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  const measure = () => page.locator("[data-app-drawer]").evaluate((drawer) => {
    const box = drawer.getBoundingClientRect(), heading = drawer.querySelector("[data-sheet-grip] span")!.getBoundingClientRect();
    const labels = [...drawer.querySelectorAll("[data-app-label]")].map((node) => { const range = document.createRange(); range.selectNodeContents(node); const text = range.getBoundingClientRect(); return { lines: range.getClientRects().length, l: text.left, r: text.right, t: text.top, b: text.bottom }; });
    const tops = [...drawer.querySelectorAll("[data-app-icon]")].map((node) => Math.round(node.getBoundingClientRect().top));
    return { left: Math.round(box.left), right: Math.round(window.innerWidth - box.right), columns: tops.filter((top) => top === tops[0]).length, headingTop: heading.top,
      hidden: (() => { const grid = drawer.querySelector<HTMLElement>("[data-app-grid]")!; return Math.max(0, grid.scrollHeight - grid.clientHeight); })(),
      broken: labels.filter((label) => label.lines > 1).length, overlaps: labels.filter((a, i) => labels.slice(i + 1).some((o) => a.l < o.r - 0.5 && o.l < a.r - 0.5 && a.t < o.b - 0.5 && o.t < a.b - 0.5)).length };
  });
  for (const width of [320, 360, 390, 430]) for (const size of ["100%", "200%"]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 780 });
    const style = await page.addStyleTag({ content: `html { font-size: ${size} !important; }` });
    await expect.poll(async () => (await measure()).columns, { message: `${width} ${size}` }).toBe(size === "100%" ? 4 : 3);
    const seen = await measure();
    expect([seen.left, seen.right], `${width} ${size} margins`).toEqual([8, 8]);
    expect(seen.headingTop, `${width} ${size} heading`).toBeGreaterThanOrEqual(0);
    expect([seen.broken, seen.overlaps], `${width} ${size} names`).toEqual([0, 0]);
    expect(seen.hidden, `${width} ${size} rows`).toBe(0);
    // The chosen button of the bar keeps its two marks inside its pill.
    const marks = await page.locator("[data-app-tools]").evaluate((button) => { const pill = button.getBoundingClientRect(); return [...button.querySelectorAll("svg")].map((svg) => { const b = svg.getBoundingClientRect(); return Math.min(b.left - pill.left, pill.right - b.right, b.top - pill.top, pill.bottom - b.bottom); }); });
    expect(Math.min(...marks), `${width} ${size} bar marks`).toBeGreaterThanOrEqual(6);
    await page.screenshot({ path: `${dir}/drawer-${width}-${size.replace("%", "")}.png` });
    await style.evaluate((node) => (node as HTMLElement).remove());
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);

  // A swipe down closes the drawer; a short one lets it spring back.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  const cdp = await page.context().newCDPSession(page);
  const drag = async (distance: number, ms: number) => {
    await expect.poll(() => page.locator("[data-app-drawer]").evaluate((node) => node.getAnimations().filter((animation) => animation.playState === "running").length)).toBe(0);
    const box = (await page.locator("[data-app-drawer]").boundingBox())!, x = box.x + box.width / 2, y = box.y + 20;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 10; step++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + (distance * step) / 10 }] }); await page.waitForTimeout(ms / 10); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await drag(30, 600);
  await expect(page.locator("[data-app-grid]")).toBeVisible();
  await drag(300, 200);
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);

  // Tapping the shade closes the grid and does not reach the page underneath.
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await page.mouse.click(195, 60);
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${root}/home`));

  await expect(page.getByRole("button", { name: "Create" })).toBeVisible();

  // A member can create (the + is there); the exact kinds per role are in tests/unit/phone-create-roles.test.ts.
  const member = await addMember(page, browser, "member", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await member.page.goto(`${root}/home`);
  await expect(member.page.getByRole("button", { name: "Create" })).toBeVisible();
  await member.context.close();

  // A viewer sees only what a viewer can open (no Finance, Newsletter or Forms), never a dead link, and no + (a viewer creates nothing).
  const viewer = await addMember(page, browser, "viewer", `/api/workspaces/${tenant}`, { width: 390, height: 844 });
  await viewer.page.goto(`${root}/home`);
  await expect(viewer.page.locator("[data-hydrated=true]")).toBeVisible();
  await phoneToolsOpen(viewer.page);
  const viewerApps = (await viewer.page.locator("[data-app-grid] [data-app-label]").allInnerTexts()).map((n) => n.trim());
  for (const name of ["Finances", "Newsletter", "Forms"]) expect(viewerApps).not.toContain(name);
  for (const href of await viewer.page.locator("[data-app-grid] a").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")))) expect(href).toMatch(new RegExp(`^${root}/`));
  await expect(viewer.page.getByRole("button", { name: "Create" })).toHaveCount(0);
  await viewer.context.close();
});

test("personal dock: Home, Discover, Connect, the grid of tools", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true); // finishes the first-run setup
  await page.goto("/account/welcome");
  await expect(dock(page)).toBeVisible();
  await expect(dock(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(dock(page).getByRole("link", { name: "Discover" })).toBeVisible();
  await expect(dock(page).getByRole("link", { name: "Connect" })).toHaveAttribute("href", "/account/connect"); // the person's chats
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  expect((await page.locator("[data-app-grid] li").allInnerTexts()).map((n) => n.trim())).toEqual(expect.arrayContaining(["Bible", "Library", "Notes", "Events", "Saved", "Directory", "Communities", "Calendar"]));
  await expect(page.locator("[data-app-grid]").getByRole("link", { name: "Serving", exact: true })).toHaveCount(0);
  await expect(page.locator("[data-app-grid]").getByRole("link", { name: "Bible" })).toHaveAttribute("href", "/bible");
  await checks(page, "personal-grid");
  // Edit pins to the person's own profile: the choice survives a reload.
  await page.locator("[data-app-edit]").click();
  const notes = page.locator("[data-app-grid]").getByRole("button", { name: /^Notes, / });
  const was = await notes.getAttribute("aria-pressed");
  const saved = page.waitForResponse((r) => r.url().includes("/api/account/home-prefs") && r.request().method() === "PUT");
  await notes.click();
  expect((await saved).ok()).toBe(true);
  const prefs = await (await page.request.get("/api/account/home-prefs")).json();
  expect(prefs.favorites.includes("notes")).toBe(was !== "true");
});

test("Home favorites wear the drawer's soft tile, and no drawer glyph is heavier than the rest", async ({ page }) => {
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  // The tile's glyph colour and fill: a soft tile is never the solid module colour under a white glyph.
  const soft = async (name: string) => {
    for (const mode of ["light", "dark"] as const) {
      await scheme(page, mode);
      const tiles = await page.locator("[data-home-favorite] > span:first-child").evaluateAll((nodes) => nodes.map((n) => ({ soft: n.classList.contains("hv-soft-tile"), shadow: getComputedStyle(n).boxShadow, glyph: getComputedStyle(n).color })));
      expect(tiles.length, `${name} has favorites`).toBeGreaterThan(0);
      for (const tile of tiles) expect(tile, `${name} ${mode}`).toMatchObject({ soft: true, shadow: "none" });
      for (const tile of tiles) expect(tile.glyph, `${name} ${mode}`).not.toBe("rgb(255, 255, 255)");
    }
    await scheme(page, "light");
  };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-home-favorite]").first()).toBeVisible();
  await soft("ministry Home");
  // A ministry has one Events icon: the favorite wears the drawer tile's drawing.
  await page.locator("[data-home-customize]").click();
  const kept = page.waitForResponse((r) => r.url().includes("/home-layout") && r.request().method() === "PUT");
  await page.locator('[data-home-customize-app="events"]').click();
  expect((await kept).ok()).toBe(true);
  await page.keyboard.press("Escape");
  const eventsFavorite = await page.locator('[data-home-favorite="events"] svg').innerHTML();
  // Favorites stand at equal distances, whatever their names' lengths, and no name runs into the next.
  const row = () => page.locator("[data-home-favorite]").evaluateAll((links) => {
    const tiles = links.map((link) => { const b = link.firstElementChild!.getBoundingClientRect(); return b.x + b.width / 2; });
    const names = links.map((link) => { const range = document.createRange(); range.selectNodeContents(link.lastElementChild!); return range.getBoundingClientRect(); });
    return { steps: [...new Set(tiles.slice(1).map((x, i) => Math.round(x - tiles[i]!)))], touching: names.slice(1).filter((name, i) => name.left < names[i]!.right + 2).length };
  });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const seen = await row();
    expect([seen.steps.length, seen.touching], `${width} favorites`).toEqual([1, 0]);
  }
  await dock(page).getByRole("button", { name: "Open applications" }).click();
  await expect(page.locator("[data-app-drawer][data-expanded]")).toBeVisible();
  // A drawing made of a filled outline takes no second line on top of it: every shape ends up at the shell's 1.75.
  const weights = await page.locator("[data-app-icon] svg > *").evaluateAll((nodes) => nodes.map((n) => {
    const css = getComputedStyle(n), line = css.stroke === "none" ? 0 : parseFloat(css.strokeWidth);
    // A filled outline is itself drawn 1.5 wide.
    return { tile: n.closest("[data-app-icon]")!.getAttribute("data-app-icon"), weight: line + (css.fill === "none" ? 0 : 1.5) };
  }));
  expect(weights.length).toBeGreaterThan(20);
  expect(weights.filter((shape) => Math.abs(shape.weight - 1.75) > 0.01)).toEqual([]);
  expect(await page.locator('[data-app-icon="events"] svg').innerHTML()).toBe(eventsFavorite);
  // Four equal columns with every tile centered in its own, and air between a name and the tile under it.
  await expect.poll(() => page.locator("[data-app-drawer]").evaluate((node) => node.getAnimations().length)).toBe(0);
  const grid = await page.locator("[data-app-grid]").evaluate((list) => {
    const cells = [...list.querySelectorAll("li")].map((li) => { const tile = li.querySelector("[data-app-icon]")!.getBoundingClientRect(), own = li.getBoundingClientRect(), label = li.querySelector("[data-app-label]")!.getBoundingClientRect(); return { off: Math.abs(tile.x + tile.width / 2 - own.x - own.width / 2), x: Math.round(tile.x), top: tile.top, bottom: label.bottom, width: Math.round(own.width) }; });
    const rows = [...new Set(cells.map((cell) => Math.round(cell.top)))];
    return { columns: new Set(cells.map((cell) => cell.x)).size, widths: new Set(cells.map((cell) => cell.width)).size, off: Math.max(...cells.map((cell) => cell.off)),
      gap: Math.min(...rows.slice(1).map((top, i) => top - Math.max(...cells.filter((cell) => Math.round(cell.top) === rows[i]).map((cell) => cell.bottom)))) };
  });
  expect(grid.off).toBeLessThan(0.6);
  expect([grid.columns, grid.widths]).toEqual([4, 1]);
  expect(grid.gap).toBeGreaterThanOrEqual(15.5);

  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.goto("/account/welcome");
  await expect(page.locator("[data-home-favorite]").first()).toBeVisible();
  await soft("personal Home");
});

test("no hard outlines: a touch opens the drawer without a ring, the keyboard gets one, and the panel, bar and + have no line", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const tools = page.getByRole("button", { name: "Open applications" });
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await tools.tap();
  await expect(page.locator("[data-app-drawer][data-expanded]")).toBeVisible();
  // Nothing in the drawer is ringed or outlined, the open app's tile included: it is marked by a stronger tint of its own colour.
  const lines = () => page.locator("[data-app-drawer]").evaluate((drawer) => [...drawer.querySelectorAll("*")].filter((node) => node.matches(":focus-visible") || (getComputedStyle(node).outlineStyle !== "none" && parseFloat(getComputedStyle(node).outlineWidth) > 0)).map((node) => node.outerHTML.slice(0, 80)));
  expect(await lines()).toEqual([]);
  expect(await page.locator("[data-app-drawer]").evaluate((drawer) => drawer.contains(document.activeElement))).toBe(true);
  await expect(page.locator("[data-phone-dock-fade]")).toBeHidden();
  // Light: no visible line around the drawer, the bar or the +, and the one shared soft shadow.
  for (const part of ["[data-app-drawer]", "[data-app-dock-panel]", "[data-phone-create]"]) {
    const look = await page.locator(part).evaluate((node) => { const css = getComputedStyle(node), probe = node.appendChild(document.createElement("i")); probe.style.boxShadow = "var(--shadow-soft)"; const soft = getComputedStyle(probe).boxShadow; probe.remove(); return { line: css.borderTopColor, soft: css.boxShadow.includes(soft) }; });
    expect(look, part).toEqual({ line: "rgba(0, 0, 0, 0)", soft: true });
  }
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await tools.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-app-edit]")).toBeFocused();
  expect(await page.locator("[data-app-edit]").evaluate((node) => [node.matches(":focus-visible"), parseFloat(getComputedStyle(node).borderTopLeftRadius) >= 12])).toEqual([true, true]);
});
