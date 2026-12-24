import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import type { FormDefinition } from "../../src/lib/crm-forms";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

const expect = baseExpect.configure({ timeout: 30_000 });
const headers = { origin };
const guestName = "Office Guest";
const staffName = "Office Staff";
const eventTitle = "Office welcome gathering";
const hour = 3_600_000;

test.use({ colorScheme: "light", reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 60_000 });

async function json<T>(page: Page, method: "get" | "post" | "put" | "patch", path: string, status: number, data?: unknown): Promise<T> {
  const response = await page.request[method](path, { headers, data });
  expect(response.status(), `${method.toUpperCase()} ${path}`).toBe(status);
  return response.json();
}

async function audit(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await settleForAxe(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
}

async function claimFollowUp(guest: Page, email: string, shortCode: string) {
  await guest.goto(`/s/${shortCode}`);
  await guest.getByRole("checkbox", { name: "I would like pastoral follow-up" }).check();
  await guest.getByRole("checkbox", { name: "Send me an invitation to a personal Harvest account" }).check();
  await guest.getByLabel("Email", { exact: true }).fill(email);
  await guest.getByRole("button", { name: "Save test request" }).click();
  await expect(guest.getByRole("heading", { name: "Test request saved" })).toBeVisible();

  // This operator script is restricted to the disposable DB and the local fake mailbox.
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const config = JSON.parse(await readFile(`${mailbox}.connect-worker`, "utf8"));
  await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/drain-connect-invitations.ts"], {
    env: { ...process.env, ...config, NODE_ENV: "test", HARVEST_CONNECT_INTAKE: "synthetic", HARVEST_CONNECT_TEST_MAILBOX: mailbox, BETTER_AUTH_URL: origin },
    timeout: 30_000,
  });
  const letters = (await readFile(mailbox, "utf8")).trim().split("\n").map((line) => JSON.parse(line)) as { to: string; text: string; idempotencyKey?: string }[];
  const token = letters.find((letter) => letter.to === email && letter.idempotencyKey)?.text.match(/\/connect\/claim#token=([a-f0-9]{64})/)?.[1];
  expect(token, "the fake mailbox contains the guest's claim link").toBeDefined();
  await guest.goto(`/connect/claim#token=${token}`);
  await guest.getByRole("button", { name: "Continue securely" }).click();
  await guest.getByRole("button", { name: "Confirm this request for my account" }).click();
  await guest.getByRole("button", { name: "Skip", exact: true }).click(); await expect(guest).toHaveURL(/\/account\/welcome\?from=%2Fc%2F/);
  await expect(guest.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
}

type Contact = { id: string; name: string; sourceKinds: string[] };
type People = { total: number; rows: Contact[] };
type Case = { id: string; contactId: string; assigneeId: string | null; state: string; createdAt: string; stateChangedAt: string };
type Attendance = { event: string; answer: string; createdAt: string; checkedInAt: string; checkinMethod: string };

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`Office exit: RSVP, online check-in and follow-up at ${viewport.width}px`, async ({ page: owner, browser }) => {
    test.setTimeout(600_000);
    await owner.setViewportSize(viewport);
    const contexts = await Promise.all(["guest", "staff", "outsider"].map(() =>
      browser.newContext({ baseURL: origin, viewport, colorScheme: "light", reducedMotion: "reduce" })));
    const [guest, staff, outsider] = await Promise.all(contexts.map((context) => context.newPage()));
    const slug = `office-exit-${randomUUID()}`;
    const email = `${slug}@example.test`;

    try {
      await signIn(owner);
      const { tenantId } = await json<{ tenantId: string }>(owner, "post", "/api/workspaces", 201, { audience: "church", name: "Office Test Ministry" });
      const root = `/workspaces/${tenantId}`;
      const api = `/api${root}`;
      const eventId = randomUUID();
      const eventApi = `${api}/events/${eventId}`;
      const checkIns = `${eventApi}/check-ins`;
      const cases = `${api}/followup-cases`;
      const queue = `${root}/connect/follow-up`;

      await test.step("Owner publishes a community event and the guest joins and RSVPs", async () => {
        const community = await json<{ id: string }>(owner, "post", `${api}/communities`, 201, { name: "Office Circle", slug });
        const communityApi = `${api}/communities/${community.id}`;
        const draft = await json<{ version: number }>(owner, "get", communityApi, 200);
        const listed = await json<{ version: number }>(owner, "patch", communityApi, 200, { version: draft.version, visibility: "listed", allowOpen: true });
        await json(owner, "post", `${communityApi}/publish`, 200, { version: listed.version, published: true });
        const now = Date.now();
        await json(owner, "put", eventApi, 200, {
          version: 0, title: eventTitle, timeZone: "UTC", startsAt: new Date(now + hour).toISOString(),
          endsAt: new Date(now + 2 * hour).toISOString(),
        });
        expect(await json(owner, "put", `${eventApi}/communities/${community.id}`, 200)).toEqual({ linked: true });
        await json(owner, "patch", eventApi, 200, { action: "publish", version: 1 });

        await signIn(guest, email);
        await json(guest, "put", "/api/account/profile", 200, { name: guestName, locale: null, cityRegion: null });
        await guest.goto(`/communities/${slug}`);
        await guest.getByRole("button", { name: "Join", exact: true }).click();
        const join = guest.getByRole("dialog", { name: "Join Office Circle" });
        await join.getByLabel("I confirm I am 18 or older").click();
        await join.getByRole("button", { name: "Join", exact: true }).click();
        await expect(guest).toHaveURL(new RegExp(`/communities/${slug}/forum$`));
        await guest.goto(`/communities/${slug}/events/${eventId}`);
        const going = guest.getByRole("button", { name: "Going", exact: true });
        await going.click();
        await expect(going).toHaveAttribute("aria-pressed", "true");
      });

      const contact = await test.step("One hosted Event registration submission creates one People contact with form provenance", async () => {
        const { id } = await json<{ id: string }>(owner, "post", `${api}/crm/forms`, 201, { template: "event", destination: { type: "people" } });
        const formApi = `${api}/crm/forms/${id}`;
        const { definition } = await json<{ definition: FormDefinition }>(owner, "get", formApi, 200);
        definition.settings.spamCheck = false;
        const saved = await json<{ revision: number }>(owner, "put", formApi, 200, { definition, revision: definition.revision });
        await json(owner, "post", `${formApi}/publication`, 200, { action: "publish", slug, revision: saved.revision });
        const { proof } = await json<{ proof: string }>(guest, "get", `/f/${slug}`, 200);
        const block = (key: string) => {
          const field = definition.blocks.find((item) => item.mapTo === key || item.type === key);
          expect(field, `form field ${key}`).toBeDefined();
          return field!.id;
        };
        expect(await json(guest, "post", `/f/${slug}/submit`, 200, {
          proof, answers: { [block("name")]: guestName, [block("email")]: email, [block("consent")]: "yes" },
        })).toEqual({ accepted: true });
        const people = await json<People>(owner, "get", `${api}/contacts`, 200);
        expect(people.total).toBe(1);
        const [person] = people.rows;
        expect(person.name).toBe(guestName);
        expect(person.sourceKinds).toContain("form");
        await owner.goto(`${root}/crm/people/${person.id}`);
        await expect(owner.getByRole("heading", { name: guestName, exact: true })).toBeVisible();
        await expect(owner.locator("#main-content").getByText("Event registration", { exact: true })).toBeVisible();
        return person;
      });

      const staffEmail = await signIn(staff);
      await json(staff, "put", "/api/account/profile", 200, { name: staffName, locale: null, cityRegion: null });
      await json(owner, "put", `${api}/members`, 200, { email: staffEmail, role: "admin" });
      const { user: { id: staffId } } = await json<{ user: { id: string } }>(staff, "get", "/api/auth/get-session", 200);

      const attendance = await test.step("Staff checks the RSVP in online and attendance persists on the guest's account", async () => {
        await staff.goto(`${root}/events/${eventId}/roster`);
        await staff.getByRole("tab", { name: "Check-in" }).click();
        const counts = staff.locator("[data-checkin-counts]");
        await expect(counts).toHaveText("0 of 1 checked in");
        const response = staff.waitForResponse((result) => result.url().endsWith(checkIns) && result.request().method() === "POST");
        await staff.getByRole("button", { name: `Check in ${guestName}` }).click();
        const applied = await response;
        expect(applied.status()).toBe(200);
        expect(await applied.json()).toMatchObject({ status: "applied", record: { checkedIn: true, method: "tap", name: guestName } });
        await expect(counts).toHaveText("1 of 1 checked in");
        await staff.reload();
        await expect(staff.getByRole("button", { name: `Undo check-in for ${guestName}` })).toHaveAttribute("aria-pressed", "true");
        await audit(staff);

        const data = await json<{ events: Attendance[] }>(guest, "post", "/api/account/data", 200);
        expect(data.events).toEqual([expect.objectContaining({ event: eventTitle, answer: "going", checkinMethod: "tap", checkedInAt: expect.any(String) })]);
        return data.events[0];
      });

      const followUp = await test.step("The same guest verifies a separate Connect request and staff opens and assigns the case", async () => {
        const campaign = await owner.request.post(`${api}/campaigns`, {
          headers: { ...headers, "Idempotency-Key": randomUUID() }, data: { name: "Office follow-up", type: "conference" },
        });
        expect(campaign.status()).toBe(201);
        const connect = `${api}/campaigns/${(await campaign.json()).id}/connect`;
        const form = await json<{ id: string }>(owner, "post", `${connect}/forms`, 201, {
          name: "Office follow-up request", notice: "Synthetic follow-up choices", retentionDays: 1,
          purposes: ["account_communications", "outreach_follow_up"],
          definition: { kind: "connect-intake-v3", syntheticOnly: true, preferredName: true, followUpChannel: "email" },
        });
        const link = await json<{ id: string; shortCode: string }>(owner, "post", `${connect}/links`, 201, { label: "Office follow-up", formVersionId: form.id });
        await json(owner, "post", `${connect}/links/${link.id}/actions`, 200, { action: "publish" });
        await claimFollowUp(guest, email, link.shortCode);

        const people = await json<People>(owner, "get", `${api}/contacts`, 200);
        expect(people.total).toBe(1);
        expect(people.rows).toEqual([expect.objectContaining({ id: contact.id, sourceKinds: expect.arrayContaining(["form", "connect"]) })]);

        await staff.goto(queue);
        // A phone keeps "Open cases" in the list's menu; a computer shows it beside the title.
        if (viewport.width < 1024) await staff.locator("[data-follow-up-menu]:visible").click();
        await staff.getByRole("button", { name: "Open cases", exact: true }).filter({ visible: true }).click();
        if (viewport.width < 1024) await staff.keyboard.press("Escape");
        const caseLink = staff.locator("a[data-case]");
        await expect(caseLink).toHaveCount(1);
        const listing = await json<{ items: Case[] }>(staff, "get", cases, 200);
        expect(listing.items).toEqual([expect.objectContaining({ contactId: contact.id, state: "requested", assigneeId: null })]);
        const [item] = listing.items;
        await caseLink.click();
        await expect(staff.locator("a[data-case-person]:visible")).toHaveAttribute("href", `${root}/crm/people/${contact.id}`);
        // "Assign" on a new request readies it and opens who should look after it.
        await staff.locator("[data-follow-up-case]").getByRole("button", { name: "Assign", exact: true }).filter({ visible: true }).click();
        const assigning = staff.locator('[data-case-sheet="assign"]');
        await assigning.getByLabel("Assign to", { exact: true }).selectOption(staffId);
        await assigning.getByRole("button", { name: "Assign", exact: true }).click();
        await expect(assigning.getByLabel("Reassign to", { exact: true })).toBeVisible();
        await staff.keyboard.press("Escape");
        await expect(staff.getByRole("list", { name: "Case progress" }).locator('[aria-current="step"]')).toContainText("Assigned");
        expect(await json(staff, "get", `${cases}/${item.id}`, 200)).toMatchObject({ state: "assigned", assigneeId: staffId });

        await owner.goto(queue);
        const row = owner.locator(`a[data-case="${item.id}"]`);
        await expect(row).toContainText(staffName);
        await expect(row).toContainText("Assigned");
        await audit(owner);
        return item;
      });

      await test.step("Unassigned and other-ministry accounts receive neutral responses", async () => {
        await json(owner, "put", `${api}/members`, 200, { email, role: "member" });
        await signIn(outsider);
        const other = await json<{ tenantId: string }>(outsider, "post", "/api/workspaces", 201, { audience: "church", name: "Other Office Ministry" });
        const otherApi = `/api/workspaces/${other.tenantId}`;
        const unknown = randomUUID();

        for (const denied of [guest, outsider]) {
          const deniedCheckIn = await json(denied, "get", checkIns, 404);
          expect(deniedCheckIn).toEqual(await json(denied, "get", `${api}/events/${unknown}/check-ins`, 404));
          const deniedCase = await json(denied, "get", `${cases}/${followUp.id}`, 403);
          expect(deniedCase).toEqual(await json(denied, "get", `${cases}/${unknown}`, 403));
        }
        expect(await json(outsider, "get", `${api}/contacts/${contact.id}`, 403))
          .toEqual(await json(outsider, "get", `${api}/contacts/${unknown}`, 403));
        expect(await json(outsider, "get", `${otherApi}/contacts/${contact.id}`, 404))
          .toEqual(await json(outsider, "get", `${otherApi}/contacts/${unknown}`, 404));
        expect(await json(outsider, "get", `${otherApi}/events/${eventId}/check-ins`, 404))
          .toEqual(await json(outsider, "get", `${otherApi}/events/${unknown}/check-ins`, 404));
        expect(await json(outsider, "get", `${otherApi}/followup-cases/${followUp.id}`, 404))
          .toEqual(await json(outsider, "get", `${otherApi}/followup-cases/${unknown}`, 404));
        expect(await json(outsider, "get", `${otherApi}/followup-cases`, 200)).toMatchObject({ items: [] });
        expect(await json(outsider, "get", `${otherApi}/contacts`, 200)).toMatchObject({ total: 0 });
      });

      await test.step("Staff closes the case and the supported event records establish the order", async () => {
        await staff.getByRole("button", { name: "Connected", exact: true }).filter({ visible: true }).click();
        await staff.getByRole("button", { name: "Close case", exact: true }).filter({ visible: true }).click();
        await staff.getByRole("alertdialog").getByRole("button", { name: "Close case" }).click();
        await expect(staff.getByRole("list", { name: "Case events" }).getByRole("listitem")).toHaveText([
          /Closed/, /Assigned/, /Asked for follow-up/,
        ]);
        const closed = await json<Case>(staff, "get", `${cases}/${followUp.id}`, 200);
        expect(closed).toMatchObject({ state: "closed", assigneeId: staffId, contactId: contact.id });
        const timeline = [attendance.createdAt, attendance.checkedInAt, closed.createdAt, closed.stateChangedAt];
        for (let index = 1; index < timeline.length; index++) {
          expect(Date.parse(timeline[index])).toBeGreaterThan(Date.parse(timeline[index - 1]));
        }
      });
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
}
