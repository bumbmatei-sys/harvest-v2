import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { GET as downloadReceipt } from "../../src/app/api/workspaces/[tenantId]/giving/gifts/[entryId]/receipt/route";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createCampaign } from "../../src/server/campaigns";
import { createContact, eraseContact } from "../../src/server/contacts";
import { exportDonorYear, exportGifts } from "../../src/server/giving-export";
import { parseCsv } from "../../src/lib/csv";
import { centsText } from "../../src/lib/fundraising";
import { changeMemberAccess } from "../../src/server/access";
import { exportContactForRequest } from "../../src/server/crm-rights-export";
import { createRightsRequest, updateRightsRequest } from "../../src/server/crm-rights-requests";
import { listNotifications, markNotificationsRead, unreadNotificationCount } from "../../src/server/crm-tasks";
import { correctGeneralGift, createFundraising, recordGeneralGift, recordGift, recordPledge } from "../../src/server/fundraising";
import { donorGivingHistory } from "../../src/server/giving-history";
import { giftReceipt, readReceiptFooter, saveReceiptFooter, yearlyGivingStatement } from "../../src/server/giving-receipts";
import { changeGivingRecurrenceEnd, createGivingRecurrence, listGivingRecurrences } from "../../src/server/giving-recurrences";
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

async function extractPdfText(pdfBytes: Uint8Array): Promise<string> {
  const loadingTask = getDocument({ data: pdfBytes.slice(), verbosity: 0 });
  const doc = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(""));
    }
    return pages.join("\n");
  } finally {
    await loadingTask.destroy();
  }
}

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true, connections: 8 });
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
  const pdfBytes = new Uint8Array(await response.arrayBuffer());
  expect(Buffer.from(pdfBytes.subarray(0, 8)).toString("latin1")).toBe("%PDF-1.4");
  const text = await extractPdfText(pdfBytes);
  expect(text).toMatch(/Synthetic Profile Name[\s\S]*1 Synthetic Road[\s\S]*Thank you for your gift/);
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

it("exports the gifts on screen and one row per donor for a year, for owners and admins only, formula-safe and audited", async () => {
  const { db } = fixture, { owner, member, viewer, outsider, tenant } = people;
  const person = await createContact(db, owner, tenant, { name: "=Export Donor", email: "export-donor@example.invalid" });
  const marked = { fundName: "Export marker", giftDate: "2024-05-01" };
  const first = await general({ ...marked, contactId: person.id, amountCents: "1250", methodLabel: "Cash", reference: "+ref" });
  await general({ ...marked, contactId: person.id, amountCents: "300", currency: "EUR" });
  await general({ ...marked, amountCents: "700" });
  const refunded = await general({ ...marked, supporterName: "Typed Name", amountCents: "900" });
  await correctGeneralGift(db, owner, tenant, refunded.id, refund, randomUUID());
  const number = (await giftReceipt(db, owner, tenant, first.id)).number;

  const rows = async (body: string) => { const parsed = parseCsv(body); if (!parsed.ok) throw new Error(parsed.error); return parsed; };
  const listed = await rows(await exportGifts(db, owner, tenant, { q: "Export marker" }));
  expect(listed.headers).toEqual(["Date", "Donor", "Email", "Amount", "Currency", "Method", "Reference", "Project", "Fundraiser", "Receipt number", "State"]);
  // The refund's own line carries the fund name too, so the search lists it beside the gift it reverses.
  expect(listed.rows).toEqual(expect.arrayContaining([
    ["2024-05-01", "'=Export Donor", "export-donor@example.invalid", "12.50", "USD", "Cash", "'+ref", "", "", number, "Recorded"],
    ["2024-05-01", "Anonymous", "", "7.00", "USD", "", "", "", "", "", "Recorded"],
    ["2024-05-01", "Typed Name", "", "9.00", "USD", "", "", "", "", "", "Refunded"],
  ]));
  expect(listed.rows.filter((row) => row[1] === "Typed Name").map((row) => row[3]).sort()).toEqual(["-9.00", "9.00"]);

  // The year list counts as the statements do: the refund is dated today, so 2024 still holds the gift and the refund shows in this year.
  const year = await rows(await exportDonorYear(db, owner, tenant, { year: "2024" }));
  expect(year.headers).toEqual(["Donor", "Email", "Gifts", "Total EUR", "Total USD", "Refunds"]);
  expect(year.rows).toEqual([
    ["'=Export Donor", "export-donor@example.invalid", "2", "3.00", "12.50", ""],
    ["Anonymous", "", "1", "", "7.00", ""],
    ["Typed Name", "", "1", "", "9.00", expect.stringMatching(/^Refunded later: USD 9\.00 on .+ \(gift from May 1, 2024\)$/)],
  ]);
  const now = await rows(await exportDonorYear(db, owner, tenant, { year: String(new Date().getUTCFullYear()) }));
  // The refund of the 2024 gift has its own columns this year; the year's total is never negative.
  expect(now.rows).toContainEqual(expect.arrayContaining(["Typed Name", "0", "0.00", "9.00", "Refunded: USD 9.00 (gift from May 1, 2024)"]));
  for (const actor of [member, viewer, outsider]) {
    await expect(exportGifts(db, actor, tenant, {})).rejects.toMatchObject({ status: 403 });
    await expect(exportDonorYear(db, actor, tenant, { year: "2024" })).rejects.toMatchObject({ status: 403 });
  }
  await expect(exportDonorYear(db, owner, tenant, { year: "24" })).rejects.toThrow();
  const audits = (await fixture.admin.query("select action from audit_logs where tenant_id = $1 and action in ('giving.gifts.export', 'giving.donors.export') order by action", [tenant])).rows;
  expect(audits.map((row) => row.action)).toEqual(["giving.donors.export", "giving.donors.export", "giving.gifts.export"]);

  // Found by who gave, on screen and in the file: by name, typed name, whole address or its domain.
  const found = async (q: string, user = owner) => (await listMinistryLedger(db, user, tenant, { type: "income", q })).entries.map((entry) => entry.id);
  expect(await found("export donor")).toEqual(expect.arrayContaining([first.id]));
  expect(await found("export-donor@example.invalid")).toEqual(expect.arrayContaining([first.id]));
  expect(await found("@example.invalid")).toEqual(expect.arrayContaining([first.id]));
  expect(await found("Typed Na")).toEqual(expect.arrayContaining([refunded.id]));
  expect(await found("export-donor@example")).not.toContain(first.id);
  expect((await rows(await exportGifts(db, owner, tenant, { q: "export-donor@example.invalid" }))).rows.map((row) => row[1])).toEqual(["'=Export Donor", "'=Export Donor"]);
  // The phone's Recent view orders by when a gift was recorded, and so does its file.
  const recent = await rows(await exportGifts(db, owner, tenant, { q: "Export marker", sort: "recent" }));
  expect(recent.rows.map((row) => row[3])).toEqual(["-9.00", "9.00", "7.00", "3.00", "12.50"]);
});

it("gives a donor's year row the same gifts and totals as their yearly statement", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const person = await createContact(db, owner, tenant, { name: "Statement Match" }) as { id: string };
  const year = new Date().getUTCFullYear(), today = new Date().toISOString().slice(0, 10);
  const gift = (values: object) => general({ fundName: "Statement match", contactId: person.id, giftDate: today, ...values });
  // Refunded within the year, refunded in a later year (a gift of last year, its refund dated today), and two currencies.
  const within = await gift({ amountCents: "900" });
  await correctGeneralGift(db, owner, tenant, within.id, refund, randomUUID());
  const later = await gift({ amountCents: "400", giftDate: `${year - 1}-12-01` });
  await correctGeneralGift(db, owner, tenant, later.id, refund, randomUUID());
  await gift({ amountCents: "2000" });
  await gift({ amountCents: "350", currency: "EUR" });
  await gift({ amountCents: "100", giftDate: `${year - 1}-06-01` });

  for (const [calendar, gifts] of [[year, 2], [year - 1, 2]] as const) {
    const parsed = parseCsv(await exportDonorYear(db, owner, tenant, { year: String(calendar) }));
    if (!parsed.ok) throw new Error(parsed.error);
    const row = parsed.rows.find((cells) => cells[0] === "Statement Match")!;
    const { statements } = await yearlyGivingStatement(db, owner, tenant, person.id, calendar);
    const totals = Object.fromEntries(parsed.headers.map((header, index) => [header, row[index]]).filter(([header, value]) => header.startsWith("Total ") && value !== "")
      .map(([header, value]) => [header.replace("Total ", ""), value]));
    expect(totals).toEqual(Object.fromEntries(statements.map((statement) => [statement.currency, centsText(statement.amountCents)])));
    const entries = statements.flatMap((statement) => statement.entries);
    const undone = new Set(entries.map((entry) => entry.correctionOf));
    expect(entries.filter((entry) => entry.kind === "gift" && !undone.has(entry.id))).toHaveLength(gifts);
    expect(Number(row[2])).toBe(gifts);
    expect(statements.reduce((total, statement) => total + statement.giftCount, 0)).toBe(gifts);
  }
});

it("does not write the receipt footer over one somebody else saved", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const save = (footer: string, was: string) => saveReceiptFooter(db, owner, tenant, { footer, was });
  const { footer: before } = await readReceiptFooter(db, owner, tenant);
  await save("Theirs", before);
  await expect(save("Mine", before)).rejects.toMatchObject({ status: 409, details: { reason: "changed", theirs: JSON.stringify({ footer: "Theirs" }) } });
  expect(await readReceiptFooter(db, owner, tenant)).toEqual({ footer: "Theirs" });
  expect(await save("Mine", "Theirs")).toEqual({ footer: "Mine" });
});

it("makes a recurring gift due on the ministry's day, in Auckland before UTC's midnight and in Honolulu after it", async () => {
  const { db } = fixture, { owner, tenant } = people;
  const donor = await createContact(db, owner, tenant, { name: "Synthetic Zone Donor" });
  const schedule = await createGivingRecurrence(db, owner, tenant, { ...monthly, contactId: donor.id, startsOn: "2026-03-10", endsOn: "2026-03-10" });
  const dues = async (at: string) => (await listGivingRecurrences(db, owner, tenant, new Date(at))).occurrences.filter((due) => due.recurrenceId === schedule.id);
  const zone = (value: string) => fixture.admin.query("update workspaces set time_zone = $2 where tenant_id = $1", [tenant, value]);
  try {
    // 9 March, 12:00 UTC: already 10 March in Auckland.
    await zone("Pacific/Auckland");
    expect(await dues("2026-03-09T12:00:00Z")).toMatchObject([{ dueOn: "2026-03-10", status: "due" }]);
    // 10 March, 05:00 UTC: still 9 March in Honolulu.
    await zone("Pacific/Honolulu");
    expect(await dues("2026-03-10T05:00:00Z")).toEqual([]);
    expect(await dues("2026-03-10T11:00:00Z")).toMatchObject([{ dueOn: "2026-03-10" }]);
  } finally { await zone("UTC"); }
});
