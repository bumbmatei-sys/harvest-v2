import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// U04-08: one person's whole way through the free app, with made-up data: find a church, connect with it, join its free community and course,
// continue the course, then get an invitation to serve from that church and answer it. No email is sent. Screenshots go to audit-shots/.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };
const extract = readFileSync("tests/fixtures/map/city.pmtiles");

async function shot(page: Page, name: string) {
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/journey-${name}.png`, animations: "disabled" });
}
async function hydrated(page: Page) {
  await page.waitForFunction(() => { const control = document.querySelector("main button, main input"); return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps")); });
}
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

test("a person finds a church, connects, joins its community and free course, and is invited to serve", async ({ page: person, browser }) => {
  test.setTimeout(600_000);
  const stamp = randomUUID().slice(0, 6), church = `Olive Tree Church ${stamp}`, slug = `first-steps-${stamp}`, name = `Ilie Journey ${stamp}`;

  // The church: a verified directory listing and one published free course.
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), owner = await context.newPage();
  await signIn(owner, `journey-church-${stamp}@example.invalid`);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: church, audience: "church" } })).json()).tenantId as string;
  const open = (value: unknown) => ({ value, visibility: "public" });
  const profile = await owner.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: open(church) },
    locations: [{ name: "Hall", address1: "1 Example Road", city: "Valletta", country: "Malta", primary: true, visibility: "public", latitude: 35.8989, longitude: 14.5137 }] } });
  expect(profile.ok(), await profile.text()).toBe(true);
  expect((await owner.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
  const course = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", slug, title: "First steps of faith", summary: "Two short lessons.", visibility: "unlisted",
    sections: [{ title: "", lessons: [{ title: "Begin", published: true, body: body("Faith begins with trust.") }, { title: "Pray", published: true, body: body("Talk with God.") }] }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${course.id}/state`, { headers, data: { version: course.version, state: "published" } })).status()).toBe(200);
  // Its free community, open for anyone to join.
  const communities = `/api/workspaces/${tenant}/communities`, circle = `olive-circle-${stamp}`;
  const made = await (await owner.request.post(communities, { headers, data: { name: "Olive circle", slug: circle } })).json() as { id: string; version: number };
  const opened = await owner.request.patch(`${communities}/${made.id}`, { headers, data: { version: made.version, allowOpen: true, visibility: "listed", rulesList: ["Be kind."] } });
  expect(opened.ok(), await opened.text()).toBe(true);
  expect((await owner.request.post(`${communities}/${made.id}/publish`, { headers, data: { version: (await opened.json()).version, published: true } })).status()).toBe(200);
  const admin = await discoverAdmin();
  try {
    await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
    await person.route("**/map-dev/city.pmtiles", (route) => {
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
      if (!start) return route.fulfill({ status: 416 });
      const last = Math.min(Number(end), extract.length - 1);
      return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream", headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
    });

    // Find the church and connect with it.
    await signIn(person, `journey-person-${stamp}@example.invalid`);
    await person.goto("/account/churches");
    await hydrated(person);
    await person.getByRole("searchbox", { name: "Search churches" }).fill(church);
    await person.locator("[data-church-map-all]").getByRole("button", { name: "List" }).click();
    const row = person.locator("[data-church-drawer]").getByTestId("church-row").filter({ hasText: church });
    await row.click();
    const profilePage = person.locator("[data-church-page]");
    await expect(profilePage.getByRole("heading", { name: church })).toBeVisible();
    await profilePage.getByRole("button", { name: "Set as my home church" }).click();
    await expect(profilePage.getByText("Your home church")).toBeVisible();
    await shot(person, "1-home-church");

    // Join the free community, after its rules.
    await person.goto(`/communities/${circle}`);
    await hydrated(person);
    await person.getByRole("button", { name: "Join", exact: true }).click();
    const dialog = person.getByRole("dialog", { name: "Join Olive circle" });
    await dialog.getByLabel("I accept the community rules").click();
    await dialog.getByLabel("I confirm I am 18 or older").click();
    await dialog.getByRole("button", { name: "Join", exact: true }).click();
    await expect(person).toHaveURL(new RegExp(`/communities/${circle}/forum$`));
    await person.goto("/account/communities");
    await expect(person.getByRole("link", { name: /Olive circle/ }).filter({ visible: true }).first()).toBeVisible();

    // Join the free course. The church page does not list courses yet, so the person arrives by the course's own link.
    await person.goto(`/courses/${slug}`);
    await hydrated(person);
    await person.getByRole("button", { name: "Enrol for free" }).filter({ visible: true }).first().click();
    await person.waitForURL(`**/courses/${slug}/learn`);
    await hydrated(person);
    const courseScreen = person.locator("[data-phone-course]");
    await courseScreen.locator("[data-phone-course-footer] a").click();
    const lesson = person.locator("[data-phone-lesson]");
    await expect(lesson.getByRole("heading", { level: 1 })).toHaveText("Begin");
    await lesson.locator("[data-phone-lesson-footer]").getByRole("button", { name: "Mark complete" }).click();
    await expect(lesson.locator("[data-phone-lesson-footer]").getByRole("button", { name: "Completed" })).toBeVisible();

    // Come back later through Learning and continue where they stopped.
    await person.goto("/account/learning");
    await hydrated(person);
    await person.locator(`[data-learning-course="${slug}"]`).click();
    await hydrated(person);
    await expect(courseScreen.locator("[data-phone-course-progress]")).toContainText("1 of 2 lessons complete");
    await shot(person, "2-course-progress");
    await courseScreen.locator("[data-phone-course-footer] a").click();
    await expect(lesson.getByRole("heading", { level: 1 })).toHaveText("Pray");

    // Private things of their own: a note, a prayer and a highlighted verse.
    const secret = { note: `Private note ${stamp}`, prayer: `Private prayer ${stamp}` };
    expect((await person.request.post("/api/account/notes", { headers, data: { action: "note", title: secret.note, body: secret.note } })).ok()).toBe(true);
    expect((await person.request.post("/api/account/prayers", { headers, data: { action: "create", title: secret.prayer, body: secret.prayer } })).ok()).toBe(true);
    expect((await person.request.post("/api/account/bible/saved", { headers, data: { kind: "highlight", version: "KJV", range: { book: "JHN", chapter: 3, verse: 16 }, color: "sage" } })).ok()).toBe(true);

    // The person offers to serve (their own profile; the form has its own spec), and the church invites them.
    const saved = await person.request.put("/api/account/minister-profile", { headers, data: { ...blankMinisterProfile(name), visibility: "churches", adult: true, roles: ["teacher"],
      availability: "available", availableUntil: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) } });
    expect(saved.ok(), await saved.text()).toBe(true);
    await owner.goto(`/workspaces/${tenant}/ministers`);
    const list = owner.locator("[data-minister-directory]");
    await list.getByRole("searchbox", { name: /Search/ }).fill(name);
    await list.getByRole("button", { name: new RegExp(name) }).click();
    await owner.getByRole("button", { name: "Invite to serve" }).click();
    const form = owner.locator("[data-invite-form]");
    await form.getByLabel("Role or service").fill("Welcome team");
    await form.getByLabel("Message").fill("Would you help us welcome people on Sundays?");
    await form.getByLabel("From").fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
    await form.getByRole("button", { name: "Continue" }).click();
    await form.getByRole("button", { name: "Send" }).click();
    await expect(owner.locator("[data-invite]")).toContainText("Waiting");

    // The person sees the invitation in their own account and answers it.
    await person.goto("/account/minister");
    const invitation = person.locator("[data-invitation]");
    await expect(invitation).toContainText(church);
    await expect(invitation).toContainText("Welcome team");
    await shot(person, "3-invitation");
    await invitation.getByRole("button", { name: "Accept" }).click();
    await expect(invitation).toContainText("Accepted");

    // The church, which also runs the course and asked them to serve, sees none of it: not the note, prayer, highlight or that it is their home church.
    const seen: string[] = [];
    for (const path of ["contacts", "members", "church-directory", "ministers", "inquiries", `catalog/${course.id}`, "audience", "home"]) {
      const response = await owner.request.get(`/api/workspaces/${tenant}/${path}`);
      if (response.ok()) seen.push(path + " " + await response.text());
    }
    expect(seen.length).toBeGreaterThan(3);
    for (const [path] of [["crm/people"], ["ministers"]]) {
      await owner.goto(`/workspaces/${tenant}/${path}`);
      await expect(owner.locator("main")).toBeVisible();
      seen.push(path + " " + await owner.locator("body").innerText());
    }
    for (const text of seen) {
      for (const value of [secret.note, secret.prayer, "JHN", "John 3:16"]) expect(text, `${text.split(" ")[0]} shows ${value}`).not.toContain(value);
      expect(text, `${text.split(" ")[0]} names their home church`).not.toMatch(/homeChurch|home church/i);
    }
    // The personal routes answer the church's owner with their own things only.
    for (const path of ["notes", "prayers", "bible/saved", "home-church"]) {
      const own = await (await owner.request.get(`/api/account/${path}`)).text();
      for (const value of [secret.note, secret.prayer, "JHN", tenant]) expect(own, path).not.toContain(value);
    }

    // The same on a wide screen: the invitation and the course are there.
    await person.setViewportSize({ width: 1440, height: 900 });
    await person.reload();
    await expect(person.locator("[data-invitation]").first()).toContainText("Accepted");
    await shot(person, "4-invitation-1440");
  } finally {
    await admin.q("update minister_profiles set visibility = 'hidden' where display_name = $1", [name]);
    await admin.end();
    await context.close();
  }
});
