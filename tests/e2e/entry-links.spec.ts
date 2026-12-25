import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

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
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send sign-in code", exact: true }).click();
  await expect(page.getByLabel("Six-digit code", { exact: true })).toBeVisible();
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  await page.getByLabel("Six-digit code", { exact: true }).fill(code);
}

const ministries = async (page: Page) => (await (await page.request.get("/api/workspaces")).json() as { tenantId: string }[]).map((w) => w.tenantId);
const accept = (page: Page) => page.getByRole("button", { name: "Accept invitation" }).click();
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
    await accept(other.page);
    await heading(other.page, "Invitation not found");
    expect(await ministries(other.page)).toEqual([]);

    // New person, signed out: through sign-in and back to the invitation, with nothing accepted by opening it.
    await fresh.page.goto(first.acceptUrl);
    await expect(fresh.page).toHaveURL(/\/sign-in\?next=%2Finvitations%2Faccept$/);
    await signInHere(fresh.page, newEmail);
    await expect(fresh.page).toHaveURL(/\/invitations\/accept$/);
    await heading(fresh.page, "Join this ministry?");
    expect(await ministries(fresh.page)).toEqual([]);

    // Return later: they leave without answering; the same link still works.
    await fresh.page.goto("about:blank");
    await fresh.page.goto(first.acceptUrl);
    await accept(fresh.page);
    await heading(fresh.page, "Invitation accepted");
    await fresh.page.getByRole("link", { name: "Open ministry" }).click();
    await expect(fresh.page).toHaveURL(new RegExp(`/workspaces/${tenant}`));

    // Already accepted: nothing happens twice.
    await fresh.page.goto(first.acceptUrl);
    await accept(fresh.page);
    await heading(fresh.page, "Invitation not found");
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
    await accept(other.page);
    await heading(other.page, "Invitation expired");
    expect(await ministries(other.page)).toEqual([]);
    const third = await invite(otherEmail);
    await other.page.goto("about:blank");
    await other.page.goto(third.acceptUrl);
    await accept(other.page);
    await heading(other.page, "Invitation accepted");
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
