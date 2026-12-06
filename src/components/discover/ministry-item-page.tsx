import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError } from "@/server/permissions";
import { discoverGateOpen } from "@/server/discover/gate";
import { uuidInput } from "@/lib/contact-input";
import type { CatalogKind } from "@/lib/catalog";
import { AccessState } from "@/components/access-state";
import { CatalogPublicPage, resolvePublicItem } from "@/components/catalog/catalog-public-page";

export type MinistryItemProps = { params: Promise<{ tenantId: string; slug: string }> };
const memberOf = async (user: string, tenantId: string) => uuidInput.safeParse(tenantId).success
  && await getWorkspace(getDb(), user, tenantId).then(() => true, (error: unknown) => { if (error instanceof AccessError) return false; throw error; });

/** Only the title is shared in metadata, as on the public address; nothing is indexed. */
export async function ministryItemMetadata({ params }: MinistryItemProps, kind: CatalogKind) {
  const { tenantId, slug } = await params, item = discoverGateOpen() ? await resolvePublicItem(slug, kind, `/workspaces/${tenantId}/discover`) : null;
  return item ? { title: item.title, referrer: "no-referrer" as const, robots: { index: false, follow: false } } : { robots: { index: false, follow: false } };
}

/**
 * A course or product opened from the ministry's Discover (founder, 6 Dec 2026): the same landing page as the public address, read through the same
 * published-only definer, inside the ministry shell so the sidebar stays. Members of the ministry only; hard-off with the rest of Discover.
 */
export async function MinistryItemPage({ params }: MinistryItemProps, kind: CatalogKind) {
  if (!discoverGateOpen()) notFound();
  const session = await pageSession(), { tenantId, slug } = await params;
  if (!await memberOf(session.user.id, tenantId)) return <AccessState />;
  return <CatalogPublicPage slug={slug} kind={kind} base={`/workspaces/${tenantId}/discover`} />;
}
