import { mkdir } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// A service linked to an event and a sheet on a part: shown on both sides, and the file opens in Harvest for the team only, after Share.
// Synthetic @example.invalid people only.
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
const expect = baseExpect.configure({ timeout: 30000 });
const shots = process.env.SERVICE_SHOTS ?? "test-results/service-links-shots";
const sizes = [["phone", 390, 844], ["desktop", 1440, 900]] as const;

/** Phone and desktop, light and dark: axe, no sideways scroll, 44px targets on the phone, and a picture. Leaves the phone size. */
async function shoot(page: Page, name: string, prepare?: () => Promise<void>, touch = "body") {
  for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await page.waitForTimeout(500);
    await prepare?.();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${label} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label} sideways scroll`).toBe(true);
    if (label === "phone") expect(await smallTouchTargets(page, { scope: touch }), `${name} 44px`).toEqual([]);
    await page.screenshot({ path: `${shots}/${name}-${label}-${scheme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
/** A one-page PDF. */
function pdf() {
  const text = "BT /F1 22 Tf 30 360 Td (Amazing grace, in G) Tj ET";
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 420]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${text.length}>>stream\n${text}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => { const at = body.length; body += `${index + 1} 0 obj\n${object}\nendobj\n`; return at; });
  const xref = body.length;
  return Buffer.from(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
}

test("a service is linked to an event and carries a sheet the team reads after Share", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `links-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const ok = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return response.json();
  };
  const tenant = (await ok("post", "/api/workspaces", { name: "Hope Church", audience: "church" })).tenantId as string, api = `/api/workspaces/${tenant}`;
  const eventId = randomUUID(), starts = Date.now() + 5 * 86_400_000;
  await ok("put", `${api}/events/${eventId}`, { version: 0, title: "Christmas morning", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: "https://meet.example.test/morning", startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() });
  await ok("patch", `${api}/events/${eventId}`, { action: "publish", version: 1 });
  const data = pdf();
  const created = await ok("post", `${api}/files`, { name: "amazing-grace.pdf", mime: "application/pdf", size: data.length, checksum: createHash("sha256").update(data).digest("hex"), visibility: "private" });
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data })).ok()).toBe(true);
  await ok("post", `${api}/files/${created.file.id}/confirm`, {});
  const service = (await ok("post", `${api}/services`, { title: "Sunday service", startsAt: new Date(starts).toISOString(), from: null })).id as string;
  const role = (await ok("post", `${api}/volunteers`, { action: "role", name: "Worship" })).id as string;
  await ok("put", `${api}/services/${service}`, { version: 1, title: "Sunday service", startsAt: new Date(starts).toISOString(), arriveMinutes: 45,
    parts: [{ kind: "song", title: "Amazing grace", minutes: 5, who: "Worship team", roleId: role, songKey: "G", note: "", noteShared: false }] });

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), ruth = await context.newPage();
  const email = await signIn(ruth);
  expect((await ruth.request.put("/api/account/profile", { headers, data: { name: "Ruth Cole", locale: null, cityRegion: null } })).ok()).toBe(true);
  await ok("put", `${api}/members`, { email, role: "member" });
  const ruthId = ((await (await ruth.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id;
  await ok("post", `${api}/volunteers`, { action: "volunteer", roleId: role, userId: ruthId, startDate: "2026-01-01" });
  const slot = (await ok("post", `${api}/volunteers`, { action: "slot", roleId: role, serviceId: service, title: "Sunday service", startsAt: new Date(starts - 2_700_000).toISOString(), endsAt: new Date(starts + 900_000).toISOString(), needed: 1 })).id as string;
  await ok("post", `${api}/volunteers`, { action: "assign", slotId: slot, userId: ruthId });

  const url = `/workspaces/${tenant}/services/${service}`;
  await page.goto(url);
  // Link the event from the menu; it then shows under the title and on the event.
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Link an event" }).click();
  await page.getByRole("button", { name: /Christmas morning/ }).click();
  await expect(page.locator("[data-service-event]")).toContainText("Christmas morning");
  // A sheet on the song, chosen from Files.
  const part = page.locator("[data-service-part-drawer]");
  await page.locator("[data-service-part]").first().getByRole("button").first().click();
  await part.getByRole("button", { name: "Add a file" }).click();
  await part.getByRole("button", { name: /amazing-grace\.pdf/ }).click();
  await expect(part.locator("[data-service-part-file]")).toContainText("amazing-grace.pdf");
  await part.getByRole("button", { name: "Done", exact: true }).click();
  await expect.poll(async () => ((await (await page.request.get(`${api}/services/${service}`)).json()) as { service: { parts: { fileId: string | null }[] } }).service.parts[0].fileId).toBe(created.file.id);

  const openPart = async () => { await page.locator("[data-service-part]").first().getByRole("button").first().click(); await expect(part.locator("[data-service-part-file]")).toContainText("amazing-grace.pdf"); };
  await shoot(page, "part-with-file", openPart, "[data-service-part-drawer]");

  // Before Share the team member has no file.
  const file = `/api/account/serving/services/${service}/files/0?ministry=${tenant}`;
  expect((await ruth.request.get(file)).status()).toBe(404);
  await page.reload();
  await page.locator("[data-service-share]").locator("visible=true").click();
  await page.locator("[data-service-share-confirm]").click();
  await expect(page.locator("[data-service-told]")).toBeVisible();
  await shoot(page, "linked-service");
  await page.goto(`/workspaces/${tenant}/events/${eventId}`);
  await expect(page.locator("[data-event-services]")).toContainText("Sunday service");
  await shoot(page, "event-with-service");

  // The team member opens the sheet in Harvest's reader; no download, and no one else gets it.
  const open = async () => { await ruth.goto("/account/serving"); await ruth.getByTestId("serving-row").first().click(); await ruth.locator("[data-serving-order]").click(); };
  await open();
  const order = ruth.locator("[data-serving-service]");
  await expect(order.getByText(/download/i)).toHaveCount(0);
  await expect(order.getByRole("button", { name: "Open amazing-grace.pdf" })).toBeVisible();
  await ruth.screenshot({ path: `${shots}/volunteer-order-phone-light.png` });
  await order.getByRole("button", { name: "Open amazing-grace.pdf" }).click();
  await expect(ruth.locator("[data-file-viewer] canvas[data-pdf-page]")).toHaveCount(1);
  await ruth.screenshot({ path: `${shots}/volunteer-sheet-phone-light.png` });
  const answer = await ruth.request.get(file);
  expect([answer.status(), answer.headers()["content-disposition"], answer.headers()["cache-control"]]).toEqual([200, "inline", "private, no-store"]);
  const stranger = await (await browser.newContext()).newPage();
  await signIn(stranger);
  expect((await stranger.request.get(file)).status()).toBe(404);
});
