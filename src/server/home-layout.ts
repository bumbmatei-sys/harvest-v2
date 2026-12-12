import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { homeLayouts } from "../db/schema";
import { defaultHomeLayout, homeLayoutInput, type HomeBlockId, type HomeLayout, type QuickActionId } from "../lib/home-layout";
import { withTenant } from "./tenancy";

/**
 * Harvest Mobile M19 (0236): one person's phone Home in one ministry. Any member reads and writes only their own row (row security checks the
 * person and the ministry of the transaction); no row means the default Home. The person comes from the verified session, never from the request.
 */
const own = (tenant: string, user: string) => and(eq(homeLayouts.tenantId, tenant), eq(homeLayouts.userId, user));

async function read(tx: Transaction, tenant: string, user: string): Promise<HomeLayout> {
  const [row] = await tx.select().from(homeLayouts).where(own(tenant, user));
  return row ? { order: row.blockOrder as HomeBlockId[], hidden: row.hiddenBlocks as HomeBlockId[], quick: row.quickActions as QuickActionId[] } : defaultHomeLayout;
}

export async function getHomeLayout(db: Database, user: string, workspace: string): Promise<HomeLayout> {
  return withTenant(db, user, z.uuid().parse(workspace), "workspace:read", (tx, tenant) => read(tx, tenant, user));
}

export async function saveHomeLayout(db: Database, user: string, workspace: string, body: unknown): Promise<HomeLayout> {
  const input = homeLayoutInput.parse(body);
  return withTenant(db, user, z.uuid().parse(workspace), "workspace:read", async (tx, tenant) => {
    const values = { blockOrder: input.order, hiddenBlocks: input.hidden, quickActions: input.quick, updatedAt: new Date() };
    await tx.insert(homeLayouts).values({ tenantId: tenant, userId: user, ...values })
      .onConflictDoUpdate({ target: [homeLayouts.tenantId, homeLayouts.userId], set: values });
    return read(tx, tenant, user);
  });
}

/** Reset to default: the row goes, so later default changes reach this person too. */
export async function resetHomeLayout(db: Database, user: string, workspace: string): Promise<HomeLayout> {
  return withTenant(db, user, z.uuid().parse(workspace), "workspace:read", async (tx, tenant) => {
    await tx.delete(homeLayouts).where(own(tenant, user));
    return defaultHomeLayout;
  });
}
