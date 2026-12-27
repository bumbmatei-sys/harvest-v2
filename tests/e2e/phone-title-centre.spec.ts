import { expect, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A phone header's title sits in the middle of the screen whatever is beside it (founder, 23 Dec 2026). Both shared headers, with the real CSS; the
// right side is changed in the page to stand for no, one and two buttons and a text button.
const widths = [390, 360] as const;

/** How far the title's middle is from the screen's, and whether it touches anything beside it. */
async function measure(header: Locator, title: Locator) {
  const [bar, text] = await Promise.all([header.boundingBox(), title.boundingBox()]);
  const overlaps = await header.evaluate((node, box) => [...node.querySelectorAll("button, a")].some((item) => {
    const other = item.getBoundingClientRect();
    return other.width > 0 && other.left < box.x + box.width - 0.5 && other.right > box.x + 0.5;
  }), text!);
  return { off: Math.abs(text!.x + text!.width / 2 - (bar!.x + bar!.width / 2)), overlaps };
}
const right = (header: Locator, kind: "none" | "one" | "two" | "text") => header.evaluate((node, kind) => {
  const side = node.lastElementChild as HTMLElement;
  side.querySelectorAll("[data-probe]").forEach((item) => item.remove());
  if (!side.dataset.own) { side.dataset.own = "1"; [...side.children].forEach((child) => ((child as HTMLElement).style.display = "none")); }
  const group = document.createElement("div"); group.dataset.probe = ""; group.style.display = "flex"; group.style.gap = "2px";
  const widths = kind === "none" ? [] : kind === "one" ? [44] : kind === "two" ? [44, 44] : [84];
  for (const width of widths) { const button = document.createElement("button"); button.style.width = `${width}px`; button.style.height = "44px"; button.textContent = kind === "text" ? "Explore" : ""; group.append(button); }
  side.append(group);
}, kind);
const rename = (title: Locator, text: string) => title.evaluate((node, text) => { node.textContent = text; }, text);

/** React must have taken the header over before the page is edited, or it draws the title again. */
const taken = (header: Locator) => expect.poll(() => header.locator("button, a").first().evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps"))), { timeout: 90_000 }).toBe(true);

async function check(page: Page, header: () => Locator, title: () => Locator, name: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await taken(header());
    for (const kind of ["none", "one", "two", "text"] as const) {
      await right(header(), kind);
      await rename(title(), "Services");
      const short = await measure(header(), title());
      expect(short.off, `${name} ${width} ${kind}`).toBeLessThanOrEqual(1);
      expect(short.overlaps).toBe(false);
      await rename(title(), "A very long title that cannot possibly fit between the buttons of a small phone");
      expect((await measure(header(), title())).overlaps, `${name} ${width} ${kind} long`).toBe(false);
    }
  }
}

test("phone headers keep the title in the middle of the screen", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/account/notifications");
  const detail = () => page.getByTestId("account-phone-header");
  await expect(detail()).toBeVisible();
  await check(page, detail, () => detail().locator("p"), "detail header");

  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = () => page.locator("header.phone-header-curve").filter({ has: page.locator("[data-builder-title]") }).first();
  await expect(builder()).toBeVisible({ timeout: 90_000 });
  await check(page, builder, () => builder().locator("[data-builder-title]"), "builder header");
});
