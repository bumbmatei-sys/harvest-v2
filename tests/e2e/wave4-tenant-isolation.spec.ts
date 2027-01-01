import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { ministryOwnedBy } from "./helpers/ministry";

const expect = baseExpect.configure({ timeout: 25_000 });
test.use({ actionTimeout: 25_000, navigationTimeout: 90_000, reducedMotion: "reduce" });

test("tenant isolation: direct URL swaps across ministries return 404/refused with zero data bleed", async ({ page: ownerA, browser }) => {
  test.setTimeout(300_000);
  const stamp = randomUUID().slice(0, 8);
  const contactName = `Alpha Secret Person ${stamp}`;
  const contactEmail = `alpha-secret-${stamp}@example.test`;
  const campaignName = `Alpha Secret Campaign ${stamp}`;
  const newsletterName = `Alpha Secret Dispatch ${stamp}`;

  await signIn(ownerA, `w4-iso-a-${randomUUID()}@example.invalid`);
  const createdA = await ownerA.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: `Alpha Ministry ${stamp}`, audience: "church" },
  });
  expect(createdA.status()).toBe(201);
  const tenantA = ((await createdA.json()) as { tenantId: string }).tenantId;
  const apiA = `/api/workspaces/${tenantA}`;

  // Seed representative records in Ministry A.
  const contactRes = await ownerA.request.post(`${apiA}/contacts`, {
    headers: { origin },
    data: { name: contactName, email: contactEmail, notes: `Private note ${stamp}` },
  });
  expect(contactRes.status(), await contactRes.text()).toBeLessThan(300);

  const campaignRes = await ownerA.request.post(`${apiA}/campaigns`, {
    headers: { origin, "Idempotency-Key": randomUUID() },
    data: { name: campaignName, type: "conference" },
  });
  expect(campaignRes.status(), await campaignRes.text()).toBeLessThan(300);

  const newsletterRes = await ownerA.request.post(`${apiA}/newsletter/campaigns`, {
    headers: { origin },
    data: {
      name: newsletterName,
      subject: `Subject ${newsletterName}`,
      preheader: null,
      selection: { listIds: [], segmentIds: [] },
      starterId: "ministry-update",
    },
  });
  expect(newsletterRes.status(), await newsletterRes.text()).toBeLessThan(300);

  // Second separate synthetic owner with their own separate ministry.
  const contextB = await browser.newContext({ baseURL: origin });
  const ownerB = await contextB.newPage();
  try {
    await signIn(ownerB, `w4-iso-b-${randomUUID()}@example.invalid`);
    const createdB = await ownerB.request.post("/api/workspaces", {
      headers: { origin },
      data: { name: `Beta Ministry ${stamp}`, audience: "church" },
    });
    expect(createdB.status()).toBe(201);
    const tenantB = ((await createdB.json()) as { tenantId: string }).tenantId;
    expect(tenantB).not.toBe(tenantA);

    // Direct API swaps across tenants must fail closed (403 or 404).
    for (const endpoint of [
      `${apiA}/contacts`,
      `${apiA}/campaigns`,
      `${apiA}/newsletter/campaigns`,
      `${apiA}/profile`,
    ]) {
      const res = await ownerB.request.get(endpoint);
      expect([403, 404], `GET ${endpoint} as foreign owner`).toContain(res.status());
      const body = await res.text();
      expect(body).not.toContain(contactName);
      expect(body).not.toContain(contactEmail);
      expect(body).not.toContain(campaignName);
      expect(body).not.toContain(newsletterName);
    }

    // Direct UI URL swaps across representative routes must refuse access with zero data bleed.
    for (const route of [
      `/workspaces/${tenantA}/contacts`,
      `/workspaces/${tenantA}/campaigns`,
      `/workspaces/${tenantA}/newsletter/campaigns`,
      `/workspaces/${tenantA}/settings`,
    ]) {
      const response = await ownerB.goto(route);
      const status = response?.status() ?? 0;
      const read = () => ownerB.locator("body").innerText();
      // Next.js App Router returns 404 or redirects away from the unauthorized workspace. The refusal is streamed in, so the screen can be blank for a moment after load.
      await expect.poll(async () => status === 404 || !ownerB.url().includes(`/workspaces/${tenantA}/`) || /not found|couldn.t find|no access|access denied|doesn.t have access|no longer in|no longer a member/i.test(await read()),
        { message: `route ${route} should be refused (status=${status})` }).toBe(true);
      // Neither the settled screen nor anything the server sent may hold a record of the other ministry, shown or not.
      for (const [where, text] of [["screen", await read()], ["server answer", await (await ownerB.request.get(route)).text()]]) {
        expect(text, `contact leaked on ${route} (${where})`).not.toContain(contactName);
        expect(text, `email leaked on ${route} (${where})`).not.toContain(contactEmail);
        expect(text, `campaign leaked on ${route} (${where})`).not.toContain(campaignName);
        expect(text, `newsletter leaked on ${route} (${where})`).not.toContain(newsletterName);
      }
    }
  } finally {
    await contextB.close();
  }
});

test("revoked admin: downgrading and removing an admin in Tab A blocks subsequent mutations in Tab B", async ({ browser }) => {
  test.setTimeout(300_000);
  const stamp = randomUUID().slice(0, 8);
  const adminEmail = `w4-admin-${randomUUID()}@example.invalid`;

  // Sign in the target admin first so the user account exists before adding to the ministry.
  let contextB: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  let contextA: Awaited<ReturnType<typeof browser.newContext>> | undefined;

  try {
    contextB = await browser.newContext({ baseURL: origin });
    const tabB = await contextB.newPage();
    contextA = await browser.newContext({ baseURL: origin });
    const tabA = await contextA.newPage();
    await signIn(tabB, adminEmail);
    const meRes = await tabB.request.get("/api/account/profile");
    expect(meRes.status()).toBe(200);

    // Owner creates the ministry in Tab A and adds adminEmail as admin.
    await signIn(tabA, `w4-owner-${randomUUID()}@example.invalid`);
    const created = await tabA.request.post("/api/workspaces", {
      headers: { origin },
      data: { name: `Revocation Church ${stamp}`, audience: "church" },
    });
    expect(created.status()).toBe(201);
    const tenantId = ((await created.json()) as { tenantId: string }).tenantId;
    const api = `/api/workspaces/${tenantId}`;

    const added = await tabA.request.put(`${api}/members`, {
      headers: { origin },
      data: { email: adminEmail, role: "admin" },
    });
    expect(added.status(), await added.text()).toBe(200);
    const adminUserId = ((await added.json()) as { userId?: string }).userId;

    // Sanity check: while admin, Tab B can open the workspace and mutate records.
    const beforeCheck = await tabB.request.post(`${api}/contacts`, {
      headers: { origin },
      data: { name: `Allowed Before Revoke ${stamp}`, email: `before-${stamp}@example.test`, notes: "" },
    });
    expect(beforeCheck.status(), await beforeCheck.text()).toBeLessThan(300);

    await tabB.goto(`/workspaces/${tenantId}/contacts`);
    await expect(tabB.locator("body")).toContainText(`Allowed Before Revoke ${stamp}`);

    // Tab A downgrades the admin to viewer.
    const downgraded = await tabA.request.put(`${api}/members`, {
      headers: { origin },
      data: { email: adminEmail, role: "viewer" },
    });
    expect(downgraded.status(), await downgraded.text()).toBe(200);

    // Tab B's subsequent mutations must be blocked immediately.
    const blockedContact = await tabB.request.post(`${api}/contacts`, {
      headers: { origin },
      data: { name: `Blocked After Downgrade ${stamp}`, email: `blocked-${stamp}@example.test`, notes: "" },
    });
    expect([403, 404]).toContain(blockedContact.status());

    const blockedNewsletter = await tabB.request.post(`${api}/newsletter/campaigns`, {
      headers: { origin },
      data: {
        name: `Blocked Dispatch ${stamp}`,
        subject: "Should fail",
        preheader: null,
        selection: { listIds: [], segmentIds: [] },
        starterId: "ministry-update",
      },
    });
    expect([403, 404]).toContain(blockedNewsletter.status());

    // Tab A removes the member completely.
    expect(adminUserId).toBeTruthy();
    const removed = await tabA.request.delete(`${api}/members/${adminUserId}`, { headers: { origin } });
    expect(removed.status(), await removed.text()).toBe(200);

    // Once removed, even reading the tenant's contacts API or navigating must fail closed.
    const readAfterRemove = await tabB.request.get(`${api}/contacts`);
    expect([403, 404]).toContain(readAfterRemove.status());

    const pageAfterRemove = await tabB.goto(`/workspaces/${tenantId}/contacts`);
    const status = pageAfterRemove?.status() ?? 0;
    const read = () => tabB.locator("body").innerText();
    // The refusal is streamed in, so the screen can be blank for a moment after load.
    await expect.poll(async () => status === 404 || !tabB.url().includes(`/workspaces/${tenantId}/`) || /not found|couldn.t find|no access|access denied|doesn.t have access|no longer in|no longer a member/i.test(await read()),
      { message: `the removed admin should be refused (status=${status})` }).toBe(true);
    // Neither the settled screen nor anything the server sent may hold the record, shown or not.
    expect(await read(), "screen").not.toContain(`Allowed Before Revoke ${stamp}`);
    expect(await (await tabB.request.get(`/workspaces/${tenantId}/contacts`)).text(), "server answer").not.toContain(`Allowed Before Revoke ${stamp}`);

    // Confirm ministryOwnedBy helper also yields an isolated tenant for this user.
    const secondTenant = await ministryOwnedBy(browser, adminEmail, `Second Ministry ${stamp}`);
    expect(secondTenant).not.toBe(tenantId);
  } finally {
    await contextA?.close();
    await contextB?.close();
  }
});
