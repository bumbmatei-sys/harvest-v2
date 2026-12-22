import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  fundraisingCampaigns, fundraisingPages, fundraisingPledges, givingContactLinks, givingLedgerEntries, givingMethods,
  givingReceiptNumbers, givingReceiptSettings, givingRecurrences, givingRecurrenceSkips, givingReminders, ministryExpenses,
} from "@/db/schema";
import { createContact } from "@/server/contacts";
import { createFundraising, recordGeneralGift, recordGift, recordPledge } from "@/server/fundraising";
import { saveGivePage } from "@/server/give-page";
import { saveReceiptFooter } from "@/server/giving-receipts";
import { createGivingRecurrence } from "@/server/giving-recurrences";
import { createMinistryExpense } from "@/server/ministry-ledger";
import { createGivingMethod, listGivingMethods } from "@/server/ways-to-give";
import { areaCases, managers, type MatrixFixture } from "./cases";

const local = "Synthetic matrix giving";
const foreign = "Synthetic foreign giving";
const finance = { staff: managers, denied: 403 } as const;
const manage = { ...finance, grants: ["giving", "manage"] } as const;
const fundraiser = "/fundraising/[fundraisingId]";
const entryTables = [givingLedgerEntries, givingContactLinks, fundraisingPledges, givingReminders] as const;
const receiptTables = [givingReceiptNumbers, givingReceiptSettings] as const;
const fund = (title: string) => ({ title, goalCents: "5000", currency: "USD" });
const gift = { amountCents: "510", giftDate: "2026-03-01", confirmed: true };
const general = { ...gift, currency: "USD", fundName: local };
const recurrence = { amountCents: "500", currency: "USD", startsOn: "2026-03-01", frequency: "monthly" };
const expense = { amountCents: "500", currency: "USD", date: "2026-03-01", category: "Synthetic category" };
const method = (label: string) => ({ kind: "zelle", handle: "matrix@example.invalid", label, enabled: false });
const page = () => ({ slug: `matrix-${randomUUID().replaceAll("-", "").slice(0, 16)}`, showAmount: true });

export async function seedGiving({ db, people }: MatrixFixture) {
  async function seed(tenant: string, user: string, marker: string) {
    const contact = await createContact(db, user, tenant, { name: marker });
    const raised = await createFundraising(db, user, tenant, fund(marker), randomUUID());
    await saveGivePage(db, user, tenant, raised.id, { ...page(), description: marker });
    const pledge = await recordPledge(db, user, tenant, raised.id, { amountCents: "600", contactId: contact.id }, randomUUID());
    await recordGift(db, user, tenant, raised.id, { ...gift, contactId: contact.id }, randomUUID());
    const entry = await recordGeneralGift(db, user, tenant, { ...general, fundName: marker, contactId: contact.id }, randomUUID());
    await createGivingMethod(db, user, tenant, method(marker));
    const schedule = await createGivingRecurrence(db, user, tenant, { ...recurrence, contactId: contact.id });
    await saveReceiptFooter(db, user, tenant, { footer: marker });
    return { contact: contact.id, fundraiser: raised.id, entry: entry.id, pledge: pledge.id, recurrence: schedule.id };
  }
  return {
    own: await seed(people.tenant, people.owner, local),
    other: await seed(people.other, people.outsider, foreign),
  };
}

type Records = Awaited<ReturnType<typeof seedGiving>>;
const own = (_: MatrixFixture, records: Records) => ({
  params: { fundraisingId: records.own.fundraiser, contactId: records.own.contact, entryId: records.own.entry, year: "2026" },
  excluded: [foreign, ...Object.values(records.other)],
});
const foreignFundraiser = (records: Records) => ({ foreign: { fundraisingId: records.other.fundraiser }, missing: { fundraisingId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);

export const givingCases = areaCases<Records>("", [
  { path: "/fundraising", method: "GET", ...manage, prepare: own, verify: showsLocal },
  {
    path: "/fundraising", method: "POST", ...manage, tables: [fundraisingCampaigns],
    prepare: () => ({ body: fund("Synthetic new fundraiser") }),
  },
  { path: fundraiser, method: "GET", ...manage, prepare: own, foreign: foreignFundraiser, verify: showsLocal },
  {
    path: fundraiser, method: "PATCH", ...manage, tables: [fundraisingCampaigns],
    prepare: async ({ db, people }) => {
      const row = await createFundraising(db, people.owner, people.tenant, fund(local), randomUUID());
      return { params: { fundraisingId: row.id }, body: { version: row.version, title: "Synthetic updated fundraiser" } };
    },
  },
  { path: fundraiser + "/page", method: "GET", ...manage, prepare: own, foreign: foreignFundraiser, verify: showsLocal },
  {
    path: fundraiser + "/page", method: "PUT", ...manage, tables: [fundraisingPages],
    prepare: async ({ db, people }) => {
      const row = await createFundraising(db, people.owner, people.tenant, fund(local), randomUUID());
      return { params: { fundraisingId: row.id }, body: page() };
    },
  },
  {
    path: fundraiser + "/pledges", method: "GET", ...finance, prepare: own, foreign: foreignFundraiser,
    verify: (text, records) => expect(text).toContain(records.own.pledge),
  },
  {
    path: fundraiser + "/pledges", method: "POST", ...finance, tables: [fundraisingPledges],
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { amountCents: "600", supporterName: local } }),
  },
  {
    path: fundraiser + "/pledges/[pledgeId]", method: "PATCH", ...finance, tables: [fundraisingPledges],
    prepare: async ({ db, people }, records) => {
      const row = await recordPledge(db, people.owner, people.tenant, records.own.fundraiser,
        { amountCents: "500", supporterName: local }, randomUUID());
      return { params: { fundraisingId: records.own.fundraiser, pledgeId: row.id }, body: { version: row.version, action: "cancel" } };
    },
  },
  {
    path: fundraiser + "/gifts", method: "GET", ...finance, prepare: own, foreign: foreignFundraiser,
    verify: (text, records) => expect(text).toContain(records.own.contact),
  },
  {
    path: fundraiser + "/gifts", method: "POST", ...finance, tables: entryTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: gift }),
  },
  {
    path: fundraiser + "/gifts/[entryId]", method: "POST", ...finance, tables: entryTables,
    prepare: async ({ db, people }, records) => {
      const row = await recordGift(db, people.owner, people.tenant, records.own.fundraiser, gift, randomUUID());
      return { params: { fundraisingId: records.own.fundraiser, entryId: row.id }, body: { reason: "refunded", confirmed: true } };
    },
  },
  { path: "/giving/gifts", method: "GET", ...finance, prepare: own, verify: showsLocal },
  {
    path: "/giving/gifts", method: "POST", ...finance, tables: entryTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { ...general, contactId: records.own.contact } }),
  },
  {
    path: "/giving/gifts/[entryId]/corrections", method: "POST", ...finance, tables: entryTables,
    prepare: async ({ db, people }) => {
      const row = await recordGeneralGift(db, people.owner, people.tenant, general, randomUUID());
      return { params: { entryId: row.id }, body: { confirmed: true, reason: "refunded" } };
    },
  },
  {
    path: "/giving/gifts/[entryId]/receipt", method: "GET", ...finance, tables: receiptTables, prepare: own, verify: showsLocal,
    foreign: (records) => ({ foreign: { entryId: records.other.entry }, missing: { entryId: randomUUID() } }),
  },
  {
    path: "/giving/donors/[contactId]/statements/[year]", method: "GET", ...finance, tables: receiptTables, prepare: own, verify: showsLocal,
    foreign: (records) => ({ foreign: { contactId: records.other.contact }, missing: { contactId: randomUUID() } }),
  },
  { path: "/giving/receipt-settings", method: "GET", ...finance, prepare: own, verify: showsLocal },
  {
    path: "/giving/receipt-settings", method: "PUT", ...finance, tables: [givingReceiptSettings],
    prepare: () => ({ body: { footer: "Synthetic updated footer" } }),
  },
  {
    path: "/giving/recurrences", method: "GET", ...finance, prepare: own,
    verify: (text, records) => expect(text).toContain(records.own.recurrence),
  },
  {
    path: "/giving/recurrences", method: "POST", ...finance, tables: [givingRecurrences, givingReminders],
    prepare: (_, records) => ({ body: { ...recurrence, contactId: records.own.contact } }),
  },
  {
    path: "/giving/recurrences/[recurrenceId]", method: "PATCH", ...finance, tables: [givingRecurrences, givingReminders],
    prepare: async ({ db, people }) => {
      const row = await createGivingRecurrence(db, people.owner, people.tenant, { ...recurrence, supporterName: local });
      return { params: { recurrenceId: row.id }, body: { endsOn: "2027-03-01" } };
    },
  },
  {
    path: "/giving/recurrences/[recurrenceId]", method: "POST", ...finance, tables: [givingRecurrences, givingRecurrenceSkips],
    prepare: async ({ db, people }) => {
      const row = await createGivingRecurrence(db, people.owner, people.tenant, { ...recurrence, supporterName: local, startsOn: "2026-01-05" });
      return { params: { recurrenceId: row.id }, body: { dueOn: "2026-01-05" } };
    },
  },
  { path: "/giving/ledger/export", method: "GET", ...finance, prepare: own, verify: showsLocal },
  {
    path: "/giving/ledger/expenses", method: "POST", ...finance, tables: [ministryExpenses],
    prepare: () => ({ body: expense }),
  },
  {
    path: "/giving/ledger/expenses/[expenseId]", method: "PATCH", ...finance, tables: [ministryExpenses],
    prepare: async ({ db, people }) => {
      const row = await createMinistryExpense(db, people.owner, people.tenant, expense, randomUUID());
      return { params: { expenseId: row.id }, body: { version: row.version, action: "void" } };
    },
  },
  { path: "/giving/methods", method: "GET", ...manage, prepare: own, verify: showsLocal },
  {
    path: "/giving/methods", method: "POST", ...manage, tables: [givingMethods],
    prepare: () => ({ body: method("Synthetic new method") }),
  },
  {
    path: "/giving/methods/[methodId]", method: "PATCH", ...manage, tables: [givingMethods],
    prepare: async ({ db, people }) => {
      const [row] = await listGivingMethods(db, people.owner, people.tenant);
      return { params: { methodId: row.id }, body: { version: row.version, method: method("Synthetic amended method") } };
    },
  },
  {
    path: "/giving/methods/[methodId]", method: "DELETE", ...manage, tables: [givingMethods],
    prepare: async ({ db, people }) => {
      const [row] = await listGivingMethods(db, people.owner, people.tenant);
      return { params: { methodId: row.id } };
    },
  },
  {
    path: "/giving/methods/order", method: "PUT", ...manage, tables: [givingMethods],
    prepare: async ({ db, people }) => {
      const rows = await listGivingMethods(db, people.owner, people.tenant);
      return { body: { ids: rows.map(({ id }) => id).reverse() } };
    },
  },
]);
