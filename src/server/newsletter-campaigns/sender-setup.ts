import { randomBytes } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { newsletterBrandKits, newsletterCampaignRevisions, newsletterConnections, newsletterIdentities, newsletterSesTenants } from "../../db/schema";
import { defaultBrand, isEmailDocument } from "../../lib/email/blocks";
import { message } from "../../i18n/messages";
import { AccessError } from "../permissions";
import { planEnforcementEnabled } from "../plans";
import { audit, conflict, id, unavailable, version, withNewsletter } from "./access";
import { FakeNewsletterProvider } from "./fake-provider";
import { requireSyntheticProvider } from "./provider-mode";
import { dnsInstructions, domainVerified, emailDomain } from "./identities";
import { checkNewsletterDomainQuota, checkNewsletterRateLimit } from "./rate-limits";
import { loadSesControlCredentials, sesDomainApiEnabled, type SesEnv } from "./ses-credentials";
import { buildRealDnsInstructions, configureMailFrom, createDomainIdentity, deleteDomainIdentity, getDomainIdentity } from "./ses-domains";

type Connection = typeof newsletterConnections.$inferSelect;
type Identity = typeof newsletterIdentities.$inferSelect;

const domainInput = z.object({ domain: z.string().trim().toLowerCase().max(253)
  .regex(/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/) }).strict();
const addressInput = z.object({ address: z.string().trim().max(300), version: version.optional() }).strict();

export type DomainStatus = "pending" | "verified" | "failed" | "revoked";

/** A domain is verified only while the provider's last answer is complete and fresh; never assumed. */
export function domainStatus(domain: Connection): DomainStatus {
  if (domain.revokedAt) return "revoked";
  return domainVerified(domain) ? "verified" : domain.checkedAt ? "failed" : "pending";
}

export function domainResponse(domain: Connection) {
  return {
    id: domain.id,
    domain: domain.domain,
    records: domain.records,
    version: domain.version,
    checks: { ownership: domain.ownership, spf: domain.spf, dkim: domain.dkim, bounce: domain.bounce, dmarc: domain.dmarc },
    checkedAt: domain.checkedAt,
    status: domainStatus(domain),
    provider: domain.provider,
    sendingStatus: domain.sendingStatus,
    revokedAt: domain.revokedAt,
    lastErrorCode: domain.lastErrorCode,
  };
}

export type IdentityStatus = "unverified" | "pending" | "verified" | "failed";

/** Sender: mailbox confirmed and its domain verified. Reply-to: mailbox confirmed. */
export function identityStatus(identity: Identity, domain: Connection | null): IdentityStatus {
  if (!identity.ownershipVerified) return identity.confirmationDigest ? "pending" : "unverified";
  if (identity.purpose !== "sender") return "verified";
  return domain && domainVerified(domain) ? "verified" : domain?.checkedAt ? "failed" : "pending";
}

export async function mailingAddress(tx: Transaction, tenant: string) {
  const [row] = await tx.select().from(newsletterBrandKits).where(eq(newsletterBrandKits.tenantId, tenant));
  return { address: (row?.kit.address ?? defaultBrand.address).trim(), version: row?.version ?? 0 };
}

export async function readiness(tx: Transaction, tenant: string) {
  const domains = await tx.select().from(newsletterConnections).where(eq(newsletterConnections.tenantId, tenant));
  const identities = await tx.select().from(newsletterIdentities).where(and(eq(newsletterIdentities.tenantId, tenant), eq(newsletterIdentities.enabled, true)));
  const byId = new Map(domains.map(domain => [domain.id, domain]));
  const verifiedSender = identities.some(row => row.purpose === "sender" && row.ownershipVerified && row.connectionId &&
    domainVerified(byId.get(row.connectionId)!));
  const items = {
    domain: domains.some(domainVerified),
    sender: verifiedSender,
    replyTo: identities.some(row => row.purpose === "reply-to" && row.ownershipVerified),
    mailingAddress: Boolean((await mailingAddress(tx, tenant)).address),
    // The renderer appends the unsubscribe link to every message; it cannot be missing.
    unsubscribe: true,
  };
  return { ...items, ready: Object.values(items).every(Boolean) };
}

/** Review and send refuse a message that would print "Mailing address not set". */
export async function assertMailingAddress(tx: Transaction, tenant: string, content: unknown) {
  const own = isEmailDocument(content) ? content.brand?.address?.trim() ?? "" : "";
  if (own || (!isEmailDocument(content) && (await mailingAddress(tx, tenant)).address)) return;
  throw new AccessError(409, message("Errors.mailingAddressRequired"), { code: "MAILING_ADDRESS_REQUIRED" });
}

export function senderSetup(db: Database, actor: string, workspace: string) {
  return withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    const domains = await tx.select().from(newsletterConnections).where(eq(newsletterConnections.tenantId, tenant)).orderBy(asc(newsletterConnections.domain));
    const identities = await tx.select().from(newsletterIdentities).where(eq(newsletterIdentities.tenantId, tenant)).orderBy(asc(newsletterIdentities.address));
    const [sesTenant] = await tx.select({ sendingStatus: newsletterSesTenants.sendingStatus })
      .from(newsletterSesTenants).where(eq(newsletterSesTenants.tenantId, tenant));
    const byId = new Map(domains.map(domain => [domain.id, domain]));
    // Addresses any campaign revision still names cannot be deleted; the screen shows that instead of offering the action.
    const used = new Set((await tx.select({ sender: newsletterCampaignRevisions.senderId, reply: newsletterCampaignRevisions.replyToId }).from(newsletterCampaignRevisions)
      .where(eq(newsletterCampaignRevisions.tenantId, tenant))).flatMap(row => [row.sender, row.reply]).filter(Boolean));
    const senders = new Map<string, number>();
    for (const row of identities) if (row.connectionId) senders.set(row.connectionId, (senders.get(row.connectionId) ?? 0) + 1);
    return {
      identities: identities.map(row => {
        const { confirmationDigest, ...visible } = row, domain = row.connectionId ? byId.get(row.connectionId) ?? null : null;
        return { ...visible, confirmationPending: Boolean(confirmationDigest), domain: domain?.domain ?? null,
          status: identityStatus(row, domain), inUse: used.has(row.id) };
      }),
      domains: domains.map(domain => ({ ...domainResponse(domain), senderCount: senders.get(domain.id) ?? 0 })),
      mailingAddress: await mailingAddress(tx, tenant),
      readiness: await readiness(tx, tenant),
      tenantSendingStatus: sesTenant?.sendingStatus ?? "active",
      sending: "off" as const,
    };
  });
}

export async function addDomain(
  db: Database,
  actor: string,
  workspace: string,
  raw: unknown,
  env: SesEnv = process.env,
  fetchImpl?: typeof fetch,
) {
  const useSesApi = sesDomainApiEnabled(env);
  if (!useSesApi) requireSyntheticProvider(env);
  const { domain } = domainInput.parse(raw);

  // Check rate limit and domain quota before any external SES API call.
  await withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    await checkNewsletterRateLimit(tx, tenant, "domainRegister");
    await checkNewsletterDomainQuota(tx, tenant, { enforce: useSesApi || planEnforcementEnabled(env) });
    const [existing] = await tx.select({ id: newsletterConnections.id }).from(newsletterConnections)
      .where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.domain, domain)));
    if (existing) throw conflict("DOMAIN_EXISTS");
  });

  const ownershipToken = randomBytes(24).toString("base64url");
  let records = dnsInstructions(domain, ownershipToken);
  let provider: "synthetic" | "ses" = "synthetic";
  let mailFromDomain: string | null = null;
  let dkimTokens: string[] | null = null;

  let sesIdentityCreated = false;
  try {
    if (useSesApi) {
      const { region } = loadSesControlCredentials(env);
      const identity = await createDomainIdentity(env, domain, { transport: fetchImpl });
      sesIdentityCreated = true;
      const mailFrom = await configureMailFrom(env, domain, "bounce", { transport: fetchImpl });
      dkimTokens = identity.dkimAttributes.tokens.slice(0, 3);
      mailFromDomain = mailFrom.mailFromDomain;
      records = buildRealDnsInstructions(domain, `harvest-verification=${ownershipToken}`, dkimTokens, mailFromDomain, region);
      provider = "ses";
    }

    return await withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('newsletter_domain_quota'), hashtext(${tenant}::text))`);
      await checkNewsletterDomainQuota(tx, tenant, { enforce: useSesApi || planEnforcementEnabled(env) });
      const { rows: [created] } = await tx.execute<{ id: string }>(sql`insert into public.newsletter_connections (tenant_id,domain,records,provider,mail_from_domain,dkim_tokens)
        values (${tenant}::uuid,${domain},${JSON.stringify(records)}::jsonb,${provider},${mailFromDomain},${dkimTokens ? JSON.stringify(dkimTokens) : null}::jsonb)
        on conflict (tenant_id,domain) do nothing returning id`);
      if (!created) throw conflict("DOMAIN_EXISTS");
      await audit(tx, tenant, actor, "newsletter.domain.create", created.id, 1);
      const [row] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, created.id)));
      return domainResponse(row);
    });
  } catch (error) {
    if (sesIdentityCreated) {
      try {
        await deleteDomainIdentity(env, domain, { transport: fetchImpl });
      } catch {
        console.error("newsletter_domain_ses_cleanup_failed");
      }
    }
    throw error;
  }
}

/** Asks the provider port (SES domain API when enabled, otherwise synthetic) outside any transaction, then records its answer. Never marks a domain verified on its own. */
export async function verifyDomain(
  db: Database,
  actor: string,
  workspace: string,
  domainId: string,
  provider: Pick<FakeNewsletterProvider, "domain"> = new FakeNewsletterProvider(),
  env: SesEnv = process.env,
  fetchImpl?: typeof fetch,
) {
  const useSesApi = sesDomainApiEnabled(env);
  if (!useSesApi) requireSyntheticProvider(env);
  const current = await withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    await checkNewsletterRateLimit(tx, tenant, "domainVerify");
    const [row] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, id(domainId))));
    if (!row) throw unavailable();
    if (row.revokedAt) throw conflict("DOMAIN_REVOKED");
    return row;
  });

  if (useSesApi) {
    const sesState = await getDomainIdentity(env, current.domain, { transport: fetchImpl });
    const ownership = sesState.verifiedForSendingStatus || sesState.verificationStatus === "SUCCESS";
    const dkim = sesState.dkimAttributes.status === "SUCCESS";
    const bounce = sesState.mailFromAttributes?.mailFromDomainStatus === "SUCCESS";
    const spf = bounce;
    const dmarc = false;
    const dkimTokens = sesState.dkimAttributes.tokens.slice(0, 3);
    const mailFromDomain = sesState.mailFromAttributes?.mailFromDomain ?? current.mailFromDomain;
    return withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
      const { rows: [revision] } = await tx.execute<{ xmin: string }>(
        sql`select xmin::text as xmin from public.newsletter_connections where tenant_id = ${tenant}::uuid and id = ${current.id}::uuid`,
      );
      if (!revision?.xmin) throw unavailable();
      const { rows: [result] } = await tx.execute<{ checked: boolean }>(
        sql`select public.newsletter_domain_verify_ses_state(
          ${tenant}::uuid, ${current.id}::uuid, ${revision.xmin},
          ${ownership}, ${spf}, ${dkim}, ${bounce}, ${dmarc},
          ${null}, ${mailFromDomain}, ${JSON.stringify(dkimTokens)}::jsonb, ${null}
        ) as checked`,
      );
      if (!result?.checked) throw conflict("STALE_VERSION");
      const [row] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, current.id)));
      await audit(tx, tenant, actor, "newsletter.domain.verify", current.id, row.version);
      return domainResponse(row);
    });
  }

  const status = await provider.domain(current.domain, current.records);
  return withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    const { rows: [result] } = await tx.execute<{ checked: boolean }>(sql`select public.newsletter_verify_domain(${tenant}::uuid,${current.id}::uuid,${current.version}::integer,
      ${status?.ownership ?? false},${status?.spf ?? false},${status?.dkim ?? false},${status?.bounce ?? false},${status?.dmarc ?? false}) as checked`);
    if (!result?.checked) throw conflict("STALE_VERSION");
    const [row] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, current.id)));
    await audit(tx, tenant, actor, "newsletter.domain.verify", current.id, row.version);
    return domainResponse(row);
  });
}

const versionInput = z.object({ version }).strict();
const revokeInput = z.object({ reason: z.string().trim().max(500).optional() }).strict();

/** Removes a sending domain that has no sender addresses. Delete or move the addresses first. */
export function removeDomain(db: Database, actor: string, workspace: string, domainId: string, raw: unknown) {
  return withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    const { version: expected } = versionInput.parse(raw);
    const { rows: [result] } = await tx.execute<{ outcome: string }>(sql`select public.newsletter_remove_domain(${tenant}::uuid,${id(domainId)}::uuid,${expected}::integer) as outcome`);
    if (result?.outcome === "missing") throw unavailable();
    if (result?.outcome === "stale") throw conflict("STALE_VERSION");
    if (result?.outcome === "has_senders") throw new AccessError(409, message("Errors.domainHasSenders"), { code: "DOMAIN_HAS_SENDERS" });
    await audit(tx, tenant, actor, "newsletter.domain.remove", domainId, expected);
    return { removed: true as const };
  });
}

/** Issues fresh DNS records for a domain. Every check goes back to "not checked", so the domain and its sender addresses are unverified until the next check. Synthetic records only. */
export function reissueDomain(db: Database, actor: string, workspace: string, domainId: string, raw: unknown, env: SesEnv = process.env) {
  requireSyntheticProvider(env);
  return withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    await checkNewsletterRateLimit(tx, tenant, "domainReissue");
    const { version: expected } = versionInput.parse(raw);
    const [row] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, id(domainId))));
    if (!row) throw unavailable();
    if (row.revokedAt) throw conflict("DOMAIN_REVOKED");
    const records = dnsInstructions(row.domain, randomBytes(24).toString("base64url"));
    const { rows: [result] } = await tx.execute<{ done: boolean }>(sql`select public.newsletter_reissue_domain(${tenant}::uuid,${row.id}::uuid,${expected}::integer,${JSON.stringify(records)}::jsonb) as done`);
    if (!result?.done) throw conflict("STALE_VERSION");
    const [fresh] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, row.id)));
    await audit(tx, tenant, actor, "newsletter.domain.reissue", row.id, fresh.version);
    return domainResponse(fresh);
  });
}

/** Revokes a sending domain, clears verification flags, suspends its sending status, and deletes the SES identity when enabled. */
export async function revokeDomain(
  db: Database,
  actor: string,
  workspace: string,
  domainId: string,
  rawReason: string | undefined,
  env: SesEnv = process.env,
  fetchImpl?: typeof fetch,
) {
  const { reason } = revokeInput.parse({ reason: rawReason });
  const revoked = await withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    await checkNewsletterRateLimit(tx, tenant, "domainRevoke");
    const targetId = id(domainId);
    const [existing] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, targetId)));
    if (!existing) throw unavailable();
    if (existing.revokedAt) throw conflict("DOMAIN_REVOKED");
    const { rows: [result] } = await tx.execute<{ revoked: boolean }>(
      sql`select public.newsletter_revoke_domain(${tenant}::uuid,${targetId}::uuid,${reason ?? null}) as revoked`,
    );
    if (!result?.revoked) throw conflict("DOMAIN_REVOKED");
    const [fresh] = await tx.select().from(newsletterConnections).where(and(eq(newsletterConnections.tenantId, tenant), eq(newsletterConnections.id, targetId)));
    await audit(tx, tenant, actor, "newsletter.domain.revoke", targetId, fresh.version);
    return fresh;
  });

  if (sesDomainApiEnabled(env) && revoked.provider === "ses") {
    try {
      await deleteDomainIdentity(env, revoked.domain, { transport: fetchImpl });
    } catch {
      console.error("newsletter_domain_ses_delete_failed");
    }
  }
  return domainResponse(revoked);
}

/** One field, stored on the ministry's brand kit so new emails start with it. */
export function saveMailingAddress(db: Database, actor: string, workspace: string, raw: unknown) {
  return withNewsletter(db, actor, workspace, "newsletter:delivery", async (tx, tenant) => {
    const input = addressInput.parse(raw);
    const [row] = await tx.select().from(newsletterBrandKits).where(eq(newsletterBrandKits.tenantId, tenant)).for("update");
    if (!row) {
      if (input.version) throw conflict("STALE_VERSION");
      const [created] = await tx.insert(newsletterBrandKits).values({ tenantId: tenant, kit: { ...defaultBrand, address: input.address } }).onConflictDoNothing().returning();
      if (!created) throw conflict("STALE_VERSION");
      await audit(tx, tenant, actor, "newsletter.brand_kit.save", tenant, 1);
      return { address: created.kit.address.trim(), version: created.version };
    }
    if (input.version !== row.version) throw conflict("STALE_VERSION");
    const [updated] = await tx.update(newsletterBrandKits).set({ kit: { ...row.kit, address: input.address }, version: row.version + 1, updatedAt: sql`now()` })
      .where(eq(newsletterBrandKits.tenantId, tenant)).returning();
    await audit(tx, tenant, actor, "newsletter.brand_kit.save", tenant, updated.version);
    return { address: updated.kit.address.trim(), version: updated.version };
  });
}

export { emailDomain };
