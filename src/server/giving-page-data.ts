import type { Database } from "../db/client";
import type { GivingNames } from "../lib/manual-giving";
import { listCampaignNames } from "./campaigns";
import { listFundraising } from "./fundraising";
import { loadLiveContact } from "./contacts";
import { withTenant } from "./tenancy";
import { AccessError, can } from "./permissions";

/**
 * Page data for the manual giving screens, composed from existing reads only (no query of its own): the outreach campaigns and fundraising
 * campaigns the viewer may read, by id, to name a gift's destination. A read the viewer may not make leaves its names out.
 */
export async function givingNames(db: Database, user: string, tenantId: string, role: string): Promise<GivingNames & { campaignList: { id: string; name: string }[] }> {
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const projects = can(role, "campaigns:read") ? await listCampaignNames(db, user, tenantId).catch(denied) ?? [] : [];
  const campaignList = projects.filter((row) => !row.archivedAt).map(({ id, name }) => ({ id, name }));
  const fundraising = can(role, "fundraising:read") ? await listFundraising(db, user, tenantId).catch(denied) ?? [] : [];
  return {
    campaignList,
    campaigns: Object.fromEntries(projects.map(({ id, name }) => [id, name])),
    fundraising: Object.fromEntries(fundraising.map((row) => [row.id, row.title])),
  };
}

/** Names of the CRM people behind recurring gifts, by id, read one by one with the existing live-contact read (erased people are left out). */
export function givingPeopleNames(db: Database, user: string, tenantId: string, ids: readonly string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return Promise.resolve({});
  return withTenant(db, user, tenantId, "contacts:read", async (tx, tenant) => {
    const names: Record<string, string> = {};
    for (const id of unique) {
      const row = await loadLiveContact(tx, tenant, id).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
      if (row) names[id] = row.name;
    }
    return names;
  });
}
