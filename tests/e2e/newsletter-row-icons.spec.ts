import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { defaultBrand } from "../../src/lib/email/blocks";

// The icon of a notice and of each row where hands are needed is chosen by looking at it, and stays after a reload. Synthetic data only.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/newsletter-row-icons";

for (const width of [360, 390, 430]) test(`notice and serve icons, ${width}px`, async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter/campaigns`;
  const content = { version: 2, brand: { ...defaultBrand, address: "12 Main Street" }, blocks: [
    { id: "note0001", type: "notice", icon: "clock", title: "We start later", text: "Doors open at ten." },
    { id: "serve001", type: "serve", heading: "A hand", items: [{ title: "Kitchen", detail: "Saturday" }, { title: "Drivers", detail: "Sunday" }], buttonLabel: "I can help", url: "" },
  ] };
  const made = await page.request.post(api, { headers, data: { name: "Youth night", subject: "Youth night", preheader: null, selection: { listIds: [], segmentIds: [] }, content } });
  expect(made.status(), await made.text()).toBeLessThan(300);
  const id = (await made.json()).id as string;
  const stored = async () => (await (await page.request.get(`${api}/${id}`)).json()).content.blocks as { type: string; icon?: string; items?: { icon?: string }[] }[];
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns/${id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeAttached();
  const drawer = page.locator('[data-editor-drawer="part"]');
  const edit = async (type: string) => { await page.locator(`[data-email-canvas] li[data-block-type="${type}"]`).click({ position: { x: 4, y: 4 } }); await page.locator("[data-edit-part]").click(); await expect(drawer).toBeVisible(); };
  const picture = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  };
  const back = () => drawer.getByRole("button", { name: "Back", exact: true }).click();

  await edit("notice");
  const heart = drawer.getByRole("radio", { name: "Heart" });
  await expect(heart.locator("svg")).toBeVisible();
  await expect(heart).toHaveText("");
  await expect(drawer.getByRole("radio")).toHaveCount(12);
  await heart.click();
  await picture("notice");
  await back();

  await edit("serve");
  await drawer.getByRole("button", { name: "Edit row 2" }).click();
  // The usual one is shown as chosen until another is.
  await expect(drawer.getByRole("radio", { name: "Person" })).toBeChecked();
  await drawer.getByRole("radio", { name: "Car" }).click();
  await picture("serve-row");
  await drawer.getByRole("button", { name: "All rows" }).click();
  await picture("serve-rows");
  await back();

  await expect.poll(async () => (await stored()).map((block) => block.icon ?? block.items?.map((item) => item.icon ?? null))).toEqual(["heart", [null, "car"]]);
  await page.reload();
  await expect(page.locator('[data-email-canvas] li[data-block-type="serve"] img[src$="icon-car.png"]')).toBeVisible();
  await expect(page.locator('[data-email-canvas] li[data-block-type="notice"] img[src$="icon-heart.png"]')).toBeVisible();
});
