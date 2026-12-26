import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, readingPlanCoverFiles as files, readingPlans as plans } from "../db/schema";
import { message } from "../i18n/messages";
import { communityUploadInput } from "../lib/forum";
import { communityUploadReleased } from "./community-files";
import { inspectCommunityUpload } from "./files/community-upload-verification";
import { holdForScan } from "./files/scan-gate";
import { noOpScanner, type FileScanner } from "./files/scanner";
import { AccessError } from "./permissions";
import { screensOpen } from "./staging-screens";
import type { StorageAdapter } from "./storage/adapter";
import { checkCapacity } from "./plans";
import { withTenant, withUser } from "./tenancy";

/** A plan's cover (0330): the upload steps of an event cover; choosing one edits the draft, so it is reviewed with the rest of the plan. */
type Storage = () => StorageAdapter;
type Scope = { tenantId: string; planId: string };
type FileRow = typeof files.$inferSelect;
const uploadInput = communityUploadInput.refine((input) => input.kind === "cover");
const coverInput = z.strictObject({ fileId: z.uuid().nullable(), version: z.number().int().min(1).max(2147483646) });
const missing = () => new AccessError(404, message("Errors.fileNotFound"));
const summary = ({ id, name, mime, size, status }: FileRow) => ({ id, name, mime, size, status, kind: "cover" as const });
const parsed = (value: string) => { const result = z.uuid().safeParse(value); if (!result.success) throw missing(); return result.data.toLowerCase(); };

async function ownPlan(tx: Transaction, tenantId: string, planId: string) {
  const [row] = await tx.select({ id: plans.id, version: plans.version }).from(plans).where(and(eq(plans.tenantId, tenantId), eq(plans.id, planId)));
  if (!row) throw missing();
  return row;
}
const withPlan = <T>(db: Database, user: string, scope: Scope, run: (tx: Transaction, tenantId: string, plan: { id: string; version: number }) => Promise<T>) => {
  const planId = parsed(scope.planId);
  return withTenant(db, user, scope.tenantId, "catalog:manage", async (tx, tenantId) => run(tx, tenantId, await ownPlan(tx, tenantId, planId)));
};
async function ownFile(tx: Transaction, tenantId: string, id: string) {
  // A share lock: the cleanup worker cannot take the file away while it is being chosen.
  const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, id))).for("share");
  if (!file) throw missing();
  return file;
}

export async function createPlanCoverUpload(db: Database, user: string, scope: Scope, raw: unknown, storage: Storage) {
  const input = uploadInput.parse(raw);
  const file = await withPlan(db, user, scope, async (tx, tenantId) => {
    await checkCapacity(tx, tenantId, "storageBytes", input.size);
    const id = randomUUID();
    const [row] = await tx.insert(files).values({ id, tenantId, uploaderId: user, key: `workspaces/${tenantId}/reading-plans/covers/${id}`,
      name: input.name, mime: input.mime as FileRow["mime"], size: input.size, checksum: input.checksum }).returning();
    return row;
  });
  return { file: summary(file), upload: await storage().presignUpload(file.key, { ...input, visibility: "private" }) };
}

/** Verifies the stored bytes, then scans them. Safe to repeat. A skipped scan releases an image outside production only. */
export async function confirmPlanCoverUpload(db: Database, user: string, scope: Scope, fileId: string, storage: Storage,
  scanner: FileScanner = noOpScanner, env: Record<string, string | undefined> = process.env) {
  const id = parsed(fileId);
  const move = (status: FileRow["status"]) => withPlan(db, user, scope, async (tx, tenantId) => {
    const [row] = await tx.update(files).set({ status }).where(and(eq(files.tenantId, tenantId), eq(files.id, id))).returning();
    if (!row) throw missing();
    return row;
  });
  let file = await withPlan(db, user, scope, (tx, tenantId) => ownFile(tx, tenantId, id));
  if (file.status === "pending") file = await move(await inspectCommunityUpload(storage(), file));
  if (file.status === "uploaded" && await holdForScan(db, user, file)) file = await withPlan(db, user, scope, (tx, tenantId) => ownFile(tx, tenantId, id));
  else if (file.status === "uploaded") {
    const verdict = await scanner.scan({ key: file.key, mime: file.mime, size: file.size, checksum: file.checksum });
    if (verdict !== "skipped" || screensOpen(env)) file = await move(communityUploadReleased(verdict, env) ? "ready" : "quarantined");
  }
  return summary(file);
}

/** Puts a ready file on the draft (or takes the cover off). Readers keep seeing the approved cover until Harvest approves the change. */
export async function setPlanCover(db: Database, user: string, scope: Scope, raw: unknown) {
  const { fileId, version } = coverInput.parse(raw);
  return withPlan(db, user, scope, async (tx, tenantId, plan) => {
    if (fileId && (await ownFile(tx, tenantId, fileId)).status !== "ready") throw missing();
    const [row] = await tx.update(plans)
      .set({ draft: sql`jsonb_set(${plans.draft}, '{cover}', ${JSON.stringify(fileId)}::jsonb)`, version: sql`${plans.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(plans.tenantId, tenantId), eq(plans.id, plan.id), eq(plans.version, version))).returning({ version: plans.version });
    if (!row) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "reading_plan.edit", targetId: plan.id });
    return { coverFileId: fileId, version: row.version };
  });
}

/** A one-minute signed address of the cover: the approved one, or with `draft` the draft's (the ministry's staff and Harvest staff). Null when there is none. */
export async function planCoverUrl(db: Database, user: string | null, planId: string, draft: boolean, storage: Storage) {
  const id = parsed(planId);
  const query = sql`select public.reading_plan_cover(${id}::uuid, ${draft}) as v`;
  const { rows: [row] } = user ? await withUser(db, user, (tx) => tx.execute<{ v: { key: string; name: string; mime: FileRow["mime"] } | null }>(query))
    : await db.transaction((tx) => tx.execute<{ v: { key: string; name: string; mime: FileRow["mime"] } | null }>(query));
  return row.v ? storage().presignDownload(row.v.key, row.v.name, { inlineImage: row.v.mime }) : null;
}
