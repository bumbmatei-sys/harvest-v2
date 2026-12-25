import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { addMember, api as call, seedFollowUp } from "./helpers/follow-up";
import { dir, look, send, today } from "./helpers/journey";

// WF-02 (workflows PRD, section 13): a weekly gathering, its volunteers, a consented visitor follow-up, an optional community join and a resource.
// Synthetic records only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const width of [390, 1440]) {
  test(`WF-02 church: a weekly gathering, a volunteer, a visitor who asked, and a group they may join, at ${width}px`, async ({ page, browser }) => {
    test.skip(!process.env.TEST_DATABASE_URL, "seeding associated responses needs the local TEST_DATABASE_URL admin connection");
    test.setTimeout(500_000);
    await mkdir(dir, { recursive: true });
    const size = { width, height: width === 390 ? 844 : 900 };
    await page.setViewportSize(size);
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    // A visitor without an account asks for follow-up through the church's own form, and a case opens from their own consent.
    const { tenantId, root, apiRoot, cases } = await seedFollowUp(page, browser, ["Synthetic Visitor"]);

    // The weekly gathering, its dates made once however often the request is sent.
    const id = randomUUID(), url = `${apiRoot}/events/${id}`, start = Date.now() + 5 * 86_400_000;
    await send(page, "put", url, { version: 0, title: "Sunday gathering", description: "Worship and a shared meal.", timeZone: "Europe/Bucharest", capacity: null, reminderMinutes: null,
      joinUrl: null, location: "12 Main Street", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() });
    await send(page, "patch", url, { action: "publish", version: 1 });
    const repeat = { version: 2, frequency: "weekly", until: new Date(start + 22 * 86_400_000).toISOString().slice(0, 10) };
    await send(page, "post", `${url}/series`, repeat);
    await call(page, "post", `${url}/series`, repeat);
    const dates = (await send(page, "get", `${url}/series`)).series.dates as { id: string }[];
    expect(dates).toHaveLength(4);
    const third = `${apiRoot}/events/${dates[2].id}`;
    await send(page, "patch", third, { action: "cancel", version: (await send(page, "get", third)).version });

    // A volunteer is invited to the gathering's shift, accepts, then says they can't serve; only their own serving opens to them.
    const volunteers = `${apiRoot}/volunteers`;
    const team = (await send(page, "post", volunteers, { action: "role", name: "Welcome team" })).id as string;
    const day = new Date(start).toISOString().slice(0, 10);
    const shift = (await send(page, "post", volunteers, { action: "slot", roleId: team, title: "Sunday welcome", needed: 2, startsAt: `${day}T07:00:00Z`, endsAt: `${day}T09:00:00Z` })).id as string;
    const helperEmail = `journey-helper-${randomUUID()}@example.invalid`;
    await send(page, "post", `${volunteers}/invitations`, { roleId: team, email: helperEmail, slotIds: [shift] });
    const serving = await browser.newContext({ baseURL: origin, viewport: size, reducedMotion: "reduce" });
    try {
      const helper = await serving.newPage();
      await signIn(helper, helperEmail);
      await helper.goto("/account/serving");
      const card = helper.locator('[data-serving-invitation="Welcome team"]');
      await card.getByRole("checkbox").check();
      await card.getByRole("button", { name: "Accept", exact: true }).click();
      const row = helper.locator('[data-serving-shift="Sunday welcome"]');
      await row.getByRole("button", { name: "Can't serve" }).click();
      await expect(row.getByText("Can't serve requested")).toBeVisible();
      await look(helper, "wf02-serving", width);
      expect((await helper.request.get(`${volunteers}?from=${day}&to=${day}`)).status()).toBe(404);
    } finally { await serving.close(); }

    // The visitor's follow-up is there for an owner, and not for a plain member.
    await page.goto(`${root}/connect/follow-up/${cases[0].id}`);
    await expect(page.getByText("Synthetic Visitor").filter({ visible: true }).first()).toBeVisible();
    await look(page, "wf02-follow-up", width);
    const member = await addMember(page, browser, "member", apiRoot);
    try { expect([403, 404]).toContain((await member.page.request.get(`${apiRoot}/followup-cases/${cases[0].id}`)).status()); } finally { await member.context.close(); }

    // A small group anyone may join by their own press, with a sermon course on its shelf; and the gathering's gift.
    const slug = `group-${randomUUID().slice(0, 8)}`;
    const community = await send(page, "post", `${apiRoot}/communities`, { name: "Home group", slug });
    const settings = await send(page, "patch", `${apiRoot}/communities/${community.id}`, { version: community.version, visibility: "listed", allowOpen: true });
    await send(page, "post", `${apiRoot}/communities/${community.id}/publish`, { version: settings.version, published: true });
    const sermon = `sermon-${randomUUID().slice(0, 8)}`;
    const course = await send(page, "post", `${apiRoot}/catalog`, { kind: "course", slug: sermon, title: "Sunday sermon notes", visibility: "unlisted",
      lessons: [{ title: "This week", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Notes from Sunday." }] }] } }] });
    await send(page, "put", `${apiRoot}/catalog/${course.id}/state`, { version: course.version, state: "published" });
    await send(page, "put", `${apiRoot}/communities/${community.id}/catalog/${course.id}`, { position: 0 });
    const joining = await browser.newContext({ baseURL: origin, viewport: size, reducedMotion: "reduce" });
    try {
      const person = await joining.newPage();
      await signIn(person);
      await person.goto(`/communities/${slug}`);
      expect((await person.request.get(`/api/catalog/${sermon}/content`)).status()).toBe(404);
      await person.getByRole("button", { name: "Join", exact: true }).click();
      const dialog = person.getByRole("dialog");
      if (await dialog.count()) { for (const box of await dialog.getByRole("checkbox").all()) await box.click(); await dialog.getByRole("button", { name: "Join", exact: true }).click(); }
      await expect(person).toHaveURL(new RegExp(`/communities/${slug}/(forum|home)$`));
      await look(person, "wf02-joined", width);
      await send(person, "post", `/api/catalog/${sermon}/enrolment`);
      expect((await person.request.get(`/api/catalog/${sermon}/content`)).status()).toBe(200);
    } finally { await joining.close(); }
    await send(page, "post", `${apiRoot}/giving/gifts`, { amountCents: "5000", currency: "USD", giftDate: today(), confirmed: true });
    expect(tenantId).toBeTruthy();
  });
}
