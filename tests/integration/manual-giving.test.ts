import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { GET as downloadReceipt } from "../../src/app/api/workspaces/[tenantId]/giving/gifts/[entryId]/receipt/route";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createCampaign } from "../../src/server/campaigns";
import { createContact, eraseContact } from "../../src/server/contacts";
import { changeMemberAccess } from "../../src/server/access";
import { exportContactForRequest } from "../../src/server/crm-rights-export";
import { createRightsRequest, updateRightsRequest } from "../../src/server/crm-rights-requests";
import { listNotifications, markNotificationsRead, unreadNotificationCount } from "../../src/server/crm-tasks";
import { correctGeneralGift, createFundraising, recordGeneralGift, recordGift, recordPledge } from "../../src/server/fundraising";
import { donorGivingHistory } from "../../src/server/giving-history";
import { giftReceipt, saveReceiptFooter, yearlyGivingStatement } from "../../src/server/giving-receipts";
import { changeGivingRecurrenceEnd, changeGivingRecurrenceTerms, createGivingRecurrence, listGivingRecurrences, skipGivingOccurrence } from "../../src/server/giving-recurrences";
import { listMinistryLedger } from "../../src/server/ministry-ledger";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { withTenant } from "../../src/server/tenancy";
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
const confirmed = { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01" };
const refund = { reason: "refunded", confirmed: true };
const monthly = { startsOn: "2026-01-31", amountCents: "500", currency: "USD", frequency: "monthly" };
const general = (values: object, key = randomUUID(), user = people.owner) =>
  recordGeneralGift(fixture.db, user, people.tenant, { ...confirmed, ...values }, key);

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "manual-giving", "example.invalid");
}, 120_000);
afterAll(async () => { await fixture?.close(); });
afterEach(() => { vi.useRealTimers(); });

it("records retry-safe general gifts in the signed ledger and enforces ministry and staff access", async () => {
  const { db } = fixture, { owner, admin, member, viewer, outsider, tenant, other } = people;
  const person = await createContact(db, owner, tenant, { name: "Synthetic General Donor" });
  const foreign = await createContact(db, outsider, other, { name: "Synthetic Foreign Donor" });
  const campaign = await createCampaign(db, owner, tenant, { name: "Synthetic outreach", type: "conference" }, randomUUID());
  const foreignCampaign = await createCampaign(db, outsider, other, { name: "Other synthetic outreach", type: "conference" }, randomUUID());
  const values = { contactId: person.id, fundName: "Synthetic food fund", methodLabel: "Bank transfer", reference: "Fixture one" };
  const key = randomUUID();
  const [gift, retry] = await Promise.all([general(values, key), general(values, key, admin)]);
  expect(retry).toEqual(gift);
  await expect(general({ ...values, amountCents: "600" }, key)).rejects.toMatchObject({ status: 409 });
  const outreach = await general({ campaignId: campaign.id });
  await expect(general({ campaignId: foreignCampaign.id })).rejects.toMatchObject({ status: 404 });
  await expect(general({ contactId: foreign.id })).rejects.toMatchObject({ status: 404 });
  const amended = await correctGeneralGift(db, admin, tenant, outreach.id, {
    confirmed: true, reason: "wrong_amount", replacementCents: "800", replacementDate: "2026-03-02",
  }, randomUUID());
  expect((await listMinistryLedger(db, admin, tenant, { campaignId: campaign.id })).entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: amended.reversalId, campaignId: campaign.id, fundraisingId: null, amountCents: "-500" }),
    expect.objectContaining({ id: amended.replacementId, campaignId: campaign.id, fundraisingId: null, amountCents: "800" }),
  ]));
  expect((await listMinistryLedger(db, owner, tenant, {})).entries).toContainEqual(
    expect.objectContaining({ id: gift.id, type: "income", fundraisingId: null, note: values.fundName }));
  await expect(giftReceipt(db, outsider, other, gift.id)).rejects.toMatchObject({ status: 404 });
  await expect(donorGivingHistory(db, outsider, other, person.id)).rejects.toMatchObject({ status: 404 });
  for (const actor of [member, viewer, outsider]) {
    await expect(general({}, randomUUID(), actor)).rejects.toMatchObject({ status: 403 });
    await expect(donorGivingHistory(db, actor, tenant, person.id)).rejects.toMatchObject({ status: 403 });
    await expect(giftReceipt(db, actor, tenant, gift.id)).rejects.toMatchObject({ status: 403 });
    await expect(createGivingRecurrence(db, actor, tenant, { ...monthly, contactId: person.id })).rejects.toMatchObject({ status: 403 });
  }
  await changeMemberAccess(db, owner, tenant, { userId: viewer, role: "collaborator", grants: { giving: "manage", crm: "manage" } });
  await expect(donorGivingHistory(db, viewer, tenant, person.id)).rejects.toMatchObject({ status: 403 });
  const raw = await withTenant(db, viewer, tenant, "workspace:read", (tx) => tx.execute(sql`
    select id from public.giving_ledger_entries where id = ${gift.id}
  `));
  expect(raw.rows).toEqual([]);
});

it("attributes campaign pledges and refunds, numbers each ministry's documents once, and downloads a PDF", async () => {
  const { db } = fixture, { owner, admin, tenant, outsider, other } = people;
  await saveMinistryProfile(db, owner, tenant, { version: 0, fields: { name: { value: "Synthetic Profile Name" } },
    locations: [{ name: "Synthetic Office", address1: "1 Synthetic Road", city: "Test City", country: "RO", primary: true }] });
  await saveReceiptFooter(db, admin, tenant, { footer: "Synthetic footer" });
  const person = await createContact(db, owner, tenant, { name: "Synthetic Donor Two" });
  vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
  const gift = await general({ contactId: person.id });
  const fundraiser = await createFundraising(db, owner, tenant, { title: "Synthetic fundraiser", goalCents: "1000", currency: "EUR" }, randomUUID());
  const pledge = await recordPledge(db, owner, tenant, fundraiser.id, { amountCents: "900", contactId: person.id }, randomUUID());
  const campaignGift = await recordGift(db, admin, tenant, fundraiser.id, { amountCents: "900", giftDate: "2026-02-01", pledgeId: pledge.id, confirmed: true }, randomUUID());
  const key = randomUUID();
  const correction = await correctGeneralGift(db, admin, tenant, gift.id, refund, key);
  expect(await correctGeneralGift(db, owner, tenant, gift.id, refund, key)).toEqual(correction);
  await general({ contactId: person.id, amountCents: "20", giftDate: "2025-12-31" });
  const history = await donorGivingHistory(db, admin, tenant, person.id);
  expect(history).toMatchObject({ firstGiftDate: "2025-12-31", lastGiftDate: "2026-03-01", count: 3, activeCount: 2,
    totals: [{ currency: "EUR", amountCents: "900" }, { currency: "USD", amountCents: "20" }] });
  expect(history.entries.at(-1)).toMatchObject({ id: correction.reversalId, reason: "refunded", correctionOf: gift.id, amountCents: "-500" });
  const [receipt, retry, campaignReceipt, statement] = await Promise.all([
    giftReceipt(db, owner, tenant, gift.id), giftReceipt(db, admin, tenant, gift.id), giftReceipt(db, owner, tenant, campaignGift.id),
    yearlyGivingStatement(db, owner, tenant, person.id, 2026),
  ]);
  expect(receipt).toEqual(retry);
  expect(receipt).toMatchObject({ gift: { reversed: true }, donorName: person.name, footer: "Synthetic footer", message: "Thank you for your gift",
    ministry: { name: "Synthetic Profile Name", address: { address1: "1 Synthetic Road" } } });
  expect(statement.statements).toMatchObject([
    { currency: "EUR", amountCents: "900", entries: [{ id: campaignGift.id }] },
    { currency: "USD", amountCents: "0", entries: [{ id: gift.id }, { id: correction.reversalId, reason: "refunded" }] },
  ]);
  const numbers = [receipt.number, campaignReceipt.number, ...statement.statements.map((item) => item.number)];
  expect(new Set(numbers).size).toBe(4);
  expect(await yearlyGivingStatement(db, admin, tenant, person.id, "2026")).toEqual(statement);
  const otherGift = await recordGeneralGift(db, outsider, other, confirmed, randomUUID());
  expect((await giftReceipt(db, outsider, other, otherGift.id)).number).toBe("1");
  const response = await downloadReceipt(new Request("https://example.invalid/receipt?format=pdf", {
    headers: { "x-test-user": admin },
  }), { params: Promise.resolve({ tenantId: tenant, entryId: gift.id }) });
  expect(response.headers.get("content-disposition")).toContain(`gift-receipt-${receipt.number}.pdf`);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.text()).toMatch(/%PDF-1\.4[\s\S]*Synthetic Profile Name[\s\S]*1 Synthetic Road[\s\S]*Thank you for your gift/);
});

it("matches one gift per occurrence through the seventh day and generates one bell reminder per recipient and due date", async () => {
  const { db } = fixture, { owner, admin, member, tenant } = people;
  const donor = await createContact(db, owner, tenant, { name: "Synthetic Recurring Donor" });
  const schedule = await createGivingRecurrence(db, owner, tenant, { ...monthly, contactId: donor.id, endsOn: "2026-02-28" });
  const at = (date: string) => new Date(`${date}T12:00:00Z`);
  expect((await listGivingRecurrences(db, admin, tenant, at("2026-02-07"))).occurrences).toContainEqual(
    expect.objectContaining({ recurrenceId: schedule.id, dueOn: "2026-01-31", graceThrough: "2026-02-07", status: "due" }));
  vi.setSystemTime(at("2026-02-08"));
  expect(await Promise.all([unreadNotificationCount(db, owner, tenant), unreadNotificationCount(db, owner, tenant)])).toEqual([{ unread: 1 }, { unread: 1 }]);
  const notices = await listNotifications(db, owner, tenant);
  expect(notices.items).toMatchObject([{ givingReminder: { recurrenceId: schedule.id, dueOn: "2026-01-31" } }]);
  expect(await unreadNotificationCount(db, admin, tenant)).toEqual({ unread: 1 });
  expect(await unreadNotificationCount(db, member, tenant)).toEqual({ unread: 0 });
  expect(await markNotificationsRead(db, owner, tenant, [notices.items[0].id])).toEqual({ marked: 1 });
  expect(await unreadNotificationCount(db, owner, tenant)).toEqual({ unread: 0 });
  const gift = await general({ contactId: donor.id, giftDate: "2026-02-07" });
  expect((await listGivingRecurrences(db, owner, tenant, at("2026-03-02"))).occurrences).toMatchObject([
    { dueOn: "2026-01-31", status: "settled", giftId: gift.id }, { dueOn: "2026-02-28", status: "due" },
  ]);
  expect((await listNotifications(db, owner, tenant)).items).toEqual([]);
  await correctGeneralGift(db, owner, tenant, gift.id, refund, randomUUID());
  expect((await listNotifications(db, owner, tenant)).items).toMatchObject([{ id: notices.items[0].id, readAt: expect.any(Date) }]);

  const named = await createGivingRecurrence(db, admin, tenant, { ...monthly, supporterName: "Synthetic Named", frequency: "weekly",
    startsOn: "2026-01-01", endsOn: "2026-01-08", currency: "EUR" });
  await general({ supporterName: "synthetic named", giftDate: "2026-01-08", currency: "EUR", fundName: "Synthetic fund" });
  expect((await listGivingRecurrences(db, owner, tenant, at("2026-02-08"))).occurrences.filter((item) => item.recurrenceId === named.id))
    .toMatchObject([{ dueOn: "2026-01-01", status: "settled" }, { dueOn: "2026-01-08", status: "expected" }]);
  await changeGivingRecurrenceEnd(db, admin, tenant, named.id, { endsOn: "2026-01-01" });
  expect((await listGivingRecurrences(db, owner, tenant, at("2026-02-08"))).occurrences.filter((item) => item.recurrenceId === named.id)).toHaveLength(1);
});

it("changes a schedule's terms from its next due date, and skips a date that keeps its name in the history", async () => {
  const { db } = fixture, { owner, admin, member, outsider, tenant, other } = people;
  const at = (date: string) => new Date(`${date}T12:00:00Z`);
  const rows = async (id: string, date: string) => (await listGivingRecurrences(db, owner, tenant, at(date))).occurrences.filter((item) => item.recurrenceId === id);
  const started = await createGivingRecurrence(db, owner, tenant, { ...monthly, supporterName: "Synthetic Terms", startsOn: "2026-01-10" });
  const replaced = await changeGivingRecurrenceTerms(db, admin, tenant, started.id, { amountCents: "900" }, at("2026-02-15"));
  expect(replaced.id).not.toBe(started.id);
  // The old amount keeps its past dates; the new one starts on the next due date.
  expect((await rows(started.id, "2026-04-20")).map((item) => item.dueOn)).toEqual(["2026-01-10", "2026-02-10"]);
  expect((await rows(replaced.id, "2026-04-20")).map((item) => item.dueOn)).toEqual(["2026-03-10", "2026-04-10"]);
  const future = await createGivingRecurrence(db, owner, tenant, { ...monthly, supporterName: "Synthetic Future", startsOn: "2026-06-01" });
  expect(await changeGivingRecurrenceTerms(db, owner, tenant, future.id, { frequency: "weekly" }, at("2026-05-01"))).toEqual({ id: future.id });

  await expect(skipGivingOccurrence(db, member, tenant, started.id, { dueOn: "2026-01-10" }, at("2026-04-20"))).rejects.toMatchObject({ status: 403 });
  await expect(skipGivingOccurrence(db, outsider, other, started.id, { dueOn: "2026-01-10" }, at("2026-04-20"))).rejects.toMatchObject({ status: 404 });
  await expect(skipGivingOccurrence(db, owner, tenant, started.id, { dueOn: "2026-01-11" }, at("2026-04-20"))).rejects.toMatchObject({ status: 404 });
  await skipGivingOccurrence(db, admin, tenant, started.id, { dueOn: "2026-01-10" }, at("2026-04-20"));
  // A skipped date takes no gift: the gift settles the next one.
  await general({ supporterName: "Synthetic Terms", giftDate: "2026-02-10" });
  expect(await rows(started.id, "2026-04-20")).toMatchObject([
    { dueOn: "2026-01-10", status: "skipped", skippedBy: expect.any(String) }, { dueOn: "2026-02-10", status: "settled" },
  ]);
  await expect(skipGivingOccurrence(db, owner, tenant, started.id, { dueOn: "2026-02-10" }, at("2026-04-20"))).rejects.toMatchObject({ status: 409 });
});

it("exports person-linked giving and erases attribution, statement references and reminders while retaining financial rows", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const donor = await createContact(db, owner, tenant, { name: "Synthetic Erasure Donor", email: "manual-erasure@example.invalid" });
  const gift = await general({ contactId: donor.id });
  const schedule = await createGivingRecurrence(db, owner, tenant, { ...monthly, contactId: donor.id, endsOn: "2026-01-31" });
  const statement = await yearlyGivingStatement(db, owner, tenant, donor.id, 2026);
  const originalReceipt = await giftReceipt(db, owner, tenant, gift.id);
  await listNotifications(db, owner, tenant);
  const request = await createRightsRequest(db, owner, tenant, { kind: "access", contactId: donor.id });
  await updateRightsRequest(db, owner, tenant, { id: request.id, version: 1, verification: "verified", outcome: null });
  const exported = await exportContactForRequest(db, owner, tenant, request.id);
  expect(exported).toMatchObject({
    givingEntries: [{ id: gift.id, amountCents: "500" }], givingSchedules: [{ startsOn: monthly.startsOn }],
    givingStatements: [{ number: statement.statements[0].number, year: 2026, currency: "USD" }],
  });
  const before = (await fixture.admin.query("select id from giving_reminders where recurrence_id = $1", [schedule.id])).rows;
  expect(before).toHaveLength(1);
  await eraseContact(db, owner, tenant, donor.id);
  await expect(donorGivingHistory(db, owner, tenant, donor.id)).rejects.toMatchObject({ status: 404 });
  await expect(exportContactForRequest(db, owner, tenant, request.id)).rejects.toMatchObject({ status: 409 });
  expect(await giftReceipt(db, owner, tenant, gift.id)).toMatchObject({ number: originalReceipt.number, donorName: null, gift: { amountCents: "500" } });
  expect((await fixture.admin.query("select id from giving_reminders where recurrence_id = $1", [schedule.id])).rows).toEqual([]);
  expect((await fixture.admin.query("select number from giving_receipt_numbers where contact_id = $1", [donor.id])).rows).toEqual([]);
});

it("anchors quarterly and yearly recurrences and removes a recipient's bell state on account erasure", async () => {
  const { db } = fixture, { owner, admin, tenant } = people;
  const quarterly = await createGivingRecurrence(db, owner, tenant, { ...monthly, startsOn: "2026-01-31",
    frequency: "quarterly", supporterName: "Synthetic Quarterly", endsOn: "2026-08-31" });
  const yearly = await createGivingRecurrence(db, owner, tenant, { ...monthly, startsOn: "2024-02-29",
    frequency: "yearly", supporterName: "Synthetic Yearly", endsOn: "2026-03-01" });
  const { occurrences } = await listGivingRecurrences(db, admin, tenant, new Date("2026-09-01T12:00:00Z"));
  expect(occurrences.filter((item) => item.recurrenceId === quarterly.id).map((item) => item.dueOn))
    .toEqual(["2026-01-31", "2026-04-30", "2026-07-31"]);
  expect(occurrences.filter((item) => item.recurrenceId === yearly.id).map((item) => item.dueOn))
    .toEqual(["2024-02-29", "2025-02-28", "2026-02-28"]);
  await unreadNotificationCount(db, admin, tenant);
  const notices = () => fixture.admin.query("select id from giving_reminders where recipient_user_id = $1", [admin]);
  expect((await notices()).rows.length).toBeGreaterThan(0);
  const now = new Date();
  await deleteMyAccount(db, admin, now, { confirm: "DELETE" }, null, now);
  expect((await notices()).rows).toEqual([]);
  expect((await listGivingRecurrences(db, owner, tenant)).schedules).toContainEqual(expect.objectContaining({ id: quarterly.id }));
});
