import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  companies, contactCompanyLinks, contactConsents, contactIdentifiers, contacts, crmContactRestrictions,
  crmContactStars, crmFieldDefinitions, crmFieldValues, crmNotes, crmTasks, opportunities, outboxEvents,
} from "@/db/schema";
import { createCompany } from "@/server/companies";
import { createContact, linkCompany } from "@/server/contacts";
import { createFieldDefinition } from "@/server/crm-fields";
import { areaCases, managers, readers, writers, type MatrixFixture } from "./cases";

const local = "Synthetic matrix CRM";
const foreign = "Synthetic other ministry CRM";
const companyRead = { staff: readers, grants: ["crm", "view", "manage"], denied: 403 } as const;
const personRead = { ...companyRead, staff: writers };
const write = { staff: writers, grants: ["crm", "manage"], denied: 403 } as const;
const sensitive = { staff: managers, denied: 403 } as const;
const fieldManage = { ...write, staff: managers };
const contactPath = "/contacts/[contactId]";
const companyPath = "/companies/[companyId]";
const contactTables = [contacts, contactIdentifiers, outboxEvents] as const;
const erasureTables = [...contactTables, contactCompanyLinks, contactConsents, crmContactRestrictions,
  crmContactStars, crmFieldValues, crmNotes, crmTasks, opportunities] as const;
const consent = {
  channel: "email", purpose: "marketing", noticeVersion: "notice-v1",
  source: "Synthetic fixture", evidence: "Synthetic authorization check",
};

function field(objectType: "person" | "company", label: string) {
  return { objectType, label, type: "text" as const };
}

export async function seedCrm({ db, people }: MatrixFixture) {
  const makeRecords = async (tenant: string, user: string, marker: string) => {
    const contact = await createContact(db, user, tenant, { name: marker });
    const source = await createContact(db, user, tenant, { name: `${marker} merge source` });
    const company = await createCompany(db, user, tenant, { name: marker });
    await linkCompany(db, user, tenant, contact.id, { companyId: company.id });
    await createFieldDefinition(db, user, tenant, field("company", `${marker} company field`));
    const personField = await createFieldDefinition(db, user, tenant, field("person", `${marker} person field`));
    return { contact, source, company, personField };
  };
  return {
    own: await makeRecords(people.tenant, people.owner, local),
    other: await makeRecords(people.other, people.outsider, foreign),
  };
}

type Records = Awaited<ReturnType<typeof seedCrm>>;
const params = (_: MatrixFixture, records: Records) => ({
  params: { contactId: records.own.contact.id, companyId: records.own.company.id },
  excluded: [foreign, records.other.contact.id, records.other.company.id, records.other.source.id],
});
const foreignContact = (records: Records) => ({ foreign: { contactId: records.other.contact.id }, missing: { contactId: randomUUID() } });
const foreignCompany = (records: Records) => ({ foreign: { companyId: records.other.company.id }, missing: { companyId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);
const showsActivity = (kind: string) => (text: string) => expect(text).toContain(kind);
const newContact = ({ db, people }: MatrixFixture) => createContact(db, people.owner, people.tenant, { name: local });
const newCompany = ({ db, people }: MatrixFixture) => createCompany(db, people.owner, people.tenant, { name: local });

function companyLink(existing: boolean, body?: unknown) {
  return async (fixture: MatrixFixture, records: Records) => {
    const { id: contactId } = await newContact(fixture);
    const companyId = records.own.company.id;
    if (existing) await linkCompany(fixture.db, fixture.people.owner, fixture.people.tenant, contactId, { companyId });
    return { ...params(fixture, records), params: { contactId, companyId }, body: body ?? { companyId } };
  };
}

function customValue(objectType: "person" | "company") {
  return async (fixture: MatrixFixture, records: Records) => {
    const record = objectType === "person" ? await newContact(fixture) : await newCompany(fixture);
    return {
      ...params(fixture, records),
      params: { [objectType === "person" ? "contactId" : "companyId"]: record.id },
      body: { version: record.version, values: { [`synthetic_matrix_crm_${objectType}_field`]: "Synthetic custom value" } },
    };
  };
}

export const crmCases = areaCases<Records>("", [
  { path: "/companies", method: "GET", ...companyRead, prepare: params, verify: showsLocal },
  {
    path: "/companies", method: "POST", ...write, status: 201, tables: [companies],
    prepare: () => ({ body: { name: "Synthetic new company" } }),
  },
  { path: companyPath, method: "GET", ...companyRead, prepare: params, foreign: foreignCompany, verify: showsLocal },
  {
    path: companyPath, method: "PATCH", ...write, tables: [companies],
    prepare: async (fixture, records) => {
      const row = await newCompany(fixture);
      return { ...params(fixture, records), params: { companyId: row.id }, body: { version: row.version, name: "Synthetic company edit" } };
    },
  },
  { path: companyPath + "/activity", method: "GET", ...companyRead, prepare: params, verify: showsActivity("company.create") },
  { path: companyPath + "/timeline", method: "GET", ...companyRead, prepare: params, foreign: foreignCompany, verify: showsActivity("company.create") },
  {
    path: companyPath + "/fields", method: "PATCH", ...write, tables: [companies, crmFieldValues],
    prepare: customValue("company"),
  },
  {
    path: contactPath, method: "PATCH", ...write, tables: contactTables,
    prepare: async (fixture, records) => {
      const row = await newContact(fixture);
      return { ...params(fixture, records), params: { contactId: row.id }, body: { version: row.version, name: "Synthetic contact edit" } };
    },
  },
  // The person's projects need both people and Projects, so no single grant passes.
  {
    path: "/linked-projects/[kind]/[targetId]", method: "GET", ...personRead, grants: ["crm"],
    foreign: (records) => ({ foreign: { kind: "person", targetId: records.other.contact.id }, missing: { kind: "person", targetId: randomUUID() } }),
    prepare: (_, records) => ({ params: { kind: "person", targetId: records.own.contact.id }, excluded: [foreign, records.other.contact.id] }),
  },
  { path: contactPath + "/activity", method: "GET", ...personRead, prepare: params, verify: showsActivity("contact.create") },
  { path: contactPath + "/timeline", method: "GET", ...personRead, prepare: params, foreign: foreignContact, verify: showsActivity("contact.create") },
  {
    path: contactPath + "/companies", method: "POST", ...write, status: 201, tables: [contactCompanyLinks],
    prepare: companyLink(false),
  },
  {
    path: contactPath + "/companies/[companyId]", method: "PATCH", ...write, tables: [contactCompanyLinks],
    prepare: companyLink(true, { title: "Synthetic coordinator" }),
  },
  {
    path: contactPath + "/companies/[companyId]", method: "DELETE", ...write, tables: [contactCompanyLinks],
    prepare: companyLink(true, null),
  },
  {
    path: contactPath + "/consents", method: "POST", scenario: "attest grant", ...sensitive, status: 201,
    tables: [contactConsents, outboxEvents], prepare: (fixture, records) => ({ ...params(fixture, records), body: { ...consent, status: "granted" } }),
  },
  {
    path: contactPath + "/consents", method: "POST", scenario: "record withdrawal", ...write, status: 201,
    tables: [contactConsents, outboxEvents], prepare: (fixture, records) => ({ ...params(fixture, records), body: { ...consent, status: "withdrawn" } }),
  },
  {
    path: "/contacts/kinds", method: "POST", ...write, tables: [contacts],
    prepare: async (fixture, records) => ({ ...params(fixture, records), body: { ids: [(await newContact(fixture)).id], add: ["donor"] } }),
  },
  {
    path: contactPath + "/fields", method: "PATCH", ...write, tables: [contacts, crmFieldValues],
    prepare: customValue("person"),
  },
  {
    path: contactPath + "/restriction", method: "GET", ...sensitive, prepare: params,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ restricted: false }),
  },
  {
    path: contactPath + "/restriction", method: "PUT", ...sensitive, tables: [crmContactRestrictions],
    prepare: (fixture, records) => ({ ...params(fixture, records), body: { restricted: true } }),
  },
  {
    path: contactPath + "/star", method: "PUT", ...personRead, tables: [crmContactStars],
    prepare: (fixture, records) => ({ ...params(fixture, records), body: { starred: true } }),
  },
  {
    path: contactPath + "/merge", method: "GET", ...sensitive,
    prepare: (fixture, records) => ({
      ...params(fixture, records), query: new URLSearchParams({ sourceId: records.own.source.id }),
    }),
    verify: (text, records) => expect(JSON.parse(text)).toMatchObject({
      kept: { id: records.own.contact.id }, merged: { id: records.own.source.id },
    }),
  },
  {
    path: contactPath + "/merge", method: "POST", ...sensitive, tables: erasureTables,
    prepare: async (fixture, records) => {
      const target = await newContact(fixture);
      const source = await newContact(fixture);
      return {
        ...params(fixture, records), params: { contactId: target.id },
        body: { sourceId: source.id, targetVersion: target.version, sourceVersion: source.version },
      };
    },
  },
  {
    path: contactPath + "/erase", method: "POST", ...sensitive, tables: erasureTables,
    prepare: async (fixture, records) => ({
      ...params(fixture, records), params: { contactId: (await newContact(fixture)).id }, body: { confirm: "erase" },
    }),
  },
  {
    path: "/crm/fields", method: "GET", ...personRead,
    prepare: (fixture, records) => ({
      ...params(fixture, records), query: new URLSearchParams({ object: "person" }),
    }),
    verify: showsLocal,
  },
  {
    path: "/crm/fields", method: "POST", ...fieldManage, status: 201, tables: [crmFieldDefinitions],
    prepare: () => ({ body: { ...field("person", "Synthetic new field"), key: `test_${randomUUID().replaceAll("-", "")}` } }),
  },
  {
    path: "/crm/fields/[fieldId]", method: "PATCH", ...fieldManage, tables: [crmFieldDefinitions],
    prepare: async (fixture, records) => {
      const { db, people } = fixture;
      const row = await createFieldDefinition(db, people.owner, people.tenant, {
        ...field("person", "Synthetic editable field"), key: `test_${randomUUID().replaceAll("-", "")}`,
      });
      return { ...params(fixture, records), params: { fieldId: row.id }, body: { version: row.version, description: "Synthetic edit" } };
    },
  },
]);
