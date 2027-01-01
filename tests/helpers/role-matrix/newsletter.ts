import { randomBytes, randomUUID } from "node:crypto";
import { expect, vi } from "vitest";
import {
  crmSavedViews, newsletterAudiences, newsletterBrandKits, newsletterCampaignLists, newsletterCampaignRevisions,
  newsletterCampaignSegments, newsletterCampaigns, newsletterConnections, newsletterIdentities,
  newsletterImportProvenance, newsletterLists, newsletterSegments, newsletterSettings, newsletterSubscribers,
  newsletterSubscriptions, newsletterTemplateRevisions, newsletterTemplates,
} from "@/db/schema";
import { fullState } from "@/lib/crm-fields";
import { defaultBrand } from "@/lib/email/blocks";
import { createContact, recordConsent } from "@/server/contacts";
import {
  addNewsletterSubscriber, createNewsletterAudience, createNewsletterList, setNewsletterSubscription,
} from "@/server/newsletter";
import { createAudienceList, createGroupFromFilter } from "@/server/newsletter-audience";
import { saveBrandKit } from "@/server/newsletter-campaigns/brand-kit";
import { writeCampaign } from "@/server/newsletter-campaigns/campaigns";
import { addDomain } from "@/server/newsletter-campaigns/sender-setup";
import { writeTemplate } from "@/server/newsletter-campaigns/templates";
import { areaCases, managers, writers, type MatrixFixture } from "./cases";

const local = "Synthetic matrix newsletter";
const foreign = "Synthetic foreign newsletter";
const read = { staff: writers, grants: ["newsletter", "manage"], denied: 403 } as const;
const legacyManage = { ...read, staff: managers };
const manage = { ...legacyManage, denied: 404 } as const;
const crmManage = {
  ...legacyManage, additionalGrant: "crm",
  deniedFor: (actor: { area?: string; level?: string }) => actor.area === "newsletter" && actor.level === "manage" ? 404 : undefined,
} as const;
const analytics = { staff: managers, denied: 404 } as const;
const versions = { version: 1 };

const content = [{ type: "button", label: "Synthetic announcement", href: "https://example.invalid/news" }];
const template = { name: local, content };
const draft = (listId: string, name = local) => ({ name, subject: name, content, selection: { listIds: [listId] } });
const campaignTables = [newsletterCampaigns, newsletterCampaignRevisions, newsletterCampaignLists, newsletterCampaignSegments] as const;
const templateTables = [newsletterTemplates, newsletterTemplateRevisions] as const;
const groupTables = [newsletterSegments, crmSavedViews, newsletterAudiences] as const;
const listTables = [newsletterAudiences, newsletterLists, newsletterSubscriptions] as const;
const subscriberTables = [newsletterSubscribers, newsletterSubscriptions, newsletterImportProvenance] as const;

export async function seedNewsletter({ admin, db, people }: MatrixFixture) {
  vi.stubEnv("HARVEST_NEWSLETTER_SUPPRESSION_KEYS", JSON.stringify([randomBytes(32).toString("hex")]));
  async function seed(tenant: string, user: string, marker: string, label: string) {
    const audience = await createNewsletterAudience(db, user, tenant, { name: marker });
    const list = await createNewsletterList(db, user, tenant, audience.id, { name: marker });
    const { id: group } = await createGroupFromFilter(db, user, tenant, { name: marker, state: fullState({}) });
    const { rows: [view] } = await admin.query("SELECT saved_view_id FROM newsletter_segments WHERE tenant_id = $1 AND id = $2", [tenant, group]);
    const contact = await createContact(db, user, tenant, { name: marker, email: `${label}@example.invalid` });
    await recordConsent(db, user, tenant, contact.id, {
      channel: "email", status: "granted", purpose: "newsletter", noticeVersion: "notice-v1",
      source: "Synthetic fixture", evidence: "Synthetic role checks",
    });
    const subscriber = await addNewsletterSubscriber(db, user, tenant, { contactId: contact.id });
    await setNewsletterSubscription(db, user, tenant, list.id, subscriber.id, { state: "subscribed", version: 0 });
    const campaign = await writeCampaign(db, user, tenant, draft(list.id, marker));
    const savedTemplate = await writeTemplate(db, user, tenant, { ...template, name: marker });
    await saveBrandKit(db, user, tenant, { kit: { ...defaultBrand, address: marker } });
    await addDomain(db, user, tenant, { domain: `${label}.example.invalid` });
    return { audience: audience.id, list: list.id, view: String(view.saved_view_id), subscriber: subscriber.id,
      campaign: campaign.id, template: savedTemplate.id, domain: `${label}.example.invalid` };
  }
  return {
    own: await seed(people.tenant, people.owner, local, "matrix-own"),
    other: await seed(people.other, people.outsider, foreign, "matrix-other"),
  };
}

type Records = Awaited<ReturnType<typeof seedNewsletter>>;
const own = (_: MatrixFixture, records: Records) => ({
  params: { listId: records.own.list, campaignId: records.own.campaign, templateId: records.own.template },
  excluded: [foreign, records.other.list, records.other.campaign, records.other.template, records.other.subscriber, records.other.domain],
});
const showsLocal = (text: string) => expect(text).toContain(local);

function listMutation(body: object) {
  return async ({ db, people }: MatrixFixture) => {
    const list = await createAudienceList(db, people.owner, people.tenant, { name: `Synthetic ${randomUUID()}` });
    return { params: { listId: list.id }, body: { ...body, version: list.version } };
  };
}

function groupMutation(body: object) {
  return async ({ db, people }: MatrixFixture) => {
    const group = await createGroupFromFilter(db, people.owner, people.tenant, {
      name: `Synthetic ${randomUUID()}`, state: fullState({}),
    });
    return { params: { groupId: group.id }, body: { ...body, ...versions } };
  };
}

export const newsletterCases = areaCases<Records>("/newsletter", [
  { path: "/audiences", method: "GET", ...read, prepare: own, verify: showsLocal },
  {
    path: "/audiences", method: "POST", ...legacyManage, tables: [newsletterAudiences],
    prepare: () => ({ body: { name: "Synthetic new audience" } }),
  },
  { path: "/lists", method: "GET", ...read, prepare: own, verify: showsLocal },
  {
    path: "/lists", method: "POST", ...legacyManage, tables: listTables,
    prepare: (_, records) => ({ body: { audienceId: records.own.audience, name: `Synthetic ${randomUUID()}` } }),
  },
  { path: "/segments", method: "GET", ...read, prepare: own, verify: showsLocal },
  {
    path: "/segments", method: "POST", ...legacyManage, tables: groupTables,
    prepare: (_, records) => ({
      body: { audienceId: records.own.audience, savedViewId: records.own.view, name: `Synthetic ${randomUUID()}` },
    }),
  },
  {
    path: "/lists/[listId]/subscribers", method: "GET", ...read, prepare: own,
    verify: (text, records, actor) => {
      if (actor.area === "newsletter" && !actor.extraGrants?.crm) expect(JSON.parse(text).subscribers).toEqual([]);
      else expect(text).toContain(records.own.subscriber);
    },
  },
  {
    path: "/lists/[listId]/subscribers/[subscriberId]", method: "PUT", ...crmManage, tables: subscriberTables,
    prepare: async ({ db, people }, records) => {
      const row = await createContact(db, people.owner, people.tenant, { name: local });
      const subscriber = await addNewsletterSubscriber(db, people.owner, people.tenant, { contactId: row.id });
      return { params: { listId: records.own.list, subscriberId: subscriber.id }, body: { state: "unsubscribed", version: 0 } };
    },
  },
  {
    path: "/subscribers", method: "POST", ...crmManage, tables: subscriberTables,
    prepare: async ({ db, people }) => {
      const row = await createContact(db, people.owner, people.tenant, { name: local });
      return { body: { contactId: row.id } };
    },
  },
  {
    path: "/subscribers/[subscriberId]", method: "PATCH", ...crmManage, tables: subscriberTables,
    prepare: async ({ db, people }) => {
      const row = await createContact(db, people.owner, people.tenant, { name: local });
      const subscriber = await addNewsletterSubscriber(db, people.owner, people.tenant, { contactId: row.id });
      return { params: { subscriberId: subscriber.id }, body: { version: subscriber.version, tags: ["synthetic"] } };
    },
  },
  {
    path: "/audience/lists", method: "POST", ...manage, tables: listTables,
    prepare: () => ({ body: { name: `Synthetic ${randomUUID()}` } }),
  },
  {
    path: "/audience/lists/[listId]", method: "PATCH", ...manage, tables: listTables,
    prepare: (fixture) => listMutation({ name: `Synthetic renamed ${randomUUID()}` })(fixture),
  },
  { path: "/audience/lists/[listId]", method: "DELETE", ...manage, tables: listTables, prepare: listMutation({}) },
  {
    path: "/audience/groups", method: "POST", ...manage, tables: groupTables,
    prepare: () => ({ body: { name: `Synthetic ${randomUUID()}`, state: fullState({}) } }),
  },
  {
    path: "/audience/groups/[groupId]", method: "PATCH", ...manage, tables: groupTables,
    prepare: (fixture) => groupMutation({ name: `Edited ${randomUUID()}` })(fixture),
  },
  { path: "/audience/groups/[groupId]", method: "DELETE", ...manage, tables: groupTables, prepare: groupMutation({}) },
  { path: "/campaigns", method: "GET", ...manage, prepare: own, verify: showsLocal },
  {
    path: "/campaigns", method: "POST", ...manage, tables: campaignTables,
    prepare: (_, records) => ({ body: draft(records.own.list) }),
  },
  {
    path: "/campaigns/[campaignId]", method: "GET", ...manage, prepare: own, verify: showsLocal,
    foreign: (records) => ({ foreign: { campaignId: records.other.campaign }, missing: { campaignId: randomUUID() } }),
  },
  {
    path: "/campaigns/[campaignId]", method: "PATCH", ...manage, tables: campaignTables,
    prepare: async ({ db, people }, records) => {
      const row = await writeCampaign(db, people.owner, people.tenant, draft(records.own.list));
      return { params: { campaignId: row.id }, body: { ...draft(records.own.list, "Synthetic revised campaign"), version: row.version } };
    },
  },
  {
    path: "/campaigns/[campaignId]/duplicate", method: "POST", ...manage, tables: campaignTables,
    prepare: (fixture, records) => ({ ...own(fixture, records), body: { name: "Synthetic copy" } }),
  },
  {
    path: "/recipient-estimate", method: "POST", ...manage, tables: subscriberTables,
    prepare: (_, records) => ({ body: { listIds: [records.own.list], segmentIds: [] } }),
  },
  { path: "/templates", method: "GET", ...manage, prepare: own, verify: showsLocal },
  { path: "/templates", method: "POST", ...manage, tables: templateTables, prepare: () => ({ body: template }) },
  {
    path: "/templates/[templateId]", method: "GET", ...manage, prepare: own, verify: showsLocal,
    foreign: (records) => ({ foreign: { templateId: records.other.template }, missing: { templateId: randomUUID() } }),
  },
  {
    path: "/templates/[templateId]", method: "PATCH", ...manage, tables: templateTables,
    prepare: async ({ db, people }) => {
      const row = await writeTemplate(db, people.owner, people.tenant, template);
      return { params: { templateId: row.id }, body: { ...template, name: "Synthetic revised template", version: row.version } };
    },
  },
  {
    path: "/templates/[templateId]", method: "DELETE", ...manage, tables: templateTables,
    prepare: async ({ db, people }) => {
      const row = await writeTemplate(db, people.owner, people.tenant, template);
      return { params: { templateId: row.id }, body: { version: row.version } };
    },
  },
  { path: "/analytics", method: "GET", ...analytics, prepare: own },
  { path: "/analytics/[campaignId]", method: "GET", ...analytics, prepare: own },
  { path: "/analytics/stats", method: "GET", ...analytics, prepare: own },
  { path: "/summary", method: "GET", ...analytics, prepare: own },
  { path: "/brand-kit", method: "GET", ...manage, prepare: own, verify: showsLocal },
  {
    path: "/brand-kit", method: "PUT", ...manage, tables: [newsletterBrandKits],
    prepare: async (fixture, records) => {
      const { rows: [row] } = await fixture.admin.query("SELECT version FROM newsletter_brand_kits WHERE tenant_id = $1", [fixture.people.tenant]);
      return { ...own(fixture, records), body: { version: row.version, kit: { ...defaultBrand, address: local } } };
    },
  },
  { path: "/settings", method: "GET", ...manage, prepare: own },
  {
    path: "/settings", method: "PUT", ...manage, staff: ["owner"], grants: ["newsletter"], tables: [newsletterSettings],
    prepare: () => ({ body: { version: 0, clickTracking: true } }),
  },
  { path: "/sender-setup", method: "GET", ...manage, prepare: own, verify: showsLocal },
  {
    path: "/sender-domains", method: "POST", ...manage, tables: [newsletterConnections],
    prepare: async ({ admin, people }) => {
      await admin.query("DELETE FROM public.newsletter_sender_rate_limits WHERE tenant_id = $1", [people.tenant]);
      return { body: { domain: `${randomUUID()}.example.invalid` } };
    },
  },
  {
    path: "/sender-domains/[domainId]", method: "DELETE", ...manage, tables: [newsletterConnections, newsletterIdentities],
    prepare: async ({ admin, db, people }) => {
      await admin.query("DELETE FROM public.newsletter_sender_rate_limits WHERE tenant_id = $1", [people.tenant]);
      const domain = await addDomain(db, people.owner, people.tenant, { domain: `${randomUUID()}.example.invalid` });
      return { params: { domainId: domain.id }, body: { version: domain.version } };
    },
  },
]);
