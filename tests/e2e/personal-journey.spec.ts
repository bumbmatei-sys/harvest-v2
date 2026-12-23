import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";

// U04-08: one person's whole way through the free app, on a phone and on a wide screen, with made-up data: sign up, find a church and make it home,
// join its community, take its free course, register for its event, read the Bible with its plan and accept an invitation to serve. No email leaves the
// test mailbox. Screenshots go to HARVEST_SHOTS_DIR or audit-shots/.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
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

for (const [size, width, height] of [["390", 390, 844], ["1440", 1440, 900]] as const) test(`from sign-up to serving at ${size}`, async ({ page: person, browser }) => {
  test.setTimeout(600_000);
  const wide = width > 1000;
  await person.setViewportSize({ width, height });
  const stamp = randomUUID().slice(0, 6), plan = `Walk with John ${stamp}`, church = `Olive Tree Church ${stamp}`, slug = `first-steps-${stamp}`, name = `Ilie Journey ${stamp}`;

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
  // Its event, placed in that community, and its approved reading plan.
  const eventId = randomUUID(), events = `/api/workspaces/${tenant}/events/${eventId}`, starts = Date.now() + 3 * 86_400_000;
  expect((await owner.request.put(events, { headers, data: { version: 0, title: "Harvest supper", description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + 3_600_000).toISOString() } })).ok()).toBe(true);
  expect((await owner.request.patch(events, { headers, data: { action: "publish", version: 1 } })).ok()).toBe(true);
  expect((await owner.request.put(`${events}/communities/${made.id}`, { headers, data: {} })).ok()).toBe(true);
  const admin = await discoverAdmin();
  try {
    const reading = JSON.stringify({ title: plan, description: "Two short readings.", days: [{ passages: [{ book: "JHN", chapter: 1, verse: 1, endVerse: 14 }] }, { passages: [{ book: "PSA", chapter: 117 }] }] });
    await admin.q("insert into reading_plans (tenant_id, draft, published, status) values ($1, $2, $2, 'approved')", [tenant, reading]);
    await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
    await person.route("**/map-dev/city.pmtiles", (route) => {
      const [, start, end] = /bytes=(\d+)-(\d+)/.exec(route.request().headers()["range"] ?? "") ?? [];
      if (!start) return route.fulfill({ status: 416 });
      const last = Math.min(Number(end), extract.length - 1);
      return route.fulfill({ status: 206, body: extract.subarray(Number(start), last + 1), contentType: "application/octet-stream", headers: { "content-range": `bytes ${start}-${last}/${extract.length}`, "accept-ranges": "bytes" } });
    });

    // Sign up: a new account names itself once and goes on alone.
    const email = `journey-person-${stamp}@example.invalid`;
    await signIn(person, email);
    await person.goto("/account/welcome");
    await expect(person).toHaveURL(/\/account\/onboarding$/);
    await hydrated(person);
    await person.getByLabel("Display name", { exact: true }).fill(name);
    await person.getByRole("button", { name: "Continue", exact: true }).click();
    await person.getByRole("button", { name: "Explore on my own", exact: true }).click();
    await expect(person).toHaveURL(/\/account\/welcome$/);

    // Find the church and connect with it.
    await person.goto("/account/churches");
    await hydrated(person);
    await person.getByRole("searchbox", { name: "Search churches" }).fill(church);
    if (wide) await person.getByRole("list", { name: "Churches" }).getByRole("link", { name: church }).click();
    else {
      await person.locator("[data-church-map-all]").getByRole("button", { name: "List" }).click();
      await person.locator("[data-church-drawer]").getByTestId("church-row").filter({ hasText: church }).click();
    }
    const profilePage = person.locator("[data-church-page]");
    await expect(profilePage.getByRole("heading", { name: church })).toBeVisible();
    await profilePage.getByRole("button", { name: "Set as my home church" }).click();
    await expect(profilePage.getByText("Your home church")).toBeVisible();
    await shot(person, `1-home-church-${size}`);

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
    await expect(person.locator("main").getByText("Olive circle").filter({ visible: true }).first()).toBeVisible();

    // Join the free course. The church page does not list courses yet, so the person arrives by the course's own link.
    await person.goto(`/courses/${slug}`);
    await hydrated(person);
    await person.getByRole("button", { name: "Enrol for free" }).filter({ visible: true }).first().click();
    await person.waitForURL(`**/courses/${slug}/learn`);
    await hydrated(person);
    if (wide) {
      // The wide course screen opens on the first lesson, with the progress beside it.
      await expect(person.getByRole("heading", { name: "Begin", level: 2 })).toBeVisible();
      await person.getByRole("button", { name: "Mark complete" }).click();
      await expect(person.getByText("50% complete")).toBeVisible();
      await person.goto("/account/learning");
      await hydrated(person);
      await person.getByRole("link", { name: /First steps of faith/ }).filter({ visible: true }).first().click();
      await hydrated(person);
      await expect(person.getByRole("heading", { name: "Pray", level: 2 })).toBeVisible();
      await shot(person, `2-course-progress-${size}`);
    } else {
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
      await shot(person, `2-course-progress-${size}`);
      await courseScreen.locator("[data-phone-course-footer] a").click();
      await expect(lesson.getByRole("heading", { level: 1 })).toHaveText("Pray");
    }

    // Register for the church's event, from their own Events.
    await person.goto("/account/events");
    await hydrated(person);
    if (wide) {
      const going = person.locator("[data-personal-events-desktop]").getByRole("button", { name: "Going", exact: true });
      await going.click();
      await expect(going).toHaveAttribute("aria-pressed", "true");
    } else {
      await person.locator("[data-personal-events]").getByRole("button", { name: /Harvest supper/ }).click();
      await person.getByRole("dialog").getByRole("button", { name: "RSVP", exact: true }).click();
      await expect(person.getByRole("dialog").getByRole("button", { name: "Going", exact: true })).toBeVisible();
      await person.getByRole("dialog").getByRole("button", { name: /Close/ }).click();
    }
    await person.goto("/account/events?view=going");
    await expect(person.getByText("Harvest supper").filter({ visible: true }).first()).toBeVisible();
    await shot(person, `3-event-${size}`);

    // Read the Bible with the church's plan.
    await person.goto("/bible/plans");
    await hydrated(person);
    await person.getByRole("link", { name: new RegExp(plan) }).click();
    await person.getByRole("button", { name: "Follow this plan" }).click();
    const day = person.getByRole("button", { name: "Day 1 read" });
    await day.click();
    await expect(day).toHaveAttribute("aria-pressed", "true");
    await expect(person.getByText("1 of 2 days")).toBeVisible();
    await person.getByRole("link", { name: "John 1:1–14" }).click();
    await expect(person.getByText("In the beginning was the Word").filter({ visible: true }).first()).toBeVisible();
    await shot(person, `4-reading-${size}`);

    // Private things of their own: a note, a prayer and a highlighted verse.
    const secret = { note: `Private note ${stamp}`, prayer: `Private prayer ${stamp}` };
    expect((await person.request.post("/api/account/notes", { headers, data: { action: "note", title: secret.note, body: secret.note } })).ok()).toBe(true);
    expect((await person.request.post("/api/account/prayers", { headers, data: { action: "create", title: secret.prayer, body: secret.prayer } })).ok()).toBe(true);
    expect((await person.request.post("/api/account/bible/saved", { headers, data: { kind: "highlight", version: "KJV", range: { book: "JHN", chapter: 3, verse: 16 }, color: "sage" } })).ok()).toBe(true);

    // The church invites them to serve; they open the invitation and accept it.
    const volunteers = `/api/workspaces/${tenant}/volunteers`;
    const post = async (url: string, data: unknown) => { const response = await owner.request.post(url, { headers, data }); expect(response.ok(), await response.text()).toBe(true); return response.json() as Promise<{ id: string }>; };
    const team = await post(volunteers, { action: "role", name: "Welcome team" });
    const sunday = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const shift = await post(volunteers, { action: "slot", roleId: team.id, title: "Sunday welcome", needed: 3, startsAt: `${sunday}T12:00:00Z`, endsAt: `${sunday}T14:00:00Z` });
    await post(`${volunteers}/invitations`, { roleId: team.id, email, slotIds: [shift.id] });
    await person.goto("/account/serving#invitation=synthetic");
    await hydrated(person);
    const invitation = person.locator('[data-serving-invitation="Welcome team"]');
    await expect(invitation).toContainText(church);
    await shot(person, `5-invitation-${size}`);
    await invitation.getByRole("checkbox").check();
    await invitation.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(person.locator('[data-serving-shift="Sunday welcome"]')).toBeVisible();
    await shot(person, `6-serving-${size}`);

    // The church, which also runs the course and asked them to serve, sees none of it: not the note, prayer, highlight or that it is their home church.
    const seen: string[] = [];
    for (const path of ["contacts", "members", "church-directory", "inquiries", `catalog/${course.id}`, "audience", "home"]) {
      const response = await owner.request.get(`/api/workspaces/${tenant}/${path}`);
      if (response.ok()) seen.push(path + " " + await response.text());
    }
    expect(seen.length).toBeGreaterThan(3);
    for (const [path] of [["crm/people"], ["volunteers"]]) {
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

  } finally {
    await admin.end();
    await context.close();
  }
});
