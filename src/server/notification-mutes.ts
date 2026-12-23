import "server-only";

import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { notificationMutes } from "../db/schema";
import { areaNoticeKinds, isPersonalNoticeKind, mutableNoticeKinds, noticeKindGroups, type NoticeKindGroup } from "../lib/notice-kinds";
import { enabledNavFeatures } from "./nav-features";
import { getNotificationAreaPreferences } from "./notification-area-preferences";
import { withTenant, withUser } from "./tenancy";

export const noticeSwitchInput = z.strictObject({ kind: z.enum(mutableNoticeKinds), on: z.boolean() });

/** The kinds this person may be told about here (by their role and the modules that are on), the ones they switched off, and those a switched-off area silences. */
export async function noticeSwitches(db: Database, userId: string, tenant: string | null): Promise<{ groups: NoticeKindGroup[]; muted: string[]; off: string[] }> {
  const tenantId = tenant === null ? null : z.uuid().parse(tenant);
  const role = tenantId === null ? null : await withTenant(db, userId, tenantId, "workspace:read", async (_tx, _id, _held, access) => access);
  const rows = await withUser(db, userId, (tx) => tx.select({ kind: notificationMutes.kind }).from(notificationMutes)
    .where(and(eq(notificationMutes.userId, userId), tenantId === null ? isNull(notificationMutes.tenantId) : or(eq(notificationMutes.tenantId, tenantId), isNull(notificationMutes.tenantId)))));
  const areas = tenantId === null ? {} : (await getNotificationAreaPreferences(db, userId, tenantId)).preferences;
  const off = Object.entries(areas).flatMap(([area, enabled]) => enabled ? [] : areaNoticeKinds[area] ?? []);
  return { groups: noticeKindGroups(role, enabledNavFeatures()), muted: rows.map((row) => row.kind), off };
}

/**
 * Switches one kind on or off, in `tenant` or (null) among the person's own. Someone outside the ministry is refused; a kind for the person's own
 * events is stored without a ministry wherever it was switched.
 */
export async function setNoticeSwitch(db: Database, userId: string, tenant: string | null, raw: unknown) {
  const { kind, on } = noticeSwitchInput.parse(raw);
  const scope = isPersonalNoticeKind(kind) ? null : z.uuid().parse(tenant);
  if (scope !== null) await withTenant(db, userId, scope, "workspace:read", async () => undefined);
  await withUser(db, userId, async (tx) => {
    if (on) await tx.delete(notificationMutes).where(and(eq(notificationMutes.userId, userId), eq(notificationMutes.kind, kind), scope === null ? isNull(notificationMutes.tenantId) : eq(notificationMutes.tenantId, scope)));
    else await tx.insert(notificationMutes).values({ userId, tenantId: scope, kind }).onConflictDoNothing();
  });
  return { ok: true as const };
}
