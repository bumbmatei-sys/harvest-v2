import "server-only";
import { checkCapacity, requireFeature } from "../plans";
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { auditLogs, officeConnectAttempts, officeConnections } from "../../db/schema";
import { message } from "../../i18n/messages";
import { AccessError, type Permission } from "../permissions";
import { withTenant } from "../tenancy";
import { officeEvidence, operationAvailable } from "./capabilities";
import { available, calendarWriteGrant, grant, officeNotice, operationKind, type Health, type OfficeAccount, type OfficeProvider, type OfficeRequest, type OfficeResult } from "./port";
import type { OfficeMailReview } from "./review";
import { OfficeProviderError, type Credential } from "./types";

export const OFFICE_INTEGRATION_ENABLED = false;
export const OFFICE_MAIL_SEND_ENABLED = false;
export const OFFICE_CALENDAR_WRITE_ENABLED = false;
/** Real provider file exports for Docs import. Off until the provider confirms the export endpoint (docs/acceptance/docs-drive-import.md). */
export const OFFICE_FILE_EXPORT_ENABLED = false;
export type Connection = typeof officeConnections.$inferSelect;
export type OfficeDeps = {
  provider: OfficeProvider;
  credential: Credential;
  now: () => Date;
  review: OfficeMailReview;
  /** Injected by unit and integration tests only. The HTTP gate never supplies a sender. */
  testDelivery?: true;
  /** Set by the route gate in local development only (`next dev`): sending goes into the in-memory demo mailbox, never anywhere else. Production, staging and every production build leave it off. */
  demoOutbox?: true;
  /** Set by the non-production route gate only. Calendar writes also need the synthetic provider and a non-production environment. */
  calendarWrites?: true;
  /** Set by the non-production route gate only: Docs import may export from the synthetic provider. */
  fileExports?: true;
};

const calendarWriteActions = ["createEvent", "updateEvent", "deleteEvent"];
/** The literal flag, or the synthetic provider behind the non-production route gate (`officeGateOpen`, which never opens in production). Real provider writes stay behind OFFICE_CALENDAR_WRITE_ENABLED. */
export const calendarWritesOn = (deps: Pick<OfficeDeps, "provider" | "calendarWrites">) =>
  OFFICE_CALENDAR_WRITE_ENABLED || (deps.calendarWrites === true && deps.provider.id === "fake");

/** Same rule as calendar writes: the literal flag, or the synthetic provider behind the non-production route gate. */
export const fileExportsOn = (deps: Pick<OfficeDeps, "provider" | "fileExports">) =>
  OFFICE_FILE_EXPORT_ENABLED || (deps.fileExports === true && deps.provider.id === "fake");

export const unavailable = () => new AccessError(404, message("Errors.workspaceUnavailable"));
export async function withOffice<T>(db: Database, actor: string, workspace: string, permission: Permission, deps: OfficeDeps | null,
  run: (tx: Transaction, tenant: string, deps: OfficeDeps) => Promise<T>) {
  if (!deps || (deps.provider.id !== "fake" && !OFFICE_INTEGRATION_ENABLED)) throw unavailable();
  const tenant = z.uuid().safeParse(workspace);
  if (!tenant.success) throw unavailable();
  try {
    return await withTenant(db, actor, tenant.data, permission, (tx, id) => run(tx, id, deps));
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw unavailable();
    throw error;
  }
}

export function connectionAccount(row: Connection): OfficeAccount | null {
  return row.platform && row.profileRef
    ? { ref: row.externalAccountRef, platform: row.platform, kind: row.kind, profileRef: row.profileRef } : null;
}

function connectionView(row: Connection, deps: OfficeDeps) {
  const operations = Object.keys(operationKind) as (keyof typeof operationKind)[];
  const compatible = row.platform && row.provider === deps.provider.id;
  return {
    id: row.id, kind: row.kind, platform: row.platform, health: compatible ? row.health : "reconnect_needed",
    grants: compatible ? row.grants : 0, noticeVersion: row.noticeVersion,
    capabilities: {
      ...(row.kind === "calendar" && row.platform && { meeting: compatible && (row.platform === "google" ? officeEvidence.googleCalendar.meet : officeEvidence.microsoftCalendar.teams) === "documented" ? "available" : "unavailable" }),
      ...Object.fromEntries(operations.filter(action => operationKind[action] === row.kind).map(action => [
      action, compatible && row.platform && operationAvailable(row.platform, action, row.provider === "fake")
        ? (calendarWriteActions.includes(action) && !calendarWritesOn(deps) ? "disabled" : "available")
        : "unavailable",
    ]))},
    ...(row.kind === "mail" && { send: (deps.testDelivery || deps.demoOutbox) && deps.provider.id === "fake" ? "available" : "disabled" }),
  };
}

/** Outcome only; calendar writes add the provider event reference. Never titles, notes, times or attendees. */
export const auditOffice = (tx: Transaction, tenantId: string, actorId: string, action: OfficeRequest["action"], targetId: string, outcome: string, eventRef?: string) =>
  tx.insert(auditLogs).values({ tenantId, actorId, action: `office.${action}`, targetId, metadata: eventRef ? { outcome, eventRef } : { outcome } });

const isTaken = (error: unknown): boolean => !!error && typeof error === "object" && ((error as { code?: unknown }).code === "23505" || isTaken((error as { cause?: unknown }).cause));

export async function officeConnection(tx: Transaction, tenant: string, owner: string, id: string | undefined, write: boolean) {
  if (!id) throw unavailable();
  const [row] = await tx.select().from(officeConnections).where(and(
    eq(officeConnections.tenantId, tenant), eq(officeConnections.ownerUserId, owner), eq(officeConnections.id, id),
  )).for(write ? "update" : "share");
  if (!row) throw unavailable();
  return row;
}

export function listOfficeConnections(db: Database, actor: string, workspace: string, deps: OfficeDeps | null = null) {
  return withOffice(db, actor, workspace, "office:connect", deps, async (tx, tenant, current) => {
    const rows = await tx.select().from(officeConnections).where(and(eq(officeConnections.tenantId, tenant), eq(officeConnections.ownerUserId, actor)))
      .orderBy(officeConnections.kind, officeConnections.createdAt, officeConnections.id);
    return { notice: officeNotice, connections: rows.map(row => connectionView(row, current)) };
  });
}

const cleanHealth = (value: Health, kind: Connection["kind"]): Health => {
  const base = value.grants & grant[kind];
  const grants = base ? base | (kind === "calendar" ? value.grants & calendarWriteGrant : 0) : 0;
  return { health: grants ? value.health : "reconnect_needed", grants };
};

export function providerFailure(error: unknown): OfficeResult {
  if (!(error instanceof OfficeProviderError)) throw error;
  switch (error.code) {
    case "NOT_FOUND": throw unavailable();
    case "CONFLICT": throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    case "INVALID_REQUEST": throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    case "RATE_LIMITED":
    case "TEMPORARY":
    case "AUTH": return { state: "temporarily_unavailable" };
    case "RECONNECT_NEEDED": return { state: "reconnect_needed" };
    case "UNAVAILABLE": return { state: "unavailable" };
    case "DISABLED": return { state: "disabled" };
  }
}

async function lockConnections(tx: Transaction, tenant: string, actor: string) {
  // All lifecycle mutations take this lock before any connection row lock.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["office", tenant, actor])}, 0))`);
}

type Lifecycle = Extract<OfficeRequest, { action: "startConnect" | "finishConnect" | "health" | "disconnect" }>;
export function officeLifecycle(db: Database, actor: string, workspace: string, request: Lifecycle, deps: OfficeDeps | null) {
  return withOffice(db, actor, workspace, "office:connect", deps, async (tx, tenant, current) => {
    const { provider, credential } = current;
    const owner = and(eq(officeConnections.tenantId, tenant), eq(officeConnections.ownerUserId, actor));
    const attempts = and(eq(officeConnectAttempts.tenantId, tenant), eq(officeConnectAttempts.ownerUserId, actor));
    const { action, input } = request;
    if (action !== "health") await lockConnections(tx, tenant, actor);
    if (action === "startConnect") await requireFeature(tx, tenant, "officeIntegrations");

    if (action === "startConnect") {
      if (input.access === "write" && !calendarWritesOn(current)) {
        await auditOffice(tx, tenant, actor, action, randomUUID(), "disabled");
        return { state: "disabled" } as const;
      }
      const files = input.kind === "files";
      const activeSlot = and(owner, eq(officeConnections.kind, input.kind), files
        ? eq(officeConnections.platform, input.platform) : isNotNull(officeConnections.platform));
      const [existing] = request.connectionId
        ? [await officeConnection(tx, tenant, actor, request.connectionId, true)]
        : await tx.select().from(officeConnections).where(activeSlot).for("update");
      const account = existing ? connectionAccount(existing) : null;
      if (existing && existing.kind !== input.kind) throw unavailable();
      if (account && ((files && !request.connectionId) || account.platform !== input.platform || existing?.provider !== provider.id)) {
        throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
      }
      if (files && existing && !account) {
        const [occupied] = await tx.select({ id: officeConnections.id }).from(officeConnections).where(activeSlot).for("update");
        if (occupied) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
      }
      const attemptId = randomUUID();
      let started;
      try {
        // The person's account of this platform, or the profile of an attempt still open: further uses join it, never a second profile.
        const mine = and(owner, eq(officeConnections.platform, input.platform), eq(officeConnections.provider, provider.id));
        const [sibling] = account ? [] : await tx.select().from(officeConnections).where(mine).orderBy(officeConnections.createdAt, officeConnections.id).limit(1);
        const [open] = account || sibling ? [] : await tx.select({ profileRef: officeConnectAttempts.profileRef }).from(officeConnectAttempts)
          .where(and(attempts, eq(officeConnectAttempts.platform, input.platform), eq(officeConnectAttempts.provider, provider.id))).limit(1);
        started = await provider.startConnect(credential, { attemptId, kind: input.kind, platform: input.platform, access: input.access, existing: account ?? undefined,
          ...(sibling?.profileRef && { join: { ref: sibling.externalAccountRef, profileRef: sibling.profileRef } }), ...(open && { profileRef: open.profileRef }) });
      } catch (error) {
        const result = providerFailure(error);
        await auditOffice(tx, tenant, actor, action, attemptId, result.state);
        return result;
      }
      await tx.delete(officeConnectAttempts).where(and(attempts, eq(officeConnectAttempts.kind, input.kind),
        files ? eq(officeConnectAttempts.platform, input.platform) : undefined));
      await tx.insert(officeConnectAttempts).values({
        tenantId: tenant, ownerUserId: actor, id: attemptId, provider: provider.id, connectionId: existing?.id,
        kind: input.kind, platform: input.platform, noticeVersion: input.noticeVersion, profileRef: started.profileRef,
        handoffRef: started.handoffRef, expiresAt: started.expiresAt,
      });
      await auditOffice(tx, tenant, actor, action, attemptId, "started");
      return { state: "pending", attemptId, url: started.url, expiresAt: started.expiresAt.toISOString() } as const;
    }

    if (action === "finishConnect") {
      const condition = and(attempts, eq(officeConnectAttempts.id, input.attemptId));
      const [attempt] = await tx.select().from(officeConnectAttempts).where(condition);
      if (!attempt || attempt.provider !== provider.id) throw unavailable();
      const existing = attempt.connectionId ? await officeConnection(tx, tenant, actor, attempt.connectionId, true) : null;
      const fail = async () => {
        await tx.delete(officeConnectAttempts).where(condition);
        await auditOffice(tx, tenant, actor, action, attempt.id, "failed");
        return { state: "failed" } as const;
      };
      if (attempt.expiresAt <= current.now()) return fail();
      const previous = existing && connectionAccount(existing);
      let result;
      try {
        result = await provider.finishConnect(credential, { ...attempt, expectedRef: previous?.ref });
      } catch (error) {
        const outcome = providerFailure(error);
        await auditOffice(tx, tenant, actor, action, attempt.id, outcome.state);
        return outcome;
      }
      if (result.state === "pending") return { state: "pending" } as const;
      if (result.state !== "connected") return fail();
      const update = { ...cleanHealth(result.health, attempt.kind), noticeVersion: attempt.noticeVersion };
      const connected = () => tx.execute(sql`select set_config('app.office_attempt_done', ${attempt.id}, true)`);
      let row;
      if (previous && existing) {
        if (previous.ref !== result.accountRef || previous.profileRef !== attempt.profileRef || previous.platform !== attempt.platform) return fail();
        [row] = await tx.update(officeConnections).set(update).where(and(owner, eq(officeConnections.id, existing.id))).returning();
      } else {
        // One Google/Microsoft account used across Mail/Calendar/Files counts as 1 slot in the shared external connection pool.
        const [sameAccount] = await tx.select({ id: officeConnections.id }).from(officeConnections)
          .where(and(eq(officeConnections.tenantId, tenant), eq(officeConnections.provider, provider.id),
            eq(officeConnections.externalAccountRef, result.accountRef), isNotNull(officeConnections.platform))).limit(1);
        if (!sameAccount) await checkCapacity(tx, tenant, "socialAccounts", 1);
        // A legacy row owns no valid grant; its replacement receives a fresh connection id.
        // Refused by the database when the account is someone else's, or this use already exists.
        try {
          [row] = await tx.transaction(inner => inner.insert(officeConnections).values({
            ...update, tenantId: tenant, ownerUserId: actor, kind: attempt.kind, platform: attempt.platform,
            profileRef: attempt.profileRef, provider: provider.id, externalAccountRef: result.accountRef,
          }).onConflictDoNothing().returning());
        } catch (error) {
          if (!isTaken(error)) throw error;
        }
        if (!row) return fail();
        if (existing) await tx.delete(officeConnections).where(and(owner, eq(officeConnections.id, existing.id)));
      }
      await connected();
      await tx.delete(officeConnectAttempts).where(condition);
      await auditOffice(tx, tenant, actor, action, row.id, row.health);
      return { state: "connected", connection: connectionView(row, current) } as const;
    }

    const row = await officeConnection(tx, tenant, actor, request.connectionId, true);
    const account = connectionAccount(row);
    const condition = and(owner, eq(officeConnections.id, row.id));
    if (account && row.provider !== provider.id) return { state: "unavailable" } as const;
    if (action === "health") {
      if (!account) return available(connectionView(row, current));
      let health;
      try {
        health = cleanHealth(await provider.health(credential, account), row.kind);
      } catch (error) {
        if (error instanceof OfficeProviderError && error.code === "NOT_FOUND") health = { health: "reconnect_needed", grants: 0 } as const;
        else {
          const result = providerFailure(error);
          await auditOffice(tx, tenant, actor, action, row.id, result.state);
          return result;
        }
      }
      await tx.update(officeConnections).set(health).where(condition);
      await auditOffice(tx, tenant, actor, action, row.id, health.health);
      return available(connectionView({ ...row, ...health }, current));
    }

    // Harvest stops using it now. When this was the account's last use, the database notes it and it is disconnected at the provider right after,
    // again and again until the provider confirms (release.ts).
    await tx.delete(officeConnections).where(condition);
    await auditOffice(tx, tenant, actor, action, row.id, "disconnected");
    return { state: "disconnected" } as const;
  });
}
