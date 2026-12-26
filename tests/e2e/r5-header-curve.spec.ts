import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { BRAND_THEMES } from "../../src/lib/theme-registry";

// Every phone header ends in a curve (founder, 22 Dec 2026): no line under it, and the header draws the two rounded top corners of the content below.
// Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the curved header ships with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function mode(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((next) => { const root = document.documentElement; root.dataset.theme = next; root.classList.toggle("dark", next === "dark"); }, value);
  await settleForAxe(page);
  // Colour transitions finish before a picture is taken.
  await page.waitForTimeout(400);
}
/** The first visible curved header: its bottom line, the corner strip under it, and whether anything sticks out sideways. */
const header = (page: Page) => page.evaluate(() => {
  const found = [...document.querySelectorAll<HTMLElement>(".phone-header-curve")].find((el) => el.getClientRects().length > 0);
  if (!found) return null;
  const after = getComputedStyle(found, "::after");
  // On a list the curve is the search band's, not the title header's.
  const head = [...document.querySelectorAll<HTMLElement>("[data-phone-list-head]")].find((el) => el.getClientRects().length > 0);
  const band = head !== undefined && getComputedStyle(head, "::before").maskImage.includes("radial-gradient") && after.content === "none";
  // Room above the curve: from the lowest control of the header (or of the list's search band) to where the curve starts.
  const lowest = Math.max(...[...found.querySelectorAll<HTMLElement>("button, a, input")].filter((el) => el.getClientRects().length > 0).map((el) => el.getBoundingClientRect().bottom));
  const listed = document.querySelector('[data-phone-list-head] [data-phone-slot="lead"]') !== null;
  return { room: listed ? 99 : Math.round(found.getBoundingClientRect().bottom - lowest), line: getComputedStyle(found).borderBottomWidth, strip: band || (after.content !== "none" && after.height === "20px" && after.backgroundImage.includes("radial-gradient")),
    sideways: document.documentElement.scrollWidth > window.innerWidth };
});

test("Header curve: every phone header has no line and a rounded top under it", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const contacts = [];
  for (const name of ["Daniel Grant", "Ruth Lane", "Maria Santos", "Peter Cole", "Anna Reed", "John Ellis", "Grace Hall", "Mark Stone", "Lydia Fox", "Sam Carter", "Joy Bell", "Noah West"]) contacts.push((await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name } })).json()).id as string);
  const screens: [string, string, boolean][] = [
    ["home", `${root}/home`, true], ["people", `${root}/crm/people`, true], ["record", `${root}/crm/people/${contacts[0]}`, true], ["settings", `${root}/settings`, true],
    ["tasks", `${root}/crm/tasks`, false], ["events", `${root}/events`, false], ["docs", `${root}/docs`, false], ["files", `${root}/files`, false], ["communities", `${root}/communities`, false],
    ["my-home", "/account/welcome", true], ["connect", "/account/connect", true], ["notes", "/account/notes", false], ["prayer", "/account/prayer", false],
    ["my-communities", "/account/communities", true], ["preferences", "/account/preferences", false], ["bible", "/bible", true],
  ];
  const failures: string[] = [];
  const consoleErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error" && /hydrat|did not match|uncaught/i.test(message.text())) consoleErrors.push(message.text().slice(0, 400)); });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [name, url, picture] of screens) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await settleForAxe(page);
      const state = await header(page);
      if (!state || state.line !== "0px" || !state.strip || state.sideways || state.room < 8) failures.push(`${name} ${width}: ${JSON.stringify(state)}`);
      if (width === 390 && picture) for (const value of ["light", "dark"] as const) { await mode(page, value); await page.screenshot({ path: `${dir}/curve-${name}-390-${value}.png`, caret: "initial" }); }
    }
  }
  // Every palette, Day and Night: the header's colour can be told from the content's.
  await page.goto(`${root}/home`);
  await page.locator(".phone-header-curve").first().waitFor();
  for (const brand of BRAND_THEMES) for (const value of ["light", "dark"] as const) {
    const ratio = await page.evaluate(([theme, next]) => {
      const html = document.documentElement; html.dataset.brandTheme = theme; html.dataset.theme = next; html.classList.toggle("dark", next === "dark");
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const lum = (colour: string) => {
        canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      let el: HTMLElement | null = document.querySelector("#main-content"), under = "rgba(0, 0, 0, 0)";
      while (el && under === "rgba(0, 0, 0, 0)") { under = getComputedStyle(el).backgroundColor; el = el.parentElement; }
      const [high, low] = [lum(getComputedStyle(document.querySelector(".phone-header-curve")!).backgroundColor), lum(under)].sort((x, y) => y - x);
      return (high + 0.05) / (low + 0.05);
    }, [brand, value] as const);
    if (ratio < 1.04) failures.push(`${brand} ${value}: header and content too close (${ratio.toFixed(3)})`);
  }
  // A community's own pages: the home and a long list, with the header staying while it scrolls.
  const slug = `curve-${randomUUID().slice(0, 8)}`;
  const community = await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`/api/workspaces/${tenant}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`/api/workspaces/${tenant}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 640 });
  for (const path of ["home", "forum"]) {
    const response = await page.goto(`/communities/${slug}/${path}`);
    expect(response?.ok(), path).toBe(true);
    await page.locator(".phone-header-curve:visible").first().waitFor();
    const state = await header(page);
    if (!state || !state.strip || state.line !== "0px" || state.sideways) failures.push(`community ${path}: ${JSON.stringify(state)}`);
    const moved = await page.evaluate(async () => {
      const top = [...document.querySelectorAll<HTMLElement>(".phone-header-curve")].find((el) => el.getClientRects().length > 0)!;
      const filler = document.createElement("div"); filler.style.height = "1600px"; document.querySelector("#community-main")!.appendChild(filler);
      window.scrollTo(0, 600);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return window.scrollY < 100 ? "did not scroll" : String(Math.round(top.getBoundingClientRect().top));
    });
    if (moved !== "0") failures.push(`community ${path}: header at ${moved} after scrolling`);
  }
  // Scrolled: every header that is not the Bible reader's stays put, on the shells that scroll the page and on the one that scrolls its own area.
  await page.setViewportSize({ width: 390, height: 640 });
  for (const url of [`${root}/crm/people`, `${root}/settings`, "/account/welcome", "/account/connect", "/account/prayer", "/account/preferences", "/bible/books", "/account/communities"]) {
    await page.goto(url);
    await page.locator(".phone-header-curve:visible").first().waitFor();
    await page.waitForLoadState("networkidle");
    const moved = await page.evaluate(async () => {
      const header = [...document.querySelectorAll<HTMLElement>(".phone-header-curve")].find((el) => el.getClientRects().length > 0)!;
      const search = document.querySelector<HTMLElement>('[data-phone-list-head] [data-phone-slot="lead"]');
      const filler = document.createElement("div"); filler.style.height = "900px";
      (document.querySelector("[data-phone-list-head]") ?? document.querySelector("#main-content [data-shell-content]") ?? document.querySelector("#main-content")!).appendChild(filler);
      // Connect's Chats / Communities row sits above the search and scrolls away, so the search rises by that row and then stays.
      const views = [...document.querySelectorAll<HTMLElement>("[data-phone-views]")].find((el) => el.getClientRects().length > 0);
      const row = views ? Math.round(views.getBoundingClientRect().height - 16) : 0;
      const before = [header.getBoundingClientRect().top, (search?.getBoundingClientRect().top ?? 0) - row];
      window.scrollTo(0, 300); document.querySelector("#main-content")!.scrollTo(0, 300);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (window.scrollY + document.querySelector("#main-content")!.scrollTop < 100) return ["did not scroll"];
      return [header.getBoundingClientRect().top - before[0], search ? search.getBoundingClientRect().top - before[1] : 0].map(Math.round);
    });
    if (moved.some((delta) => delta !== 0)) failures.push(`${url}: header/search moved ${moved.join("/")} on scroll`);
    if (url.endsWith("/crm/people")) for (const value of ["light", "dark"] as const) { await mode(page, value); await page.screenshot({ path: `${dir}/curve-people-scrolled-390-${value}.png`, caret: "initial" }); }
  }
  // Keyboard: walking back up a list never puts the focused row behind the pinned search.
  await page.goto(`${root}/crm/people`);
  await page.locator("[data-phone-rows] a").first().waitFor();
  await page.locator("[data-phone-rows] a").last().focus();
  const hidden: number[] = [];
  for (let step = 0; step < 30; step++) {
    await page.keyboard.press("Shift+Tab");
    const top = await page.evaluate(() => {
      const row = document.activeElement?.closest("[data-phone-rows] li");
      if (!row) return null;
      const search = document.querySelector('[data-phone-list-head] [data-phone-slot="lead"]')!.getBoundingClientRect();
      return Math.round(row.getBoundingClientRect().top - search.bottom);
    });
    if (top !== null && top < 0) hidden.push(top);
  }
  if (hidden.length) failures.push(`people: focused rows behind the search ${hidden.join(",")}`);
  expect(consoleErrors).toEqual([]);
  expect(failures).toEqual([]);
});
