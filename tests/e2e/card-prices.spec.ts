import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Founder decision 4 Dec: catalogue and shelf cards show the landing page's price in the item's currency ("49 lei", "€49", "Free"), and while a sale
// runs the sale price, the struck-through original and "Sale ends 12 Dec". Members see it on the community Classroom and Products tabs.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });
const shots = process.env.CARD_PRICE_SHOTS ?? "test-results/card-prices", stage = process.env.CARD_PRICE_STAGE ?? "after";
const sizes = [[390, 844], [1440, 1000]] as const;
const lesson = { title: "Welcome", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "You are here." }] }] } };
const nbsp = / /g;

async function check(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      if (stage === "after") {
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await page.screenshot({ path: `${shots}/${stage}-${name}-${width}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test("shelf cards show the landing price, the sale and its last day in the item's currency", async ({ page: owner, browser }) => {
  test.setTimeout(420_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  owner.on("pageerror", (error) => errors.push(error.message));
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, stamp = randomUUID().slice(0, 8), slug = `prices-${stamp}`;
  const send = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await owner.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number };
  };
  const item = async (kind: "course" | "download", title: string, summary: string) => {
    const created = await send("post", `${api}/catalog`, { kind, slug: `${title.toLowerCase().replace(/\W+/g, "-")}-${stamp}`, title, summary, visibility: "listed", lessons: [lesson] });
    await send("put", `${api}/catalog/${created.id}/state`, { version: created.version, state: "published" });
    return created.id;
  };
  const now = Date.now(), endsAt = new Date(now + 8 * 86_400_000).toISOString();
  const onSale = await item("course", "Romans together", "Eight weeks through Romans.");
  const priced = await item("course", "Leading prayer", "For prayer team leaders.");
  const free = await item("course", "Foundations", "Four lessons for new believers.");
  const landing = { version: 0, subtitle: "", body: null, included: [], aboutHeading: "", aboutBody: "", aboutPhotoId: null, faq: [], ctaQuote: "", ctaLabel: "" };
  await send("put", `${api}/catalog/${onSale}/landing`, { ...landing, price: { cents: 4900, currency: "RON" }, sale: { cents: 2900, startsAt: new Date(now - 60_000).toISOString(), endsAt } });
  await send("put", `${api}/catalog/${priced}/landing`, { ...landing, price: { cents: 4900, currency: "EUR" }, sale: null });
  const bytes = Buffer.from("Prayer guide\n".repeat(50));
  const upload = await (await owner.request.post(`${api}/files`, { headers: { origin }, data: { name: "prayer-guide.txt", mime: "text/plain", size: bytes.length,
    checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
  expect((await owner.request.put(upload.upload.url, { headers: upload.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await owner.request.post(`${api}/files/${upload.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);
  const guide = await send("post", `${api}/catalog`, { kind: "download", slug: `prayer-guide-${stamp}`, title: "Prayer guide", visibility: "listed", fileIds: [upload.file.id] });
  await send("put", `${api}/catalog/${guide.id}/state`, { version: guide.version, state: "published" });
  await send("put", `${api}/catalog/${guide.id}/landing`, { ...landing, price: { cents: 1500, currency: "RON" }, sale: null });
  const community = await send("post", `${api}/communities`, { name: "Bible Study", slug });
  const settings = await send("patch", `${api}/communities/${community.id}`, { version: community.version, visibility: "listed", allowOpen: true });
  await send("post", `${api}/communities/${community.id}/publish`, { version: settings.version, published: true });
  for (const [position, id] of [onSale, priced, free, guide.id].entries()) await send("put", `${api}/communities/${community.id}/catalog/${id}`, { position });

  const member = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" })).newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  await signIn(member);
  expect(await (await member.request.post(`/api/communities/${slug}/join`, { headers: { origin }, data: { rulesVersion: 0, adult: true } })).json()).toMatchObject({ outcome: "joined" });
  await member.goto(`/communities/${slug}/classroom`);
  const rows = member.getByRole("list", { name: "Classroom" }).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  const day = new Intl.DateTimeFormat("en", { day: "numeric", timeZone: "UTC" }).format(new Date(endsAt));
  const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(endsAt));
  if (stage === "after") {
    const sale = rows.filter({ hasText: "Romans together" }).locator("[data-slot=card-price]");
    expect((await sale.innerText()).replace(nbsp, " ")).toContain("29 lei");
    expect((await sale.locator("s").innerText()).replace(nbsp, " ")).toBe("49 lei");
    await expect(sale).toContainText(`Sale ends ${day} ${month}`);
    await expect(rows.filter({ hasText: "Leading prayer" }).locator("[data-slot=card-price]")).toHaveText("€49");
    await expect(rows.filter({ hasText: "Foundations" }).locator("[data-slot=card-price]")).toHaveText("Free");
    // The course page shows no price and no buy button while selling is off (founder's course page drawing); it says so in one line.
    await member.goto(`/courses/romans-together-${stamp}`);
    await expect(member.getByRole("note").filter({ visible: true })).toHaveText("Paid courses are not open yet.");
    await expect(member.locator("[data-course-page]")).not.toContainText("lei");
    await member.goto(`/communities/${slug}/classroom`);
  }
  await check(member, "classroom");
  await member.goto(`/communities/${slug}/products`);
  const tile = member.getByRole("list", { name: "Products" }).getByRole("listitem");
  await expect(tile).toHaveCount(1);
  if (stage === "after") expect((await tile.locator("[data-slot=card-price]").innerText()).replace(nbsp, " ")).toBe("15 lei");
  await check(member, "products");
  expect(errors).toEqual([]);
});
