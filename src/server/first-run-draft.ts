import type { Database } from "@/db/client";
import { parseSavedDraft, savedDraftPath } from "@/lib/first-run-draft";
import type { RecentKind } from "./recent-items";
import { getCampaign } from "./campaigns";
import { getCatalogDraft } from "./free-catalog";
import { getCommunity } from "./communities";
import { getContact } from "./contacts";
import { getCrmForm } from "./crm-forms";
import { getFundraising } from "./fundraising";

export type SavedDraft = { kind: RecentKind; title: string; href: string };
const rowKind: Record<string, RecentKind> = { person: "contact", campaign: "campaign", community: "community", course: "product", digitalProduct: "product", fundraiser: "campaign", form: "form" };

/**
 * The draft the first-run "Save draft" just made, for the ministry Home row (`?saved=<kind>.<id>`). The item is read back through its own getter, so the row shows only
 * what this person can open in this ministry: a forged or stale value, or one the role may not read, shows nothing.
 */
export async function savedDraft(db: Database, userId: string, tenantId: string, value: string | undefined, root: string): Promise<SavedDraft | null> {
  const saved = parseSavedDraft(value), path = saved ? savedDraftPath(saved.kind, saved.id) : null;
  if (!saved || !path) return null;
  try {
    const { kind, id } = saved;
    const title = kind === "person" ? (await getContact(db, userId, tenantId, id)).name
      : kind === "campaign" ? (await getCampaign(db, userId, tenantId, id)).name
      : kind === "community" ? (await getCommunity(db, userId, tenantId, id)).name
      : kind === "fundraiser" ? (await getFundraising(db, userId, tenantId, id)).title
      : kind === "form" ? (await getCrmForm(db, userId, tenantId, id)).definition.title
      : (await getCatalogDraft(db, userId, tenantId, id)).title;
    return { kind: rowKind[kind], title, href: `${root}${path}` };
  } catch { return null; }
}
