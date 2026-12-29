import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

const expect = baseExpect.configure({ timeout: 25_000 });
test.use({ actionTimeout: 25_000, navigationTimeout: 90_000, reducedMotion: "reduce" });

const hour = 3_600_000;

test("event QR check-in: unstubbed pass issuance, check-in, replay, duplicate conflict, and undo", async ({ page: owner, browser }) => {
  test.setTimeout(360_000);
  const stamp = randomUUID().slice(0, 8);
  await signIn(owner, `w4-checkin-owner-${randomUUID()}@example.invalid`);
  expect((await owner.request.put("/api/account/profile", {
    headers: { origin },
    data: { name: "Check-in Owner", locale: null, cityRegion: null },
  })).ok()).toBe(true);

  const wsRes = await owner.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: `Check-in Church ${stamp}`, audience: "church" },
  });
  expect(wsRes.status()).toBe(201);
  const tenant = ((await wsRes.json()) as { tenantId: string }).tenantId;
  const communitiesApi = `/api/workspaces/${tenant}/communities`;
  const slug = `w4-checkin-${stamp}`;

  const community = (await (await owner.request.post(communitiesApi, {
    headers: { origin },
    data: { name: "Sunday Circle", slug },
  })).json()) as { id: string };
  let current = (await (await owner.request.get(`${communitiesApi}/${community.id}`)).json()) as { version: number };
  current = (await (await owner.request.patch(`${communitiesApi}/${community.id}`, {
    headers: { origin },
    data: { version: current.version, visibility: "listed", allowOpen: true },
  })).json()) as { version: number };
  expect((await owner.request.post(`${communitiesApi}/${community.id}/publish`, {
    headers: { origin },
    data: { version: current.version, published: true },
  })).ok()).toBe(true);

  const eventId = randomUUID();
  const eventsApi = `/api/workspaces/${tenant}/events/${eventId}`;
  const now = Date.now();
  expect((await owner.request.put(eventsApi, {
    headers: { origin },
    data: {
      version: 0,
      title: `Gathering ${stamp}`,
      description: "",
      timeZone: "UTC",
      startsAt: new Date(now + hour).toISOString(),
      endsAt: new Date(now + 3 * hour).toISOString(),
      capacity: null,
      reminderMinutes: null,
      joinUrl: null,
    },
  })).ok()).toBe(true);

  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query(
      "insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3) on conflict do nothing",
      [tenant, eventId, community.id],
    );
  } finally {
    await admin.end();
  }
  expect((await owner.request.patch(eventsApi, { headers: { origin }, data: { action: "publish", version: 1 } })).ok()).toBe(true);

  // Check whether the real check-in endpoints are enabled on this E2E server.
  const listProbe = await owner.request.get(`${eventsApi}/check-ins`);
  test.skip(listProbe.status() === 404, "HARVEST_EVENT_CHECKINS is not enabled on this E2E server");
  expect(listProbe.status()).toBe(200);

  const memberCtx = await browser.newContext({ baseURL: origin });
  const member = await memberCtx.newPage();
  try {
    await signIn(member, `w4-checkin-member-${randomUUID()}@example.invalid`);
    expect((await member.request.put("/api/account/profile", {
      headers: { origin },
      data: { name: "Attendee Example", locale: null, cityRegion: null },
    })).ok()).toBe(true);

    // Member joins the community and RSVPs going.
    await member.goto(`/communities/${slug}`);
    await member.getByRole("button", { name: "Join", exact: true }).click();
    const join = member.getByRole("dialog", { name: "Join Sunday Circle" });
    await join.getByLabel("I confirm I am 18 or older").click();
    await join.getByRole("button", { name: "Join", exact: true }).click();
    await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`));

    expect((await member.request.put(`${eventsApi}/rsvp`, {
      headers: { origin },
      data: { state: "going", expectedVersion: 0 },
    })).status()).toBe(200);

    // 1. Pass issuance: real signed pass token issued to the attending member.
    const passRes = await member.request.get(`${eventsApi}/pass`);
    expect(passRes.status()).toBe(200);
    const { token } = (await passRes.json()) as { token: string; expiresAt: string };
    expect(token.length).toBeGreaterThan(20);

    // 2. QR check-in by owner using the real pass token.
    const scanActionId = randomUUID();
    const checkinRes = await owner.request.post(`${eventsApi}/check-ins`, {
      headers: { origin },
      data: {
        clientActionId: scanActionId,
        action: "check_in",
        passToken: token,
        baseVersion: 0,
        occurredAt: new Date().toISOString(),
      },
    });
    expect(checkinRes.status(), await checkinRes.text()).toBe(200);
    const checkinBody = (await checkinRes.json()) as { status: string; record: { userId: string; checkedIn: boolean; method: string; version: number } };
    expect(checkinBody.status).toBe("applied");
    expect(checkinBody.record).toMatchObject({ checkedIn: true, method: "qr", version: 1 });

    // 3. Idempotent replay with the exact same clientActionId.
    const replayRes = await owner.request.post(`${eventsApi}/check-ins`, {
      headers: { origin },
      data: {
        clientActionId: scanActionId,
        action: "check_in",
        passToken: token,
        baseVersion: 0,
        occurredAt: new Date().toISOString(),
      },
    });
    expect(replayRes.status()).toBe(200);
    expect(((await replayRes.json()) as { status: string }).status).toBe("replayed");

    // 4. Duplicate scan with a fresh clientActionId and stale baseVersion returns 409 conflict.
    const duplicateRes = await owner.request.post(`${eventsApi}/check-ins`, {
      headers: { origin },
      data: {
        clientActionId: randomUUID(),
        action: "check_in",
        passToken: token,
        baseVersion: 0,
        occurredAt: new Date().toISOString(),
      },
    });
    expect(duplicateRes.status()).toBe(409);
    const conflictBody = (await duplicateRes.json()) as { status: string; current: { checkedIn: boolean; version: number } };
    expect(conflictBody).toMatchObject({ status: "conflict", current: { checkedIn: true, version: 1 } });

    // 5. Undo check-in on version 1 brings attendee back to not checked in (version 2).
    const undoRes = await owner.request.post(`${eventsApi}/check-ins`, {
      headers: { origin },
      data: {
        clientActionId: randomUUID(),
        action: "undo",
        userId: checkinBody.record.userId,
        baseVersion: 1,
        occurredAt: new Date().toISOString(),
      },
    });
    expect(undoRes.status(), await undoRes.text()).toBe(200);
    expect(((await undoRes.json()) as { status: string; record: { checkedIn: boolean; version: number } })).toMatchObject({
      status: "applied",
      record: { checkedIn: false, version: 2 },
    });

    const afterList = (await (await owner.request.get(`${eventsApi}/check-ins`)).json()) as { counts: { checkedIn: number; going: number } };
    expect(afterList.counts).toEqual({ checkedIn: 0, going: 1 });
  } finally {
    await memberCtx.close();
  }
});

test("newsletter opt-out: unstubbed unsubscribe updates DB state and excludes subscriber from repeat sends", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const stamp = randomUUID().slice(0, 8);
  const headers = { origin };
  await signIn(page, `w4-optout-owner-${randomUUID()}@example.invalid`);
  const wsRes = await page.request.post("/api/workspaces", {
    headers,
    data: { name: `Optout Church ${stamp}`, audience: "church" },
  });
  expect(wsRes.status()).toBe(201);
  const tenant = ((await wsRes.json()) as { tenantId: string }).tenantId;
  const api = `/api/workspaces/${tenant}`;
  const okJson = async <T>(response: Awaited<ReturnType<typeof page.request.post>>) => {
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()) as T;
  };

  const audience = (await okJson<{ id: string }>(await page.request.post(`${api}/newsletter/audiences`, { headers, data: { name: "Congregation" } }))).id;
  const list = (await okJson<{ id: string }>(await page.request.post(`${api}/newsletter/lists`, { headers, data: { audienceId: audience, name: "Weekly news" } }))).id;
  const contact = (await okJson<{ id: string }>(await page.request.post(`${api}/contacts`, { headers, data: { name: "Maria Optout", email: `maria-${stamp}@example.test`, notes: "" } }))).id;
  await okJson(await page.request.post(`${api}/contacts/${contact}/consents`, {
    headers,
    data: { purpose: "newsletter", channel: "email", status: "granted", noticeVersion: "notice-v1", source: "test", evidence: "Synthetic" },
  }));
  const subscriber = (await okJson<{ id: string }>(await page.request.post(`${api}/newsletter/subscribers`, { headers, data: { contactId: contact } }))).id;
  await okJson(await page.request.put(`${api}/newsletter/lists/${list}/subscribers/${subscriber}`, { headers, data: { state: "subscribed", version: 0 } }));

  const nonce = randomBytes(32).toString("base64url");
  const key = Buffer.from(await readFile(`${process.env.HARVEST_E2E_MAILBOX}.newsletter-key`, "utf8"), "hex");
  const link = `${nonce}.${createHmac("sha256", key).update("newsletter-preference-list").update(":").update(nonce).digest("base64url")}`;
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  let recipientCtx: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  try {
    recipientCtx = await browser.newContext({ baseURL: origin });
    const recipient = await recipientCtx.newPage();
    await admin.query("select set_config('app.newsletter_hint', $1, false), set_config('app.tenant_id', $2, false)", [`m•••-${stamp}@example.test`, tenant]);
    await admin.query(
      `insert into newsletter_preference_tokens (token_hash, tenant_id, subscriber_id, list_id, scope, email_proof, expires_at, suppression_hash, suppression_key_version)
       select public.nl02_hash($1), $2, $3, $4, 'list', public.nl02_hash($1 || ':identifier:' || i.id::text), now() + interval '1 day', repeat('a', 64), '1'
       from contact_identifiers i where i.tenant_id = $2 and i.contact_id = $5 and i.kind = 'email'`,
      [nonce, tenant, subscriber, list, contact],
    );

    // Recipient clicks the real unsubscribe link and confirms opt-out.
    await recipient.goto(`/api/newsletter/unsubscribe?token=${link}`);
    await expect(recipient.getByText(`m•••-${stamp}@example.test`)).toBeVisible();
    await recipient.getByRole("button", { name: "Unsubscribe" }).click();
    await expect(recipient.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();

    // Verify DB state prevents repeat inclusion/send on this list.
    const { rows } = await admin.query(
      "select state from newsletter_subscriptions where tenant_id = $1 and subscriber_id = $2 and list_id = $3",
      [tenant, subscriber, list],
    );
    expect(rows).toEqual([{ state: "unsubscribed" }]);

    // Verify the owner's newsletter list API also reports the subscriber as unsubscribed (excluded from repeat sends).
    const listSubs = await okJson<{ subscribers: { id: string; contactId: string; state: string }[]; nextCursor: string | null }>(
      await page.request.get(`${api}/newsletter/lists/${list}/subscribers`),
    );
    const entry = listSubs.subscribers.find((item) => item.id === subscriber);
    expect(entry).toBeDefined();
    expect(entry!.state).toBe("unsubscribed");

    // Reusing the spent unsubscribe token cannot re-subscribe or mutate state back.
    await recipient.goto(`/api/newsletter/unsubscribe?token=${link}`);
    await expect(recipient.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    const { rows: afterRows } = await admin.query(
      "select state from newsletter_subscriptions where tenant_id = $1 and subscriber_id = $2 and list_id = $3",
      [tenant, subscriber, list],
    );
    expect(afterRows).toEqual([{ state: "unsubscribed" }]);
  } finally {
    await recipientCtx?.close();
    await admin.end();
  }
});
