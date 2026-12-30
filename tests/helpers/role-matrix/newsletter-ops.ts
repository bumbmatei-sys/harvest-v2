import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  files, newsletterAutomations, newsletterBrandKits, newsletterCampaigns, newsletterConnections, newsletterIdentities, newsletterSettings, newsletterSignupForms,
  newsletterSubscribers, newsletterSubscriptions,
} from "@/db/schema";
import { defaultBrand, newBlock, newId } from "@/lib/email/blocks";
import { createContact, recordConsent } from "@/server/contacts";
import { addNewsletterSubscriber, setNewsletterSubscription } from "@/server/newsletter";
import { createAutomation } from "@/server/newsletter-automations";
import { createIdentity } from "@/server/newsletter-campaigns/identities";
import { createNewsletterSignupFormDraft } from "@/server/newsletter-forms";
import { createNewsletterSignupForm } from "@/server/newsletter-public";
import { seedNewsletter } from "./newsletter";
import { eventStorage } from "./event-storage";
import { areaCases, permit, type MatrixFixture } from "./cases";

const steps = () => [
  { id: newId(), type: "email" as const, subject: "Synthetic matrix", preheader: "", content: { version: 2 as const, brand: { ...defaultBrand, address: "1 Main Street" },
    blocks: [newBlock("text", { text: "Synthetic matrix" }, newId())] } },
  { id: newId(), type: "end" as const },
];

export async function seedNewsletterOps(fixture: MatrixFixture) {
  const base = await seedNewsletter(fixture);
  const { db, people } = fixture;
  const extra = async (tenant: string, user: string, list: string, domain: string) => {
    const automation = await createAutomation(db, user, tenant, { name: "Synthetic matrix automation", trigger: { type: "list", listId: list }, steps: steps() });
    const form = await createNewsletterSignupFormDraft(db, user, tenant, { listIds: [list] });
    const identity = await createIdentity(db, user, tenant, { address: `matrix@${domain}`, purpose: "sender" }, { confirmMailbox: async () => undefined });
    const { rows: [connection] } = await fixture.admin.query("SELECT id FROM newsletter_connections WHERE tenant_id = $1 LIMIT 1", [tenant]);
    return { automation: automation.id as string, form: form.id as string, identity: identity.identity.id as string, connection: String(connection.id) };
  };
  return {
    ...base,
    ownOps: await extra(people.tenant, people.owner, base.own.list, base.own.domain),
    otherOps: await extra(people.other, people.outsider, base.other.list, base.other.domain),
  };
}

type Records = Awaited<ReturnType<typeof seedNewsletterOps>>;
const ids = (_: MatrixFixture, records: Records) => ({
  params: {
    listId: records.own.list, campaignId: records.own.campaign, automationId: records.ownOps.automation, runId: randomUUID(),
    formId: records.ownOps.form, domainId: records.ownOps.connection, identityId: records.ownOps.identity,
  },
  excluded: [records.other.list, records.other.campaign, records.otherOps.automation, records.otherOps.form, records.otherOps.identity, records.other.domain],
});
const withBody = (body: unknown) => (fixture: MatrixFixture, records: Records) => ({ ...ids(fixture, records), body });
const foreign = (key: "automation" | "form" | "identity", param: string) => (records: Records) => ({
  foreign: { [param]: records.otherOps[key] }, missing: { [param]: randomUUID() },
});

const forms = permit("newsletter:manage", 403);
const delivery = permit("newsletter:delivery", 404);
const campaigns = permit("newsletter:campaigns", 404);
const analytics = permit("newsletter:analytics", 404);
const formsWithCrm = { ...forms, additionalGrant: "crm" } as const;
const campaignTables = [newsletterCampaigns, newsletterSettings] as const;
/** Delivery steps need a reviewed, signed dispatch; a permitted caller reaches that check, which proves the role boundary before it. */
const boundary = { status: 400, tables: campaignTables, prepare: withBody({}) } as const;

export const newsletterOpsCases = areaCases<Records>("/newsletter", [
  { path: "/audience/lists/[listId]/people", method: "POST", ...permit("newsletter:manage", 404), tables: [newsletterSubscribers, newsletterSubscriptions],
    prepare: async (fixture, records) => {
      const { db, people } = fixture;
      const contact = await createContact(db, people.owner, people.tenant, { name: "Synthetic list person", email: `matrix-${randomUUID()}@example.invalid` });
      await recordConsent(db, people.owner, people.tenant, contact.id, { channel: "email", status: "granted", purpose: "newsletter",
        noticeVersion: "notice-v1", source: "Synthetic fixture", evidence: "Synthetic role checks" });
      return { ...ids(fixture, records), body: { contactIds: [contact.id] } };
    } },
  // Removing someone touches their CRM contact, so Newsletter access alone receives the same 404 as a missing person.
  { path: "/audience/lists/[listId]/people", method: "DELETE", ...permit("newsletter:manage", 404), additionalGrant: "crm",
    deniedFor: (actor) => actor.area === "newsletter" && actor.level === "manage" ? 404 : undefined, tables: [newsletterSubscribers, newsletterSubscriptions],
    prepare: async (fixture, records) => {
      const { db, people } = fixture;
      const contact = await createContact(db, people.owner, people.tenant, { name: "Synthetic list person", email: `matrix-${randomUUID()}@example.invalid` });
      await recordConsent(db, people.owner, people.tenant, contact.id, { channel: "email", status: "granted", purpose: "newsletter",
        noticeVersion: "notice-v1", source: "Synthetic fixture", evidence: "Synthetic role checks" });
      const subscriber = await addNewsletterSubscriber(db, people.owner, people.tenant, { contactId: contact.id });
      const subscription = await setNewsletterSubscription(db, people.owner, people.tenant, records.own.list, subscriber.id, { state: "subscribed", version: 0 });
      return { ...ids(fixture, records), body: { subscriberId: subscriber.id, version: subscription.version } };
    } },
  // Automations run behind their synthetic switch and the campaign capability.
  { path: "/automations", method: "GET", ...campaigns, prepare: ids },
  { path: "/automations", method: "POST", ...campaigns, tables: [newsletterAutomations],
    prepare: (fixture, records) => ({ ...ids(fixture, records), body: { name: "Synthetic matrix new", trigger: { type: "list", listId: records.own.list }, steps: steps() } }) },
  { path: "/automations/[automationId]", method: "GET", ...campaigns, prepare: ids, foreign: foreign("automation", "automationId") },
  { path: "/automations/[automationId]", method: "PATCH", ...campaigns, tables: [newsletterAutomations],
    prepare: async (fixture, records) => {
      const made = await createAutomation(fixture.db, fixture.people.owner, fixture.people.tenant, { name: "Synthetic matrix", trigger: { type: "list", listId: records.own.list }, steps: steps() });
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, automationId: made.id }, body: { version: made.version, name: "Synthetic matrix renamed" } };
    } },
  // Runs are filtered by ministry, so another ministry's automation reads as the same empty list as a missing one.
  { path: "/automations/[automationId]/runs", method: "GET", ...campaigns, prepare: ids,
    foreign: (records) => ({ ...foreign("automation", "automationId")(records), status: 200 }), verify: (text) => expect(JSON.parse(text)).toEqual({ items: [] }) },
  { path: "/automations/[automationId]/clicks", method: "GET", ...analytics, prepare: ids, foreign: foreign("automation", "automationId") },
  // Campaign delivery.
  { path: "/campaigns/[campaignId]/review", method: "POST", ...delivery, ...boundary },
  { path: "/campaigns/[campaignId]/schedule", method: "POST", ...delivery, ...boundary },
  { path: "/campaigns/[campaignId]/send", method: "POST", ...delivery, ...boundary },
  { path: "/campaigns/[campaignId]/cancel", method: "POST", ...delivery, ...boundary },
  { path: "/campaigns/[campaignId]/reschedule", method: "POST", ...delivery, ...boundary },
  { path: "/campaigns/[campaignId]/send-test", method: "POST", ...delivery, ...boundary, status: 409 },
  { path: "/campaigns/[campaignId]/test-sink", method: "POST", ...campaigns, tables: campaignTables, prepare: withBody({}) },
  { path: "/campaigns/[campaignId]/delivery-status", method: "GET", ...analytics, prepare: ids },
  { path: "/mailing-address", method: "PUT", ...delivery, tables: [newsletterBrandKits],
    prepare: async (fixture, records) => {
      const { rows } = await fixture.admin.query("SELECT version FROM newsletter_brand_kits WHERE tenant_id = $1", [fixture.people.tenant]);
      return { ...ids(fixture, records), body: { address: "1 Main Street, Example City", ...(rows[0] ? { version: rows[0].version } : {}) } };
    } },
  // Sender domains and identities on the synthetic provider.
  { path: "/sender-domains/[domainId]/verify", method: "POST", ...delivery, tables: [newsletterConnections],
    prepare: async (fixture, records) => {
      await fixture.admin.query("DELETE FROM public.newsletter_sender_rate_limits WHERE tenant_id = $1", [fixture.people.tenant]);
      return ids(fixture, records);
    } },
  { path: "/sender-domains/[domainId]/reissue", method: "POST", ...delivery, tables: [newsletterConnections],
    prepare: async (fixture, records) => {
      await fixture.admin.query("DELETE FROM public.newsletter_sender_rate_limits WHERE tenant_id = $1", [fixture.people.tenant]);
      const { rows } = await fixture.admin.query("SELECT version FROM newsletter_connections WHERE id = $1", [records.ownOps.connection]);
      return { ...ids(fixture, records), body: { version: rows[0].version } };
    } },
  { path: "/sender-domains/[domainId]/revoke", method: "POST", ...delivery, tables: [newsletterConnections],
    prepare: async (fixture, records) => {
      await fixture.admin.query("DELETE FROM public.newsletter_sender_rate_limits WHERE tenant_id = $1", [fixture.people.tenant]);
      await fixture.admin.query(
        "UPDATE public.newsletter_connections SET revoked_at = NULL, revocation_reason = NULL, sending_status = 'active' WHERE id = $1",
        [records.ownOps.connection],
      );
      return { ...ids(fixture, records), body: { reason: "matrix revoke" } };
    } },
  { path: "/sender-identities", method: "GET", ...delivery, prepare: ids },
  { path: "/sender-identities", method: "POST", ...delivery, tables: [newsletterIdentities],
    prepare: (fixture, records) => ({ ...ids(fixture, records), body: { address: `matrix-${randomUUID().slice(0, 8)}@${records.own.domain}`, purpose: "reply-to" } }) },
  { path: "/sender-identities/[identityId]", method: "PATCH", ...delivery, status: 409, tables: [newsletterIdentities], prepare: withBody({ enabled: false, version: 99 }) },
  { path: "/sender-identities/[identityId]", method: "DELETE", ...delivery, status: 409, tables: [newsletterIdentities], prepare: withBody({ version: 99 }) },
  { path: "/sender-identities/[identityId]/test-code", method: "GET", ...delivery, prepare: ids, foreign: foreign("identity", "identityId") },
  // Signup forms.
  { path: "/forms", method: "GET", ...forms, prepare: ids },
  // A signup form creates CRM people, so drafting and reading counts also need CRM at manage.
  { path: "/forms", method: "POST", ...formsWithCrm, tables: [newsletterSignupForms], prepare: (fixture, records) => ({ ...ids(fixture, records), body: { listIds: [records.own.list] } }) },
  { path: "/forms/[formId]/counts", method: "GET", ...formsWithCrm, deniedFor: (actor) => actor.area === "newsletter" && actor.level === "manage" ? 404 : undefined, prepare: ids, foreign: foreign("form", "formId") },
  // A draft has no public code yet, so a permitted caller receives 404 while everyone else is refused with 403.
  { path: "/forms/[formId]/qr", method: "GET", ...formsWithCrm, status: 404, prepare: ids, deniedFor: (actor) => actor.area === "crm" ? 404 : undefined },
  { path: "/forms/[formId]/archive", method: "POST", ...forms, tables: [newsletterSignupForms],
    prepare: async (fixture, records) => {
      const form = await createNewsletterSignupFormDraft(fixture.db, fixture.people.owner, fixture.people.tenant, { listIds: [records.own.list] });
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, formId: form.id } };
    } },
  { path: "/signup-forms", method: "POST", ...forms, tables: [newsletterSignupForms], prepare: (fixture, records) => ({ ...ids(fixture, records), body: { listId: records.own.list } }) },
  { path: "/signup-forms/[formId]", method: "PATCH", ...forms, tables: [newsletterSignupForms],
    prepare: async (fixture, records) => {
      const form = await createNewsletterSignupForm(fixture.db, fixture.people.owner, fixture.people.tenant, { listId: records.own.list });
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, formId: form.id }, body: { version: 1, active: true } };
    } },
  // Campaign images (storage is replaced by the synthetic adapter in the test file).
  { path: "/images", method: "GET", ...campaigns, prepare: ids },
  // One run of the ministry's automation, for its step log.
  { path: "/automations/[automationId]/runs/[runId]", method: "GET", ...campaigns,
    prepare: async (fixture, records) => {
      await fixture.admin.query("DELETE FROM newsletter_automation_runs WHERE automation_id = $1", [records.ownOps.automation]);
      const { rows: [run] } = await fixture.admin.query(`INSERT INTO newsletter_automation_runs (tenant_id, automation_id, contact_id, list_id)
        SELECT $1, $2, contact_id, $3 FROM newsletter_subscribers WHERE id = $4 RETURNING id`,
        [fixture.people.tenant, records.ownOps.automation, records.own.list, records.own.subscriber]);
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, runId: String(run.id) } };
    },
    verify: (text) => expect(JSON.parse(text)).toEqual({ items: [] }) },
  // A pending image by the caller when they may upload, otherwise by the owner: only the uploader confirms it.
  { path: "/images/[fileId]/confirm", method: "POST", ...campaigns, tables: [files],
    prepare: async (fixture, records, actor) => {
      const permitted = (campaigns.staff as readonly string[]).includes(actor.label)
        || (actor.area === campaigns.grants?.[0] && (campaigns.grants?.slice(1) as readonly string[]).includes(actor.level ?? ""));
      const { createNewsletterImageUpload } = await import("@/server/newsletter-campaigns/images");
      const { file } = await createNewsletterImageUpload(fixture.db, eventStorage(), permitted && actor.user ? actor.user : fixture.people.owner, fixture.people.tenant,
        { name: "matrix.png", mime: "image/png", size: 12, checksum: "a".repeat(64) }) as { file: { id: string } };
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, fileId: file.id } };
    } },
]);

export const newsletterOpsCollaborators = [{
  label: "collaborator with Newsletter and CRM manage", user: "matrix-newsletter-and-crm", area: "newsletter" as const, level: "manage" as const, extraGrants: { crm: "manage" as const },
}];
