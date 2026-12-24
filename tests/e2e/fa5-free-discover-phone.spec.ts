import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// FA-5: the free app's phone Discover, product page and creator page (founder's free-app prototype, 11 Dec 2026). Phones (390 and 360, light and dark) get rows with a
// bookmark, the filters sheet, a compact full-screen product page with pill tabs and a sticky access footer, and the creator page's titled lists; 1440 keeps the desktop pages.
// Synthetic data only; checkout stays off.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const evidence = process.env.FA5_EVIDENCE ?? "docs/screenshots/fa5";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hydrated = (page: Page) => page.waitForFunction(() => { const control = document.querySelector("main button, main a"); return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps")); });

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
/** axe, no sideways scroll and 44px targets at 390 and 360 in both schemes, with a 2x screenshot of each. */
async function phoneAudit(page: Page, name: string) {
  for (const width of [390, 360]) for (const value of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 740 });
    await scheme(page, value);
    await page.evaluate(() => scrollTo(0, 0));
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${value}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${value} scroll`).toBe(true);
    expect(await smallTouchTargets(page, { scope: "main" }), `${name} ${width} targets under 44px`).toEqual([]);
    await page.screenshot({ path: `${evidence}/${name}-${width}-${value}.png` });
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}

test("phone Discover rows, filters sheet, compact product page and creator page; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(480_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error.message.slice(0, 120)}`));
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Pastor Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, stamp = Date.now().toString(36);
  const send = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number };
  };
  const community = await send("post", `${api}/communities`, { name: "Grace Prayer Room", slug: `prayer-room-${stamp}` });
  const c1 = await (await page.request.get(`${api}/communities/${community.id}`)).json();
  const patched = await send("patch", `${api}/communities/${community.id}`, { version: c1.version, tagline: "Pray together", description: "Share a request and stand alongside others.", allowOpen: true, visibility: "listed", discoverOptIn: true, rulesList: ["Be kind."] });
  await send("post", `${api}/communities/${community.id}/publish`, { version: patched.version, published: true });
  const free = await send("post", `${api}/catalog`, { kind: "course", slug: `faith-${stamp}`, title: "Foundations of faith", summary: "Six short lessons on the basics.", visibility: "listed",
    sections: [{ title: "Start", lessons: [{ title: "One", body: doc("Grace."), published: true }, { title: "Two", body: doc("Faith."), published: true }] }] });
  await send("put", `${api}/catalog/${free.id}/state`, { version: free.version, state: "published" });
  await send("put", `${api}/catalog/${free.id}/landing`, { version: 0, subtitle: "Start your walk with clear, short lessons", body: doc("Each lesson takes ten minutes."),
    included: ["Six short lessons", "A reading plan", "Questions for small groups", "A certificate"], aboutHeading: "", aboutBody: "", aboutPhotoId: null,
    faq: [{ question: "How long does it take?", answer: "About ten minutes a day." }], ctaQuote: "", ctaLabel: "", price: null, sale: null });
  const paid = await send("post", `${api}/catalog`, { kind: "course", slug: `circle-${stamp}`, title: "The growth circle", summary: "Monthly study for leaders.", visibility: "listed",
    lessons: [{ title: "One", body: doc("Lead."), published: true }] });
  await send("put", `${api}/catalog/${paid.id}/state`, { version: paid.version, state: "published" });
  await send("put", `${api}/catalog/${paid.id}/landing`, { version: 0, subtitle: "", body: null, included: ["Monthly resources"], aboutHeading: "", aboutBody: "", aboutPhotoId: null, faq: [],
    ctaQuote: "", ctaLabel: "", price: { cents: 900, currency: "EUR" }, sale: null });
  const listings = (await (await page.request.get(`${api}/discover/listings`)).json()) as { items: { id: string; version: number }[] };
  for (const item of [free, paid]) await send("patch", `${api}/discover/listings/course/${item.id}`, { version: listings.items.find((entry) => entry.id === item.id)?.version ?? 0, optIn: true, category: "discipleship", language: "en" });
  const admin = await discoverAdmin();
  try {
    expect(await admin.decide("community", community.id, "approve")).toBe("approved");
    for (const item of [free, paid]) expect(await admin.decide("course", item.id, "approve")).toBe("approved");
  } finally { await admin.end(); }

  // A learner on a phone.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: 2 }), phone = await context.newPage();
  phone.on("pageerror", (error) => errors.push(`${phone.url()} ${error.message.slice(0, 120)}`));
  await signIn(phone);
  await phone.goto("/discover");
  await hydrated(phone);
  const rows = phone.locator("[data-discover-phone]:visible");
  await expect(rows.getByRole("heading", { name: "Courses" })).toBeVisible();
  await expect(rows.getByRole("heading", { name: "Communities" })).toBeVisible();
  await expect(phone.locator("[data-discover-desktop]")).toBeHidden();
  const save = rows.getByRole("button", { name: "Save Foundations of faith" });
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await phoneAudit(phone, "discover");
  await rows.locator("[data-phone-more]").click();
  await phone.getByRole("button", { name: "Filter discoveries" }).click();
  const sheet = phone.locator("[data-discover-filter-sheet]");
  await expect(sheet.getByRole("heading", { name: "Find your next thing" })).toBeVisible();
  await expect(sheet.getByLabel("Price")).toBeVisible();
  await phoneAudit(phone, "discover-filters");
  await sheet.getByLabel("Price").selectOption("1");
  await sheet.getByRole("button", { name: "Show results" }).click();
  await expect(phone).toHaveURL(/free=1/);
  await expect(rows.getByRole("link", { name: "The growth circle" })).toHaveCount(0);
  await phone.goto("/discover?type=course");
  await hydrated(phone);
  await expect(rows.getByRole("heading", { name: "Courses" })).toBeVisible();

  // The free course: a full-screen detail with back, tabs and the sticky access footer; no dock and no landing hero.
  await rows.getByRole("link", { name: "Foundations of faith" }).click();
  await expect(phone).toHaveURL(new RegExp(`/courses/faith-${stamp}$`));
  const product = phone.locator("[data-catalog-phone]");
  await expect(product.getByRole("heading", { name: "Foundations of faith", level: 1 })).toBeVisible();
  await hydrated(phone);
  await expect(phone.locator("[data-viewport=desktop]")).toBeEmpty();
  await expect(phone.locator("[data-slot=landing-buy-box]")).toHaveCount(0);
  await expect(phone.locator("[data-phone-dock]")).toHaveCount(0);
  await expect(phone.locator("[data-free-phone-header]")).toHaveCount(0);
  await expect(product.getByText("Start your walk with clear, short lessons")).toBeVisible();
  await expect(product.getByRole("heading", { name: "What's inside" })).toBeVisible();
  const footer = phone.locator("[data-catalog-phone-footer]");
  await expect(footer.getByText("Free", { exact: true })).toBeVisible();
  await expect(footer.getByRole("button", { name: "Enrol for free" })).toBeVisible();
  // Nobody has said yes to being named as its author, so the course names the ministry, as plain words.
  await expect(product.locator("[data-catalog-phone-creator]")).toContainText("Grace Community Church");
  await expect(product.locator("[data-catalog-phone-creator]")).not.toHaveAttribute("href");
  await phoneAudit(phone, "product-overview");
  await product.getByRole("button", { name: "Included" }).click();
  await expect(product.locator("[data-catalog-phone-tab=included]").getByText("A certificate")).toBeVisible();
  await phoneAudit(phone, "product-included");
  // No reviews yet: the Reviews tab is for people who have it; enrol, then review.
  await expect(product.getByRole("button", { name: "Reviews" })).toHaveCount(0);
  await footer.getByRole("button", { name: "Enrol for free" }).click();
  await expect(phone).toHaveURL(new RegExp(`/courses/faith-${stamp}/learn`));
  expect((await phone.request.put(`/api/catalog/faith-${stamp}/review`, { headers: { origin }, data: { rating: 5, body: "Gentle and clear." } })).status()).toBe(200);
  await phone.goto(`/courses/faith-${stamp}`);
  await hydrated(phone);
  await expect(footer.getByRole("link", { name: "Open lessons" })).toBeVisible();
  await expect(footer.getByText("0% complete")).toBeVisible();
  await product.getByRole("button", { name: "Reviews" }).click();
  await expect(product.locator("[data-catalog-phone-tab=reviews]").getByText("Gentle and clear.")).toBeVisible();
  await phoneAudit(phone, "product-reviews");

  // The priced course keeps checkout off: the price and the turned-off Buy now.
  await phone.goto(`/courses/circle-${stamp}`);
  await hydrated(phone);
  await expect(footer.getByText("€9")).toBeVisible();
  await expect(footer.getByText("Checkout opens soon.")).toBeVisible();
  await expect(footer.getByRole("button", { name: "Buy now" })).toBeDisabled();
  expect((await phone.request.post(`/api/catalog/circle-${stamp}/enrolment`, { headers: { origin } })).status()).toBe(404);
  await phoneAudit(phone, "product-paid");
  // Back returns to where the person came from.
  await phone.goto("/discover");
  await hydrated(phone);
  await rows.getByRole("link", { name: "The growth circle" }).click();
  await expect(phone).toHaveURL(new RegExp(`/courses/circle-${stamp}$`));
  await hydrated(phone);
  await phone.getByTestId("phone-detail-back").click();
  await expect(phone).toHaveURL(/\/discover$/);

  // The creator page: the description on the page and the two titled lists with the Discover bookmark (saved above).
  await phone.goto(`/creators/${tenant}`);
  await hydrated(phone);
  const creator = phone.locator("[data-creator-phone]");
  await expect(creator.getByRole("heading", { name: "A place to belong" })).toBeVisible();
  await expect(creator.getByRole("heading", { name: "From this creator" })).toBeVisible();
  await expect(creator.getByRole("button", { name: "Save Foundations of faith" })).toHaveAttribute("aria-pressed", "true");
  await phoneAudit(phone, "creator");

  // Desktop is unchanged: the card grid on Discover and the landing page with its buy box.
  await phone.setViewportSize({ width: 1440, height: 900 });
  await phone.goto("/discover");
  await expect(phone.locator("[data-discover-desktop]")).toBeVisible();
  await phone.goto(`/courses/circle-${stamp}`);
  await hydrated(phone);
  await expect(phone.locator("[data-slot=landing-buy-box]")).toBeVisible();
  await expect(phone.locator("[data-catalog-phone]")).toHaveCount(0);
  await expect(phone.getByRole("heading", { name: "The growth circle", level: 1 })).toBeVisible();
  await phone.screenshot({ path: `${evidence}/product-paid-1440-light.png` });
  await context.close();
  expect(errors).toEqual([]);
});
