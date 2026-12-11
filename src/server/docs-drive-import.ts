import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, docFolders, docPages, docs, officeConnections } from "../db/schema";
import { message } from "../i18n/messages";
import { can } from "../lib/permissions";
import { docLimits } from "../lib/docs";
import { DriveImportError, exportToDoc, importableKind, type DriveImportKind } from "../lib/docs-drive-import";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { audit, bad, requireDocsEnabled } from "./docs-access";
import { auditOffice, connectionAccount, fileExportsOn, OFFICE_INTEGRATION_ENABLED, providerFailure, unavailable, type Connection, type OfficeDeps } from "./office-provider/connections";
import { grant, type FileDetail, type OfficeAccount, type OfficePlatform } from "./office-provider/port";
import { OfficeProviderError } from "./office-provider/types";

// Import from Drive (docs/acceptance/docs-drive-import.md): a person's own connected drive (the private Office files connection) is searched on the server for
// documents and spreadsheets; one chosen file is exported once, converted and sanitised into a new doc owned by that person. Only the source kind, the import
// time (the audit row) and the request key are recorded: no provider file id, no sync back. Anything the caller may not do answers the same neutral 404.

export type DriveSource = { connectionId: string; platform: OfficePlatform };
export type DriveImportItem = DriveSource & { ref: string; name: string; kind: DriveImportKind; modifiedAt: string | null };
type ImportOutcome = { state: "imported"; id: string } | { state: "unavailable" | "reconnect_needed" | "temporarily_unavailable" | "disabled" };

const sourceKind = { google: "googleDrive", microsoft: "oneDrive" } as const;
const searchInput = z.strictObject({ q: z.string().trim().max(300).optional() });
const importInput = z.strictObject({ connectionId: z.uuid(), fileRef: z.string().min(1).max(200), requestKey: z.uuid(), folderId: z.uuid().nullable().optional() });
const fileList = z.object({ items: z.array(z.object({ ref: z.string(), name: z.string(), kind: z.string(), mimeType: z.string().nullish(), modifiedAt: z.string().nullish() }).loose()) }).loose();

/** Docs writing in this ministry, plus the person's own Office files permission. Everything refused (other ministry, role, gate) answers 404. */
async function withDriveImport<T>(db: Database, actor: string, workspace: string, deps: OfficeDeps | null,
  run: (tx: Transaction, tenant: string, deps: OfficeDeps) => Promise<T>) {
  requireDocsEnabled();
  if (!deps || (deps.provider.id !== "fake" && !OFFICE_INTEGRATION_ENABLED)) throw unavailable();
  const tenant = z.uuid().safeParse(workspace);
  if (!tenant.success) throw unavailable();
  try {
    return await withTenant(db, actor, tenant.data, "docs:write", async (tx, tenantId, _role, access) => {
      if (!can(access, "office:files")) throw unavailable();
      return run(tx, tenantId, deps);
    });
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw unavailable();
    throw error;
  }
}

/** The caller's own files connections that can be read now (healthy, current provider, the files grant). */
const usable = (row: Connection, deps: OfficeDeps) => row.kind === "files" && row.platform !== null && row.provider === deps.provider.id
  && row.health === "healthy" && (row.grants & grant.files) !== 0 && connectionAccount(row) !== null;
async function ownConnections(tx: Transaction, tenant: string, actor: string, deps: OfficeDeps) {
  const rows = await tx.select().from(officeConnections).where(and(eq(officeConnections.tenantId, tenant), eq(officeConnections.ownerUserId, actor), eq(officeConnections.kind, "files")))
    .orderBy(officeConnections.createdAt, officeConnections.id);
  return rows.filter((row) => usable(row, deps));
}

/** Whether the Docs list offers Import from drive to this person (never throws; false when anything is missing). */
export async function driveImportAvailable(db: Database, actor: string, workspace: string, deps: OfficeDeps | null) {
  try { return await withDriveImport(db, actor, workspace, deps, async (tx, tenant, current) => (await ownConnections(tx, tenant, actor, current)).length > 0); }
  catch { return false; }
}

/** Server-side search over the person's own drives: documents and spreadsheets only (no folders, no other files). Without a search, the top level of each drive. */
export function searchDriveFiles(db: Database, actor: string, workspace: string, raw: unknown, deps: OfficeDeps | null) {
  return withDriveImport(db, actor, workspace, deps, async (tx, tenant, current) => {
    const query = searchInput.parse(raw ?? {});
    const rows = await ownConnections(tx, tenant, actor, current);
    if (!rows.length) throw unavailable();
    const items: DriveImportItem[] = [];
    let failed = 0;
    for (const row of rows) {
      const account = connectionAccount(row)!;
      try {
        const result = await current.provider.perform(current.credential, account, { action: "files", input: { limit: 50, ...(query.q ? { search: query.q } : {}) } });
        await auditOffice(tx, tenant, actor, "files", row.id, result.state);
        if (result.state !== "available") { failed++; continue; }
        for (const item of fileList.parse(result.data).items) {
          const kind = item.kind === "file" ? importableKind(item.mimeType) : null;
          if (kind) items.push({ connectionId: row.id, platform: account.platform, ref: item.ref, name: item.name, kind, modifiedAt: item.modifiedAt ?? null });
        }
      } catch (error) {
        if (!(error instanceof OfficeProviderError)) throw error;
        await auditOffice(tx, tenant, actor, "files", row.id, "temporarily_unavailable");
        failed++;
      }
    }
    return { sources: rows.map((row) => ({ connectionId: row.id, platform: row.platform! })), items, partial: failed > 0 };
  });
}

/** One file becomes a new private doc of the importer. The same request key returns the doc it already made (no second export, no second doc). */
export function importFromDrive(db: Database, actor: string, workspace: string, raw: unknown, deps: OfficeDeps | null): Promise<ImportOutcome> {
  return withDriveImport(db, actor, workspace, deps, async (tx, tenant, current) => {
    const input = importInput.parse(raw);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["docs-drive-import", tenant, actor, input.requestKey])}, 0))`);
    const [done] = await tx.select({ id: auditLogs.targetId }).from(auditLogs).where(and(eq(auditLogs.tenantId, tenant), eq(auditLogs.actorId, actor), eq(auditLogs.action, "docs.import"),
      sql`${auditLogs.metadata}->>'mode' = 'drive'`, sql`${auditLogs.metadata}->>'requestKey' = ${input.requestKey}`)).limit(1);
    if (done?.id) return { state: "imported", id: done.id } as const;

    const [row] = await tx.select().from(officeConnections).where(and(eq(officeConnections.tenantId, tenant), eq(officeConnections.ownerUserId, actor), eq(officeConnections.id, input.connectionId)));
    if (!row || row.kind !== "files") throw unavailable();
    const account: OfficeAccount | null = connectionAccount(row);
    if (!account || row.provider !== current.provider.id || row.health === "reconnect_needed") return { state: "reconnect_needed" } as const;
    if (!usable(row, current)) return { state: "unavailable" } as const;
    if (!fileExportsOn(current)) return { state: "disabled" } as const;
    if (input.folderId) {
      const [folder] = await tx.select({ id: docFolders.id }).from(docFolders).where(and(eq(docFolders.tenantId, tenant), eq(docFolders.id, input.folderId), isNull(docFolders.archivedAt)));
      if (!folder) throw new AccessError(404, message("Errors.folderNotFound"));
    }
    const [count] = await tx.select({ n: sql<number>`count(*)` }).from(docs).where(eq(docs.tenantId, tenant));
    if (Number(count.n) >= docLimits.docsPerMinistry) throw bad("Errors.docsLimitReached");

    let file: FileDetail, page;
    try {
      file = await current.provider.file(current.credential, account, input.fileRef);
      if (file.kind !== "file" || !importableKind(file.mimeType)) throw unavailable();
      page = exportToDoc(await current.provider.exportFile(current.credential, account, file.ref));
    } catch (error) {
      if (error instanceof DriveImportError) throw bad(error.reason === "TOO_LARGE" ? "Errors.driveImportTooLarge" : "Errors.driveImportUnreadable");
      const { state } = providerFailure(error);
      if (state === "reconnect_needed" || state === "temporarily_unavailable" || state === "disabled") return { state };
      return { state: "unavailable" } as const;
    }
    const title = page.title || message("Docs.imported");
    const [doc] = await tx.insert(docs).values({ tenantId: tenant, kind: "document", folderId: input.folderId ?? null, title, ownerId: actor }).returning({ id: docs.id });
    await tx.insert(docPages).values({ tenantId: tenant, docId: doc.id, parentId: null, position: 0, title, content: page.content, createdBy: actor, updatedBy: actor });
    // The only record of the source: its kind and (the row's time) when it was imported. No provider id, name or link is stored.
    await audit(tx, tenant, actor, "docs.import", doc.id, { docId: doc.id, mode: "drive", source: sourceKind[account.platform], requestKey: input.requestKey });
    return { state: "imported", id: doc.id } as const;
  });
}
