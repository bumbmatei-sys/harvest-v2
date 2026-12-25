import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { dir, headers, look, send } from "./helpers/journey";

// WF-06 (workflows PRD, section 13): a person finds a church without an account or a location, follows nothing by looking, joins and learns by their
// own press, and keeps private notes private. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`WF-06 believer: discover, join, learn and keep private notes, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    const size = { width, height: width === 390 ? 844 : 900 };
    await page.setViewportSize(size);
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const church = `Riverside Chapel ${randomUUID().slice(0, 4)}`;
    const tenant = (await send(page, "post", "/api/workspaces", { name: church, audience: "church" })).tenantId as string;
    const api = `/api/workspaces/${tenant}`;
    await send(page, "put", `${api}/profile`, { version: 0, published: true, fields: { name: { value: church, visibility: "public" } },
      locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] });
    await send(page, "put", `${api}/church-directory`, { optedIn: true, publicVenues: true });
    const admin = await discoverAdmin();
    await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
    const slug = `newcomers-${randomUUID().slice(0, 8)}`;
    const community = await send(page, "post", `${api}/communities`, { name: "Newcomers", slug });
    const settings = await send(page, "patch", `${api}/communities/${community.id}`, { version: community.version, visibility: "listed", allowOpen: true });
    await send(page, "post", `${api}/communities/${community.id}/publish`, { version: settings.version, published: true });

    const context = await browser.newContext({ baseURL: origin, viewport: size, reducedMotion: "reduce" });
    try {
      const person = await context.newPage();
      // No account is needed for a public page, or to read what a listed church made public.
      expect((await person.request.get(`/api/public/churches/${tenant}`)).status()).toBe(200);
      expect((await person.goto(`/communities/${slug}`))?.status()).toBe(200);
      await expect(person).toHaveURL(new RegExp(`/communities/${slug}$`));

      await signIn(person);
      // The browser refuses the location: the screen says so and the list still works.
      await person.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, refused) => refused?.({ code: 1, message: "denied" } as GeolocationPositionError); });
      await person.goto("/account/churches");
      const list = person.getByRole("button", { name: "List", exact: true });
      await expect(async () => {
        if (await list.isVisible()) await list.click({ timeout: 2_000 });
        await person.getByRole("button", { name: "Use my location" }).filter({ visible: true }).first().click({ timeout: 3_000 });
        await expect(person.getByText("Your location is not available").filter({ visible: true }).first()).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
      await expect(person.getByText(church).filter({ visible: true }).first()).toBeVisible();
      await look(person, "wf06-churches", width);

      // Looking chose nothing; joining is their own press.
      await person.goto(`/account/churches/${tenant}`);
      await expect(person.locator("[data-church-page]")).toContainText(church);
      expect((await (await person.request.get(`/api/account/churches/${tenant}`)).json()).church.home).toBe(false);
      await person.goto(`/communities/${slug}`);
      await person.getByRole("button", { name: "Join", exact: true }).click();
      const dialog = person.getByRole("dialog");
      if (await dialog.count()) { for (const box of await dialog.getByRole("checkbox").all()) await box.click(); await dialog.getByRole("button", { name: "Join", exact: true }).click(); }
      await expect(person).toHaveURL(new RegExp(`/communities/${slug}/(forum|home)$`));

      // A private note is theirs alone: the ministry they joined cannot read it.
      const secret = `Private ${randomUUID()}`;
      const note = await send(person, "post", "/api/account/notes", { action: "note", title: "Sunday", body: secret });
      await person.goto("/account/notes");
      await expect(person.getByText("Sunday").filter({ visible: true }).first()).toBeVisible();
      await look(person, "wf06-notes", width);
      expect(await (await page.request.get("/api/account/notes")).text()).not.toContain(secret);
      expect((await page.request.post("/api/account/notes", { headers, data: { action: "delete", id: note.id, version: note.version ?? 1 } })).ok()).toBe(false);

      // Leaving takes them out; the note stays with them.
      await send(person, "post", `/api/communities/${slug}/leave`);
      expect((await person.request.get(`/api/communities/${slug}/posts`)).status()).toBeGreaterThanOrEqual(400);
      expect(await (await person.request.get("/api/account/notes")).text()).toContain("Sunday");
    } finally { await context.close(); await admin.end(); }
  });
}
