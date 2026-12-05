import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { notificationAreaKeys, notificationAreaPreferences } from "../db/schema";
import { withTenant } from "./tenancy";

type Area = typeof notificationAreaKeys[number];
const areas = z.enum(notificationAreaKeys);
const patchInput = z.partialRecord(areas, z.boolean()).refine((patch) => Object.keys(patch).length > 0);
const defaults: Record<Area, boolean> = {
  communities: true, office: true, social: true, taskAssignments: true, volunteers: true, ministryAdministration: true,
};

async function read(tx: Transaction, tenantId: string, userId: string) {
  const rows = await tx.select({ area: notificationAreaPreferences.area, enabled: notificationAreaPreferences.enabled })
    .from(notificationAreaPreferences).where(and(eq(notificationAreaPreferences.tenantId, tenantId), eq(notificationAreaPreferences.userId, userId)));
  const preferences = { ...defaults };
  for (const { area, enabled } of rows) preferences[area] = enabled;
  return { preferences };
}

export function getNotificationAreaPreferences(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, z.uuid().parse(workspace), "workspace:read", (tx, tenantId) => read(tx, tenantId, userId));
}

export function updateNotificationAreaPreferences(db: Database, userId: string, workspace: string, raw: unknown) {
  const patch = patchInput.parse(raw);
  return withTenant(db, userId, z.uuid().parse(workspace), "workspace:read", async (tx, tenantId) => {
    // Fixed ordering keeps overlapping multi-switch writes from locking rows in opposite order.
    for (const area of notificationAreaKeys) {
      const enabled = patch[area];
      if (enabled === undefined) continue;
      await tx.insert(notificationAreaPreferences).values({ tenantId, userId, area, enabled })
        .onConflictDoUpdate({
          target: [notificationAreaPreferences.tenantId, notificationAreaPreferences.userId, notificationAreaPreferences.area],
          set: { enabled, updatedAt: new Date() },
        });
    }
    return read(tx, tenantId, userId);
  });
}
