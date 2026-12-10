import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET as giftsRoute } from "../../src/app/api/workspaces/[tenantId]/giving/gifts/route";
import * as permissions from "../../src/lib/permissions";
import { changeMemberAccess } from "../../src/server/access";
import { createContact } from "../../src/server/contacts";
import { correctGeneralGift, createFundraising, recordGeneralGift, recordGift, recordPledge } from "../../src/server/fundraising";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => fixture.db }));
vi.mock("../../src/server/auth-instance", () => ({
  getAuth: () => ({ api: { getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-user");
    return id ? { user: { id } } : null;
  } } }),
}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;

const getGifts = (user: string, tenantId = people.tenant, query = "") =>
  giftsRoute(new Request(`https://example.invalid/api/workspaces/${tenantId}/giving/gifts${query}`, {
    headers: { "x-test-user": user },
  }), { params: Promise.resolve({ tenantId }) });

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "gifts-list", "example.invalid");
}, 120_000);
afterAll(async () => { await fixture?.close(); });

it("pages general and pledge gifts with donor names, payment details, and refund or correction reasons", async () => {
  const { db } = fixture;
  const { owner, admin, member, viewer, outsider, tenant, other } = people;
  const person = await createContact(db, owner, tenant, { name: "Synthetic CRM Donor", email: "gifts-donor@example.invalid" });
  const input = { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01" };
  const payment = { methodLabel: "Bank transfer", reference: "Fixture USD one" };
  const linked = await recordGeneralGift(db, owner, tenant, {
    ...input, ...payment, contactId: person.id, supporterName: "Synthetic typed fallback",
  }, randomUUID());
  const anonymous = await recordGeneralGift(db, owner, tenant, { ...input, giftDate: "2026-02-01" }, randomUUID());
  const contactOnly = await recordGeneralGift(db, owner, tenant, {
    ...input, giftDate: "2026-02-01", contactId: person.id,
  }, randomUUID());
  const fundraiser = await createFundraising(db, owner, tenant, {
    title: "Synthetic fundraiser", goalCents: "1000", currency: "USD",
  }, randomUUID());
  const pledge = await recordPledge(db, admin, tenant, fundraiser.id, {
    amountCents: "500", supporterName: "Synthetic Pledge Donor",
  }, randomUUID());
  const pledged = await recordGift(db, admin, tenant, fundraiser.id, {
    amountCents: "500", giftDate: "2026-02-01", confirmed: true, pledgeId: pledge.id, methodLabel: "Cash",
  }, randomUUID());
  const refund = await correctGeneralGift(db, admin, tenant, linked.id, {
    reason: "refunded", confirmed: true,
  }, randomUUID());
  const correction = await correctGeneralGift(db, admin, tenant, anonymous.id, {
    reason: "wrong_amount", confirmed: true, replacementCents: "600", replacementDate: "2026-02-01",
  }, randomUUID());
  const foreign = await recordGeneralGift(db, outsider, other, {
    ...input, supporterName: "Synthetic Other Ministry Donor",
  }, randomUUID());

  const response = await getGifts(admin);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const full = await response.json();
  expect(full).toMatchObject({ count: 7, limit: 50, offset: 0 });
  expect(full.entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: linked.id, ...payment, donorName: "Synthetic CRM Donor", reason: "refunded", reversed: true }),
    expect.objectContaining({ id: refund.reversalId, ...payment, donorName: "Synthetic CRM Donor", reason: "refunded", reversed: false, correctionOf: linked.id }),
    expect.objectContaining({ id: pledged.id, methodLabel: "Cash", reference: null, donorName: "Synthetic Pledge Donor", reason: null }),
    expect.objectContaining({ id: contactOnly.id, donorName: "Synthetic CRM Donor", reason: null }),
    expect.objectContaining({ id: anonymous.id, donorName: null, methodLabel: null, reference: null, reason: "corrected", reversed: true }),
    expect.objectContaining({ id: correction.reversalId, donorName: null, reason: "corrected", correctionOf: anonymous.id }),
    expect.objectContaining({ id: correction.replacementId, reason: "corrected", reversed: false, correctionOf: anonymous.id }),
  ]));
  for (const offset of [0, 3, 6, 9]) {
    expect(await (await getGifts(owner, tenant, `?limit=3&offset=${offset}`)).json())
      .toEqual({ count: 7, limit: 3, offset, entries: full.entries.slice(offset, offset + 3) });
  }
  expect((await getGifts(owner, tenant, "?limit=201")).status).toBe(400);
  const ownPage = await (await getGifts(outsider, other)).json();
  expect(ownPage).toMatchObject({ count: 1, entries: [{ id: foreign.id, donorName: "Synthetic Other Ministry Donor" }] });
  await changeMemberAccess(db, owner, tenant, { userId: viewer, role: "collaborator", grants: { giving: "manage" } });
  for (const [actor, scope] of [[member, tenant], [viewer, tenant], [outsider, tenant], [owner, other]]) {
    expect((await getGifts(actor, scope)).status).toBe(403);
  }

  // Owners and admins currently hold both capabilities. Exercise each independent name check while keeping the real database role and RLS.
  const realCan = permissions.can;
  const capability = vi.spyOn(permissions, "can");
  try {
    capability.mockImplementation((access, permission) => permission !== "contacts:read" && realCan(access, permission));
    const hiddenCrm = await (await getGifts(admin)).json();
    expect(hiddenCrm.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: linked.id, donorName: "Synthetic typed fallback" }),
      expect.objectContaining({ id: contactOnly.id, donorName: null }),
      expect.objectContaining({ id: pledged.id, donorName: "Synthetic Pledge Donor" }),
    ]));
    expect(JSON.stringify(hiddenCrm)).not.toContain("Synthetic CRM Donor");
    capability.mockImplementation((access, permission) => permission !== "giving:read_donors" && realCan(access, permission));
    const hiddenDonors = await (await getGifts(admin)).json();
    expect(hiddenDonors.entries.map((entry: { donorName: string | null }) => entry.donorName)).toEqual(Array(7).fill(null));
  } finally {
    capability.mockRestore();
  }
});
