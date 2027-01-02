import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn, ownAddress } from "./helpers/session";

// U09-01 and U09-06: a link from outside lands where it points, for a new person and an existing one, now or later,
// never in a general first run; opening it changes nothing by itself; used, expired and wrong-account links say so.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

async function visitor(browser: Browser, errors: string[], email: string) {
  const [a, b, c] = createHash("sha256").update(email).digest();
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": `10.${a}.${b}.${c}` } });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page };
}

/** The sign-in page itself, as a person uses it: the address they came from is kept by the page, not by the test. */
async function signInHere(page: Page, email: string) {
  await ownAddress(page);
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Six-digit code", { exact: true })).toBeVisible();
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  await page.getByLabel("Six-digit code", { exact: true }).fill(code);
  // Signed in: wait until the next page is there and its streamed pieces are in place (helpers/test.ts).
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}

const ministries = async (page: Page) => (await (await page.request.get("/api/workspaces")).json() as { tenantId: string }[]).map((w) => w.tenantId);
const accept = (page: Page) => page.getByRole("button", { name: "Join", exact: true }).click();
const heading = (page: Page, name: string) => expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 60_000 });

test("a team invitation: new person, return later, existing person, already accepted, expired and wrong account", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  await signIn(page, `entry-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Mission", audience: "church" } })).json()).tenantId as string;
  const invite = async (email: string) => {
    const response = await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role: "member", grants: {} } });
    expect(response.status()).toBe(201);
    return await response.json() as { id: string; acceptUrl: string };
  };
  const newEmail = `entry-new-${randomUUID()}@example.invalid`, otherEmail = `entry-other-${randomUUID()}@example.invalid`;
  const first = await invite(newEmail);
  const fresh = await visitor(browser, errors, newEmail), other = await visitor(browser, errors, otherEmail);
  try {
    // Wrong account: someone else holding the link is refused and joins nothing.
    await signIn(other.page, otherEmail);
    await other.page.goto(first.acceptUrl);
    await heading(other.page, "This invitation is for another account");
    await expect(other.page.getByRole("button", { name: "Join", exact: true })).toHaveCount(0);
    expect(await ministries(other.page)).toEqual([]);

    // New person, signed out: through sign-in and back to the invitation, with nothing accepted by opening it.
    await fresh.page.goto(first.acceptUrl);
    await fresh.page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(fresh.page).toHaveURL(/\/sign-in\?next=%2Finvitations%2Faccept$/);
    await signInHere(fresh.page, newEmail);
    await expect(fresh.page).toHaveURL(/\/invitations\/accept$/);
    await heading(fresh.page, "Hope Mission invites you to the team");
    expect(await ministries(fresh.page)).toEqual([]);

    // Return later: they leave without answering; the same link still works.
    await fresh.page.goto("about:blank");
    await fresh.page.goto(first.acceptUrl);
    await accept(fresh.page);
    await heading(fresh.page, "You joined");
    await fresh.page.getByRole("link", { name: "Open ministry" }).click();
    await expect(fresh.page).toHaveURL(new RegExp(`/workspaces/${tenant}`));

    // Already accepted: nothing happens twice.
    await fresh.page.goto(first.acceptUrl);
    await heading(fresh.page, "This invitation can't be used");
    expect(await ministries(fresh.page)).toEqual([tenant]);

    // Existing person, expired link first, then a good one.
    const second = await invite(otherEmail);
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try {
      await admin.query("update workspace_invitations set created_at = created_at - interval '15 days', expires_at = expires_at - interval '15 days' where id=$1", [second.id]);
    } finally { await admin.end(); }
    await other.page.goto("about:blank");
    await other.page.goto(second.acceptUrl);
    await heading(other.page, "This invitation can't be used");
    expect(await ministries(other.page)).toEqual([]);
    const third = await invite(otherEmail);
    await other.page.goto("about:blank");
    await other.page.goto(third.acceptUrl);
    await accept(other.page);
    await heading(other.page, "You joined");
    expect(await ministries(other.page)).toEqual([tenant]);
    expect(errors).toEqual([]);
  } finally { await fresh.context.close(); await other.context.close(); }
});

test("a community QR link: new and existing people land on the community, not in a first run; closed links are not found", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  await signIn(page, `entry-host-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/communities`, slug = `entry-${Date.now().toString(36)}`;
  const { id } = await (await page.request.post(api, { headers, data: { name: "Entry Study", slug } })).json() as { id: string };
  const version = async () => (await (await page.request.get(`${api}/${id}`)).json() as { version: number }).version;
  const patched = await page.request.patch(`${api}/${id}`, { headers, data: { version: await version(), allowOpen: true, visibility: "unlisted", rulesList: ["Be kind."] } });
  expect(patched.status()).toBe(200);
  const publish = async (published: boolean) => expect((await page.request.post(`${api}/${id}/publish`, { headers, data: { version: await version(), published } })).status()).toBe(200);
  await publish(true);
  // The shape of a printed code; it names a page, never a person.
  const link = `/communities/${slug}?qr=${"ab12".repeat(8)}`;
  const at = new RegExp(`/communities/${slug}\\?qr=${"ab12".repeat(8)}$`);

  for (const [kind, known] of [["new", false], ["existing", true]] as const) {
    const email = `entry-${kind}-${randomUUID()}@example.invalid`;
    const person = await visitor(browser, errors, email);
    try {
      if (known) { await signIn(person.page, email); await person.context.clearCookies(); }
      await person.page.goto(link);
      await person.page.getByRole("link", { name: "Join", exact: true }).click();
      await expect(person.page).toHaveURL(/\/sign-in\?personal=1&next=/);
      // A code was sent a moment ago for the existing person: move this disposable database's clock past the wait.
      if (known) {
        const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
        await admin.connect();
        try { await admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds' where email = $1", [email]); } finally { await admin.end(); }
      }
      await signInHere(person.page, email);
      await expect(person.page).toHaveURL(at);
      // Signing in joins nothing: joining is its own press, with the rules.
      await expect(person.page.getByRole("button", { name: "Join", exact: true })).toBeVisible();
      await expect(person.page.locator("[data-onboarding]")).toHaveCount(0);
      // Return later, signed in: the same link, the same place.
      await person.page.goto("about:blank");
      await person.page.goto(link);
      await person.page.getByRole("button", { name: "Join", exact: true }).click();
      const dialog = person.page.getByRole("dialog");
      for (const box of await dialog.getByRole("checkbox").all()) await box.click();
      await dialog.getByRole("button", { name: "Join", exact: true }).click();
      await expect(person.page).toHaveURL(new RegExp(`/communities/${slug}/(forum|home)$`));
      // Already joined: the link offers the way in, not a second join.
      await person.page.goto(link);
      await expect(person.page.getByRole("link", { name: "Open", exact: true })).toBeVisible();
    } finally { await person.context.close(); }
  }

  // Closed: an unpublished community's link is not found, for a signed-out visitor too.
  await publish(false);
  const late = await visitor(browser, errors, "entry-late@example.invalid");
  try { expect((await late.page.goto(link))?.status()).toBe(404); } finally { await late.context.close(); }
  expect(errors).toEqual([]);
});

/** Signs in on the page as a new or an existing person; the existing one signed in a moment ago, so this disposable database's clock moves past the wait. */
async function arrive(page: Page, email: string, known: boolean) {
  if (known) {
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try { await admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds' where email = $1", [email]); } finally { await admin.end(); }
  }
  await signInHere(page, email);
}
const sizes = [["new", false, 390, 844], ["existing", true, 1440, 900]] as const;
/** A link whose target was withdrawn: the page says so and offers a way on. */
async function gone(page: Page, link: string) {
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to home" }).click();
  await expect(page).not.toHaveURL(new RegExp(`${link}$`));
}

test("a course link: new and existing people come back to the course, enrol only by their own press, and a withdrawn course says so", async ({ page, browser }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  await signIn(page, `entry-teacher-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/catalog`, slug = `entry-course-${Date.now().toString(36)}`, link = `/courses/${slug}`;
  const course = await (await page.request.post(api, { headers, data: { kind: "course", slug, title: "First steps", summary: "Two short lessons.", visibility: "listed",
    lessons: [{ title: "Welcome", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Welcome." }] }] }, published: true }] } })).json() as { id: string; version: number };
  const live = await page.request.put(`${api}/${course.id}/state`, { headers, data: { version: course.version, state: "published" } });
  expect(live.status()).toBe(200);
  const version = ((await live.json()) as { version: number }).version;

  for (const [kind, known, width, height] of sizes) {
    const email = `entry-course-${kind}-${randomUUID()}@example.invalid`;
    const person = await visitor(browser, errors, email);
    try {
      await person.page.setViewportSize({ width, height });
      if (known) { await signIn(person.page, email); await person.context.clearCookies(); }
      await person.page.goto(link);
      // A phone keeps the action in the bar at the bottom, a computer in the card beside the course.
      const action = person.page.locator(width < 1024 ? "[data-course-footer]" : "[data-course-card]");
      await action.getByRole("link", { name: "Start for free" }).click();
      await expect(person.page).toHaveURL(new RegExp(`/sign-in\\?personal=1&next=${encodeURIComponent(link)}$`));
      await arrive(person.page, email, known);
      // Back on the course, in no first run, and not enrolled: enrolling is their own press.
      await expect(person.page).toHaveURL(new RegExp(`${link}$`));
      await expect(person.page.locator("[data-onboarding]")).toHaveCount(0);
      expect((await person.page.request.get(`/api/catalog/${slug}/content`)).status()).toBe(404);
      // Return later: the same link, the same place, then the press.
      await person.page.goto("about:blank");
      await person.page.goto(link);
      await action.getByRole("button", { name: "Start for free" }).click();
      await expect(person.page).toHaveURL(new RegExp(`${link}/learn`));
      expect((await person.page.request.get(`/api/catalog/${slug}/content`)).status()).toBe(200);
    } finally { await person.context.close(); }
  }

  // The lessons link, signed out, returns to the lessons; someone not enrolled lands on the course page instead.
  const later = `entry-course-later-${randomUUID()}@example.invalid`;
  const third = await visitor(browser, errors, later);
  try {
    await third.page.goto(`${link}/learn`);
    await expect(third.page).toHaveURL(/\/sign-in\?personal=1&next=/);
    await arrive(third.page, later, false);
    await expect(third.page).toHaveURL(new RegExp(`${link}$`));

    // Withdrawn: a signed-in person and a visitor are both told, with a way on; an old sign-in address still returns there and nowhere else.
    expect((await page.request.put(`${api}/${course.id}/state`, { headers, data: { version, state: "draft" } })).status()).toBe(200);
    await gone(third.page, link);
  } finally { await third.context.close(); }
  const late = await visitor(browser, errors, "entry-course-late@example.invalid");
  try { await gone(late.page, link); } finally { await late.context.close(); }
  expect(errors).toEqual([]);
});

test("a church profile link: new and existing people come back to the church, choose nothing by opening it, and a delisted church says so", async ({ page, browser }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  await signIn(page, `entry-pastor-${randomUUID()}@example.invalid`);
  const church = `Entry Chapel ${randomUUID().slice(0, 4)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: church, audience: "church" } })).json()).tenantId as string;
  expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: church, visibility: "public" } },
    locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] } })).ok()).toBe(true);
  expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);
  const admin = await discoverAdmin();
  await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
  const link = `/account/churches/${tenant}`;
  const mine = async (person: Page) => (await (await person.request.get(`/api/account/churches/${tenant}`)).json() as { church: { home: boolean }; following?: boolean });

  for (const [kind, known, width, height] of sizes) {
    const email = `entry-church-${kind}-${randomUUID()}@example.invalid`;
    const person = await visitor(browser, errors, email);
    try {
      await person.page.setViewportSize({ width, height });
      if (known) { await signIn(person.page, email); await person.context.clearCookies(); }
      await person.page.goto(link);
      await expect(person.page).toHaveURL(new RegExp(`/sign-in\\?personal=1&next=${encodeURIComponent(link)}$`));
      await arrive(person.page, email, known);
      await expect(person.page).toHaveURL(new RegExp(`${link}$`));
      await expect(person.page.locator("[data-church-page]")).toContainText(church);
      await expect(person.page.locator("[data-onboarding]")).toHaveCount(0);
      // Opening it chose nothing: not their home church, not followed.
      const now = await mine(person.page);
      expect([now.church.home, now.following ?? false]).toEqual([false, false]);
      await person.page.goto("about:blank");
      await person.page.goto(link);
      await expect(person.page.locator("[data-church-page]")).toContainText(church);
    } finally { await person.context.close(); }
  }

  // Delisted: told, with a way on, signed in or after signing in.
  expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: false } })).ok()).toBe(true);
  const email = `entry-church-late-${randomUUID()}@example.invalid`;
  const late = await visitor(browser, errors, email);
  try {
    await late.page.goto(link);
    await arrive(late.page, email, false);
    await expect(late.page).toHaveURL(new RegExp(`${link}$`));
    await gone(late.page, link);
  } finally { await late.context.close(); }
  // No return address leads to another site, whatever shape it is given. Each from its own address, so the code limit is not what is tested.
  for (const next of ["https://elsewhere.example.test", "//elsewhere.example.test", `${link}/../../../\\elsewhere.example.test`, `https://elsewhere.example.test${link}`]) {
    const other = `entry-away-${randomUUID()}@example.invalid`, away = await visitor(browser, errors, other);
    try {
      await away.page.goto(`/sign-in?personal=1&next=${encodeURIComponent(next)}`);
      await arrive(away.page, other, false);
      // A new account with no address to return to goes to the free app (its Home or first steps), on this site.
      await expect(away.page).toHaveURL(new RegExp(`^${origin}/account/`));
    } finally { await away.context.close(); }
  }
  expect(errors).toEqual([]);
});
