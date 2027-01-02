import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { discoverAdmin } from "./helpers/discover";

// Public community pictures (founder, 4 Dec; 0189): the picture chosen in the community editor shows on the public community page and on its
// Discover card, with the initials for a community without one. Synthetic data, the local test database and the loopback storage mock only.
// Screenshots go to PICS_SHOTS (default audit-shots/); they are never committed. PICS_PHASE=before runs the same steps against a build without
// this change (no picture assertions), for the before/after sheets.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.PICS_SHOTS ?? "audit-shots", before = process.env.PICS_PHASE === "before", phase = before ? "before" : "after";

const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
/** A real square PNG, so the picture decodes in the browser. */
function png(size = 96) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * (size * 3 + 1) + 1 + x * 3; raw[at] = 60 + x; raw[at + 1] = 120 + y; raw[at + 2] = 90;
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length); return out;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
async function tapTargets(page: Page) {
  // A 44px band around each control's centre must land on the control (a stretched card link counts, as on the phone Home spec).
  for (const target of await page.locator("main").locator("a, button").all()) {
    if (!(await target.isVisible())) continue;
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await target.boundingBox();
    if (!box) continue;
    const hit = await target.evaluate((el, y) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2;
      return [y - 21, y + 21].every((at) => { const found = document.elementFromPoint(x, at); return !!found && (found === el || el.contains(found)); }); }, box.y + box.height / 2);
    expect(hit || box.height >= 43.5, `${await target.textContent()} tap target`).toBe(true);
  }
}
/** The picture really decoded (not a broken image), for every picture shown on the page (Discover keeps the phone rows and the desktop grid in the page and shows one). */
async function decoded(page: Page, selector: string) {
  await expect.poll(() => page.locator(selector).evaluateAll((all) => { const images = all.filter((img) => img.checkVisibility());
    return images.length > 0 && images.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0); })).toBe(true);
}
/** A listing's name as shown: phone rows below 1024px, the card grid from 1024px. */
const shown = (page: Page, name: string) => page.locator("main").getByText(name, { exact: true }).filter({ visible: true });
async function shots(page: Page, name: string, width: number, ready: () => Promise<void>) {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
  for (const mode of ["light", "dark"] as const) {
    await ready();
    await scheme(page, mode);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} overflow`).toBe(true);
    if (!before) {
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    }
    await page.screenshot({ path: `${dir}/${phase}-${name}-${width}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}

test("public community picture: the public page and the Discover card, a letter without one, light and dark", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/communities`, suffix = randomUUID().slice(0, 6);
  // The suffix is in the names too: other tests and earlier tries leave communities of their own in Discover.
  const youth = `Harvest Youth ${suffix}`, circle = `Prayer Circle ${suffix}`;
  const made: { id: string; slug: string }[] = [];
  for (const [name, slug, tagline] of [[youth, `harvest-youth-${suffix}`, "Friday nights for teenagers"], [circle, `prayer-circle-${suffix}`, "Praying together every week"]]) {
    const { id } = (await (await post(page, api, { name, slug })).json()) as { id: string };
    let current = (await (await page.request.get(`${api}/${id}`)).json()) as { version: number };
    current = await (await page.request.patch(`${api}/${id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", discoverOptIn: true, allowOpen: true, tagline } })).json();
    expect((await post(page, `${api}/${id}/publish`, { version: current.version, published: true })).ok()).toBe(true);
    made.push({ id, slug });
  }
  const [withPicture, without] = made;

  await test.step("the owner picks a square picture in the community editor", async () => {
    await page.goto(`/workspaces/${tenant}/communities/${withPicture.id}/edit`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 120_000 });
    await page.locator("[data-change-pictures]").click();
    await expect(page.getByTestId("cover-zone").first()).toBeVisible();
    await page.getByTestId("cover-input").first().setInputFiles({ name: "harvest.png", mimeType: "image/png", buffer: png() });
    await expect(page.getByTestId("cover-image").first()).toBeVisible({ timeout: 60_000 });
    // And the wide cover, the second picker in the same drawer: visitors of a public community see it too.
    await page.getByTestId("cover-input").nth(1).setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: png() });
    await expect(page.getByTestId("cover-image").nth(1)).toBeVisible({ timeout: 60_000 });
  });
  // The picture is a reviewed Discover field: the platform approves both listings for their current fields (picture included) after it is set.
  { const admin = await discoverAdmin(); for (const { id } of made) await admin.decide("community", id, "approve"); await admin.end(); }

  // Signed out, as a visitor sees it.
  const visitor = await browser.newContext({ reducedMotion: "reduce" }), guest = await visitor.newPage();
  guest.on("pageerror", (error) => errors.push(error.message));

  await test.step("public page: the picture beside the name; the other community shows its first letter", async () => {
    for (const width of [390, 1440]) await shots(guest, "public-page", width, async () => {
      await guest.goto(`/communities/${withPicture.slug}`);
      await expect(guest.getByRole("heading", { level: 1, name: youth })).toBeVisible();
      if (!before) await decoded(guest, "[data-community-picture]");
      if (!before) await decoded(guest, "[data-community-cover]");
    });
    if (!before) {
      await guest.setViewportSize({ width: 390, height: 844 });
      await tapTargets(guest);
      await guest.goto(`/communities/${without.slug}`);
      await expect(guest.getByRole("heading", { level: 1, name: circle })).toBeVisible();
      await expect(guest.locator("[data-community-picture]")).toHaveCount(0);
      await expect(guest.locator("main").getByText("P", { exact: true })).toBeVisible();
      // The picture route answers a visitor with a redirect; the page's HTML never carries a storage key.
      expect(await guest.content()).not.toContain(`workspaces/${tenant}/communities`);
      expect((await guest.request.get(`/communities/${without.slug}/picture`, { maxRedirects: 0 })).status()).toBe(404);
      expect((await guest.request.get(`/communities/${withPicture.slug}/picture`, { maxRedirects: 0 })).status()).toBe(302);
      expect((await guest.request.get(`/communities/${withPicture.slug}/cover`, { maxRedirects: 0 })).status()).toBe(302);
      expect((await guest.request.get(`/communities/${without.slug}/cover`, { maxRedirects: 0 })).status()).not.toBe(302);
    }
  });

  await test.step("Discover: the card shows the picture; a card without one keeps the initials band", async () => {
    // On a computer, with enough listings left by other tests, the shelves above show the same card again: the full list is what counts. A phone has one list.
    const all = guest.locator("section[aria-labelledby=discover-all], [data-discover-phone]").filter({ visible: true });
    // Each community's own card: what other listings show, or whether their pictures have loaded yet, is not this test's matter.
    const card = (name: string) => all.getByRole("listitem").filter({ has: guest.getByText(name, { exact: true }) }).filter({ visible: true });
    const picture = (name: string) => card(name).locator("[data-community-picture], [data-listing-cover]");
    for (const width of [390, 1440]) await shots(guest, "discover", width, async () => {
      await guest.goto("/discover?type=community");
      await expect(card(youth)).toBeVisible();
      await expect(card(circle)).toBeVisible();
      // A picture loads when it comes near the screen; with many listings this card starts further down.
      await card(youth).scrollIntoViewIfNeeded();
      if (!before) {
        await expect(picture(youth)).toHaveCount(1);
        await expect.poll(() => picture(youth).evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0)).toBe(true);
      }
    });
    if (!before) {
      await expect(card(youth)).toHaveCount(1);
      await expect(card(circle)).toHaveCount(1);
      await expect(picture(circle)).toHaveCount(0);
      await guest.setViewportSize({ width: 390, height: 844 });
      await tapTargets(guest);
    }
  });

  await test.step("a hidden community's picture is never served, even though it has one", async () => {
    if (before) return;
    let current = (await (await page.request.get(`${api}/${withPicture.id}`)).json()) as { version: number };
    expect((await page.request.patch(`${api}/${withPicture.id}`, { headers: { origin }, data: { version: current.version, visibility: "hidden" } })).ok()).toBe(true);
    expect((await guest.request.get(`/communities/${withPicture.slug}/picture`, { maxRedirects: 0 })).status()).toBe(404);
    await guest.goto("/discover?type=community");
    await expect(shown(guest, circle)).toBeVisible();
    await expect(guest.locator("main").getByText(youth, { exact: true })).toHaveCount(0);
    current = (await (await page.request.get(`${api}/${withPicture.id}`)).json()) as { version: number };
    expect(current.version).toBeGreaterThan(0);
  });
  await visitor.close();
  expect(errors).toEqual([]);
});
