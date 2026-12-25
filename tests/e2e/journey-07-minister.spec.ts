import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test, type Browser } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { dir, headers, look, send } from "./helpers/journey";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// WF-07 (workflows PRD, section 13): a minister shows their profile to churches only, a verified church invites them, they answer; nothing grants a
// role, nobody else can answer, and a hidden profile is gone. Expiry of an unanswered invitation is in tests/integration/inquiries.test.ts.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

async function someone(browser: Browser, size: { width: number; height: number }, name: string) {
  const context = await browser.newContext({ baseURL: origin, viewport: size, reducedMotion: "reduce" });
  const page = await context.newPage();
  const email = await signIn(page);
  await send(page, "put", "/api/account/profile", { name, locale: null, cityRegion: null });
  return { context, page, email };
}

for (const width of [390, 1440]) {
  test(`WF-07 minister and church: invited, answered and never given a role, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    const size = { width, height: width === 390 ? 844 : 900 }, mark = randomUUID().slice(0, 6);
    await page.setViewportSize(size);
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const church = `Olive Chapel ${mark}`, name = `Ana Teller ${mark}`;
    const tenant = (await send(page, "post", "/api/workspaces", { name: church, audience: "church" })).tenantId as string;
    const api = `/api/workspaces/${tenant}`;
    await send(page, "put", `${api}/profile`, { version: 0, published: true, fields: { name: { value: church, visibility: "public" } },
      locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] });
    await send(page, "put", `${api}/church-directory`, { optedIn: true, publicVenues: true });
    const minister = await someone(browser, size, name), stranger = await someone(browser, size, `Other ${mark}`), admin = await discoverAdmin();
    try {
      const profile = { ...blankMinisterProfile(name), visibility: "churches", adult: true, roles: ["teacher"], availability: "available", availableUntil: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) };
      await send(minister.page, "put", "/api/account/minister-profile", profile);
      // Churches only: an unverified church sees nothing of them.
      expect((await send(page, "get", `${api}/ministers?name=${encodeURIComponent(name)}`)).items).toEqual([]);
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      const found = (await send(page, "get", `${api}/ministers?name=${encodeURIComponent(name)}`)).items as { id: string; name?: string; displayName?: string }[];
      expect(found.length).toBe(1);
      const invite = `${api}/ministers/${found[0].id}/invitation`;
      const ask = { role: "Youth weekend", message: "Would you teach at our youth weekend?" };
      await send(page, "post", invite, ask);

      // Only the person invited can see or answer it.
      const mine = (await send(minister.page, "get", "/api/account/inquiries")) as Record<string, unknown>;
      const text = JSON.stringify(mine);
      expect(text).toContain("Youth weekend");
      const inquiry = text.match(/"id":"([0-9a-f-]{36})"/)![1];
      expect(JSON.stringify(await send(stranger.page, "get", "/api/account/inquiries"))).not.toContain("Youth weekend");
      expect((await stranger.page.request.post(`/api/account/inquiries/${inquiry}`, { headers, data: { action: "accept" } })).status()).toBe(404);

      await minister.page.goto("/account/minister");
      const received = minister.page.locator("[data-invitation]");
      await expect(received).toContainText(church);
      await look(minister.page, "wf07-invitation", width);
      await received.getByRole("button", { name: "Accept" }).click();
      await expect(received).toContainText("Accepted");
      // Accepting gives no role and opens nothing of the church.
      expect((await send(minister.page, "get", "/api/workspaces")) as unknown[]).toEqual([]);
      expect((await minister.page.request.get(`${api}/members`)).status()).toBeGreaterThanOrEqual(400);
      await page.goto(`/workspaces/${tenant}/ministers`);
      await page.getByRole("searchbox", { name: /Search/ }).filter({ visible: true }).first().fill(name);
      await page.getByRole("button", { name: new RegExp(name) }).filter({ visible: true }).first().click();
      await expect(page.locator("[data-invite]")).toContainText("Accepted");
      await look(page, "wf07-church", width);

      // A second invitation is declined; a hidden profile is no longer listed.
      await send(page, "post", invite, ask);
      const again = JSON.stringify(await send(minister.page, "get", "/api/account/inquiries"));
      const ids = [...again.matchAll(/"id":"([0-9a-f-]{36})"/g)].map((match) => match[1]).filter((value) => value !== inquiry);
      await send(minister.page, "post", `/api/account/inquiries/${ids[0]}`, { action: "decline" });
      await send(minister.page, "put", "/api/account/minister-profile", { ...profile, visibility: "hidden" });
      expect((await send(page, "get", `${api}/ministers?name=${encodeURIComponent(name)}`)).items).toEqual([]);
    } finally { await admin.end(); await minister.context.close(); await stranger.context.close(); }
  });
}
