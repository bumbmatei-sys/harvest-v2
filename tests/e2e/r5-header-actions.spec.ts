import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { unifiedNavOn } from "./helpers/unified-nav";
import { settleForAxe } from "./helpers/settle";

// Joined header buttons (founder, 22 Dec 2026): every inner corner is rounded the same. getComputedStyle still says 8px when the browser has scaled a corner
// away, so this reads the drawn pixels. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the joined buttons ship with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots";

/** The colour distance between a drawn pixel and the header behind it, 3 CSS px inside each inner corner of each segment. */
async function corners(page: Page) {
  const boxes = await page.locator(".phone-actions > *").evaluateAll((nodes) => nodes.map((node) => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async ({ shot, boxes }) => {
    const image = new Image(); image.src = `data:image/png;base64,${shot}`; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!; context.drawImage(image, 0, 0);
    const at = (x: number, y: number) => [...context.getImageData(Math.round(x * 3), Math.round(y * 3), 1, 1).data].slice(0, 3);
    const far = (a: number[], b: number[]) => Math.max(...a.map((value, i) => Math.abs(value - b[i])));
    const header = at(boxes[0].x - 4, boxes[0].y + 4);
    const out: { segment: number; corner: string; drawn: number }[] = [];
    boxes.forEach((box, segment) => {
      const inner = [...(segment > 0 ? [["top-left", box.x + 1, box.y + 1], ["bottom-left", box.x + 1, box.y + box.h - 1.4]] as const : []),
        ...(segment < boxes.length - 1 ? [["top-right", box.x + box.w - 1.4, box.y + 1], ["bottom-right", box.x + box.w - 1.4, box.y + box.h - 1.4]] as const : [])];
      for (const [corner, x, y] of inner) out.push({ segment, corner, drawn: far(at(x, y), header) });
    });
    return { out, count: boxes.length, fill: far(at(boxes[0].x + boxes[0].w / 2, boxes[0].y + 4), header) };
  }, { shot, boxes });
}

test("Header actions: every inner corner of the joined buttons is rounded", async ({ page }) => {
  await mkdir(dir, { recursive: true });
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto("/bible?v=KJV&ref=JHN.1");
    await expect(page.locator("[data-reader-version]").filter({ visible: true })).toBeVisible();
    await page.evaluate((next) => { const html = document.documentElement; html.dataset.theme = next; html.classList.toggle("dark", next === "dark"); }, mode);
    await settleForAxe(page);
    await page.waitForTimeout(400);
    const state = await corners(page);
    expect(state.count).toBe(3);
    // The fill shows against the header, and a point right in each inner corner shows the header, not the fill.
    expect(state.fill, `${mode} fill`).toBeGreaterThan(6);
    expect(state.out.filter((corner) => corner.drawn > state.fill / 2), `${mode} square corners`).toEqual([]);
    const box = (await page.locator(".phone-actions").boundingBox())!;
    await page.screenshot({ path: `${dir}/actions-closeup-${mode}.png`, clip: { x: box.x - 8, y: box.y - 6, width: box.width + 16, height: box.height + 12 } });
  }
});
