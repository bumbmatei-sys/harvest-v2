import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Photos from a trip's team, as drawn: a person on the team adds and removes their own, staff tick what appears in the mission report. Synthetic pictures only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = baseExpect.configure({ timeout: 30_000 });
const evidence = process.env.ALBUM_SHOTS;
const headers = { origin };

async function pictures(page: Page, count: number) {
  const out: { name: string; mimeType: string; buffer: Buffer }[] = [];
  for (let index = 0; index < count; index++) {
    const bytes = await page.evaluate(async (n) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480 });
      const draw = canvas.getContext("2d")!;
      draw.fillStyle = `hsl(${n * 77} 45% 62%)`; draw.fillRect(0, 0, 640, 480);
      draw.fillStyle = `hsl(${n * 77} 35% 38%)`; draw.fillRect(0, 300, 640, 180);
      const blob = await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!), "image/jpeg", 0.9));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, index);
    out.push({ name: `team-${index + 1}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(bytes) });
  }
  return out;
}
/** Both themes, at the size the page is now: axe, no sideways scroll, and a picture when asked. */
async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await settleForAxe(page);
    const found = (await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
    expect.soft(found.map((v) => `${name}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}/${scheme} overflow`).toBe(true);
    if (evidence) await page.screenshot({ path: `${evidence}/${name}-${page.viewportSize()!.width}-${scheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
}

test("a team member adds trip photos and staff choose what appears", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Hill Church ${Date.now().toString(36)}`, audience: "church" } })).json()).tenantId as string;
  const campaign = ((await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Water wells trip", type: "mission_trip" } })).json()) as { id: string }).id;
  const me = ((await (await page.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id;
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns/${campaign}/team`, { headers, data: { action: "add", department: "volunteers", userId: me, teamName: "Well team" } })).status()).toBe(200);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  await admin.query("update users set name='Ruth Okafor' where id=$1", [me]);
  await admin.end();
  await page.context().setExtraHTTPHeaders({});

  // From serving: the trip's album.
  await page.goto("/account/serving", { timeout: 180_000 });
  await expect(page.locator("[data-trip-albums]")).toBeVisible({ timeout: 180_000 });
  await look(page, "serving");
  await page.locator("[data-trip-albums]").getByRole("link").click();
  const album = page.locator("[data-trip-album]");
  await expect(album).toBeVisible({ timeout: 180_000 });
  await album.locator("[data-trip-input]").setInputFiles(await pictures(page, 4));
  await expect(album.locator("[data-trip-photo]")).toHaveCount(4, { timeout: 90_000 });
  await expect.poll(() => album.locator("[data-trip-photo] img").evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await album.getByRole("button", { name: "Photo 4", exact: true }).click();
  await page.locator("[data-trip-photo-panel]").getByRole("button", { name: "Remove photo" }).click();
  // One question, which says what else the photo leaves.
  await expect(page.getByRole("alertdialog")).toContainText("It also leaves the published report.");
  await look(page, "own-remove-question");
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(album.locator("[data-trip-photo]")).toHaveCount(3);
  await look(page, "trip-album");
  await page.setViewportSize({ width: 1440, height: 900 });
  await look(page, "trip-album");

  // Staff: the report's album offers the team's photos.
  const report = ((await (await page.request.post(`/api/workspaces/${tenant}/blog/posts`, { headers, data: { campaignId: campaign } })).json()) as { id: string }).id;
  await page.goto(`/workspaces/${tenant}/blog/${report}`);
  const side = page.locator("[data-album-side]");
  await side.locator("[data-team-choose]").click({ timeout: 180_000 });
  const chooser = page.locator("[data-team-panel]");
  await expect(chooser.locator("[data-team-photo]")).toHaveCount(3);
  await expect(chooser.locator("[data-team-photo]").first()).toContainText("Ruth");
  // An owner or admin may remove any photo, after one question.
  await chooser.getByRole("button", { name: "More for photo 2 from Ruth" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("It also leaves the published report.");
  await look(page, "remove-question");
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(chooser.locator("[data-team-photo]")).toHaveCount(2);
  await expect(chooser.getByRole("button", { name: "Choose photos" })).toBeDisabled();
  await chooser.locator("[data-team-photo]").nth(0).click();
  await chooser.locator("[data-team-photo]").nth(1).click();
  await expect.poll(() => chooser.locator("img").evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await look(page, "choose");
  await chooser.getByRole("button", { name: "Show 2 photos" }).click();
  await expect(side.locator("[data-album-tile]")).toHaveCount(2, { timeout: 90_000 });
  await expect(chooser).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-album-block]").click();
  const screen = page.locator("[data-album-screen]");
  await screen.locator("[data-team-choose]").click();
  await expect(chooser.locator("[data-team-photo][aria-pressed=true]")).toHaveCount(2);
  await look(page, "choose");
  // Every team photo can be unticked and that saved: the button says what it does.
  await chooser.locator("[data-team-photo][aria-pressed=true]").first().click();
  await chooser.locator("[data-team-photo][aria-pressed=true]").first().click();
  await chooser.getByRole("button", { name: "Show no team photos" }).click();
  await expect(chooser).toBeHidden();
  await expect(screen.locator("[data-album-tile]")).toHaveCount(0, { timeout: 90_000 });

  // The project's "…" leads there too.
  await page.goto(`/workspaces/${tenant}/campaigns/${campaign}`);
  await page.locator("[data-project-options]").click();
  await expect(page.locator("[data-project-trip-album]")).toHaveAttribute("href", `/account/trips/${tenant}/${campaign}`);
});
