import { isDeepStrictEqual } from "node:util";
import { sql } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { auditLogs } from "../db/schema";

export async function audit(tx: Transaction, tenantId: string, actorId: string, action: string, targetId: string | null, metadata: Record<string, unknown> = {}) {
  await tx.insert(auditLogs).values({ tenantId, actorId, action, targetId, metadata: sql`${JSON.stringify(metadata)}::jsonb` });
}

export function changedFields<T extends object>(next: T, previous?: Partial<Record<keyof T, unknown>>) {
  return (Object.keys(next) as (keyof T)[]).filter(key =>
    next[key] !== undefined && (!previous || !isDeepStrictEqual(next[key], previous[key])),
  );
}
