import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { planWishes } from "../db/schema";
import { wishIntervals, wishPlans } from "../lib/onboarding-store";
import { withTenant } from "./tenancy";

const uuid = z.uuid();
const input = z.strictObject({ plan: z.enum(wishPlans).nullable(), interval: z.enum(wishIntervals).optional() });

/** "Tell me when it opens", one per ministry, for its owner (plan:manage). Nothing is charged and nothing is sent. */
export function getPlanWish(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuid.parse(workspace), "plan:manage", async (tx, tenantId) => {
    const [row] = await tx.select({ plan: planWishes.plan, interval: planWishes.billingInterval }).from(planWishes).where(eq(planWishes.tenantId, tenantId));
    return { plan: row?.plan ?? null, interval: row?.interval ?? null };
  });
}

export async function setPlanWish(db: Database, userId: string, workspace: string, raw: unknown) {
  const { plan, interval } = input.parse(raw);
  return withTenant(db, userId, uuid.parse(workspace), "plan:manage", async (tx, tenantId) => {
    if (!plan) await tx.delete(planWishes).where(eq(planWishes.tenantId, tenantId));
    else await tx.insert(planWishes).values({ tenantId, plan, billingInterval: interval, createdBy: userId })
      .onConflictDoUpdate({ target: planWishes.tenantId, set: { plan, billingInterval: interval ?? null, createdBy: userId, createdAt: sql`now()` } });
    return { plan };
  });
}
