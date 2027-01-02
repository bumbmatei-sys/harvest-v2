import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The livestream on the public page (drawing b1): the manager's switch on the set-up screen, then what a visitor sees. Phone and computer, light
// and dark. Synthetic data only; nothing is streamed or sent.
// SHOT_SCALE=2 takes the pictures at device scale 2.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/stream-block";

async function look(page: Page, name: string, widths: [number, number][] = [[390, 844]]) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("a manager shows a livestream on the public page and a visitor is sent to the community", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const send = async <T = { id: string; version: number }>(method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers, data, timeout: 120_000 });
    expect(response.status(), `${method} ${path} ${await response.text()}`).toBeLessThan(300);
    return await response.json() as T;
  };
  const tenant = (await send<{ tenantId: string }>("post", "/api/workspaces", { name: "Harbour Light Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, stamp = Date.now().toString(36), handle = `watch-${stamp}`, slug = `evening-${stamp}`;
  const community = await send("post", `${api}/communities`, { name: "Evening circle", slug });
  const settings = await send("patch", `${api}/communities/${community.id}`, { version: community.version, visibility: "listed", allowOpen: true });
  await send("post", `${api}/communities/${community.id}/publish`, { version: settings.version, published: true });
  const stream = await send("post", `/api/communities/${slug}/live`, { title: "Sunday service", videoUrl: "https://youtu.be/dQw4w9WgXcQ",
    scheduledStart: new Date(Date.now() + 2 * 86_400_000).toISOString(), state: "scheduled", version: 0 });

  await page.goto(`/workspaces/${tenant}/livestream/${stream.id}?community=${slug}`);
  const row = page.locator('[data-live-row="public"]');
  await expect(row).toContainText("Show on your public page");
  await expect(row.getByRole("switch")).not.toBeChecked();
  await row.getByRole("switch").click();
  await look(page, "setup", [[390, 844], [1440, 900]]);
  await page.locator("[data-live-save]").click();
  await expect(page).toHaveURL(new RegExp("/livestream$"), { timeout: 120_000 });

  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  await send("put", `${api}/link-in-bio`, { version: owned.version, handle, definition: { ...owned.draft, name: "Harbour Light Church", cover: false, blocks: [
    { type: "stream", id: "block001", hidden: false, tab: "home", title: "" }] } });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600); c.fillStyle = "#ffffff"; c.font = "600 240px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HL", 300, 316);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  await look(page, "editor");
  const now = await (await page.request.get(`${api}/link-in-bio`)).json();
  await send("post", `${api}/link-in-bio/publication`, { action: "publish", version: now.version });

  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const pub = await visitor.newPage(), card = pub.locator("[data-bio-stream]");
  await pub.goto(`/@${handle}`);
  await expect(card).toContainText("Sunday service");
  // The time says whose clock it is.
  await expect(card).toContainText(/[AP]M\s+(UTC|GMT|[ECMP][SD]T)/);
  // Before it starts the button says View; while it is on, Watch.
  await expect(card.getByText("View", { exact: true })).toBeVisible();
  await look(pub, "page", [[390, 844], [1440, 900]]);
  // On the narrowest phone the day, time and zone take a second line instead of being cut.
  await pub.setViewportSize({ width: 360, height: 780 });
  expect(await card.getByText(/[AP]M/).evaluate((el) => { const line = el.closest("p") ?? el; return line.scrollWidth <= line.clientWidth && line.scrollHeight <= line.clientHeight + 1; })).toBe(true);
  await pub.setViewportSize({ width: 390, height: 844 });
  const read = await (await page.request.get(`/api/communities/${slug}/live/${stream.id}`)).json();
  const current = (read as { version: number }).version;
  await send("put", `/api/communities/${slug}/live/${stream.id}`, { title: "Sunday service", videoUrl: "https://youtu.be/dQw4w9WgXcQ",
    scheduledStart: new Date(Date.now() - 60_000).toISOString(), state: "live", version: current });
  await pub.reload();
  await expect(card).toHaveAttribute("data-bio-stream", "live");
  await expect(card).toContainText("Live now");
  await expect(card.getByText("Watch", { exact: true })).toBeVisible();
  await look(pub, "live", [[390, 844], [1440, 900]]);
  // A visitor lands on the community's public page; a signed-in member of it on the stream.
  await card.getByRole("link", { name: "Sunday service" }).click();
  await expect(pub).toHaveURL(new RegExp(`/communities/${slug}$`), { timeout: 120_000 });
  await visitor.close();
  // The community made private: the stored yes still shows, can be taken back, and then the switch is off and grey.
  const now2 = await (await page.request.get(`${api}/communities/${community.id}`)).json() as { version: number };
  await send("patch", `${api}/communities/${community.id}`, { version: now2.version, visibility: "hidden" });
  await page.goto(`/workspaces/${tenant}/livestream/${stream.id}?community=${slug}`);
  await expect(row).toContainText("This community has no public page");
  await expect(row.getByRole("switch")).toBeChecked();
  await row.getByRole("switch").click();
  await look(page, "setup-private");
  await page.locator("[data-live-save]").click();
  await expect(page).toHaveURL(new RegExp("/livestream$"), { timeout: 120_000 });
  await page.goto(`/workspaces/${tenant}/livestream/${stream.id}?community=${slug}`);
  await expect(row.getByRole("switch")).not.toBeChecked();
  await expect(row.getByRole("switch")).toBeDisabled();
});
