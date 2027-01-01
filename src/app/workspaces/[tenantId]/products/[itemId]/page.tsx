import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { noteRecentOpen } from "@/server/recent-open";
import { getWorkspace } from "@/server/workspaces";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getCatalogDraft, getCatalogProgress, wasEverPublished } from "@/server/free-catalog";
import { activeMemberCounts, listCommunities } from "@/server/communities";
import { listFiles } from "@/server/files/service";
import { AccessError, can } from "@/server/permissions";
import { catalogLink } from "@/lib/site-address";
import { uuidInput } from "@/lib/contact-input";
import type { CatalogFile, CatalogItem } from "@/lib/catalog";
import { AccessState } from "@/components/access-state";
import { CatalogEditor } from "@/components/catalog/catalog-editor";
import type { SalesLanding, SalesReview } from "@/components/catalog/sales-page-editor";
import { getLanding, listLandingImages } from "@/server/catalog-landing";

type SalesData = { landing: SalesLanding; reviews: SalesReview[]; images: { id: string; name: string }[] };

export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("Catalog"))("productsTitle") }; }

export default async function CatalogItemPage({ params, searchParams }: { params: Promise<{ tenantId: string; itemId: string }>; searchParams: Promise<{ community?: string | string[] }> }) {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession(), { tenantId, itemId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  if (!uuidInput.safeParse(itemId).success) notFound();
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(denied);
  if (!workspace) return <AccessState />;
  // Hidden, archived-from-view and foreign items answer the same unavailable state as a missing one.
  const item = await getCatalogDraft(db, session.user.id, tenantId, itemId).catch(denied);
  if (!item) notFound();
  noteRecentOpen(session.user.id, tenantId, "product", itemId);
  const writable = can(workspace.role, "catalog:manage");
  const [communities, files] = writable ? await Promise.all([listCommunities(db, session.user.id, tenantId).catch(denied),
    listFiles(db, session.user.id, tenantId, { catalog: true }).catch(denied)]) : [[], []];
  // Members per community for the access screen (a count of 1 to 4 is withheld by the server). A failed read shows no figures, never an error.
  const memberCounts = writable && communities?.length ? await activeMemberCounts(db, session.user.id, tenantId, communities.map(({ id }) => id)).catch(() => ({})) : {};
  const progress = writable && item.kind === "course" ? await getCatalogProgress(db, session.user.id, tenantId, itemId).catch(denied) : null;
  // The Sales page step: the landing as saved, its reviews (hidden ones too) and the ready images the photo can use. Owners and admins only.
  const [landing, images] = writable ? await Promise.all([getLanding(db, session.user.id, tenantId, itemId).catch(denied), listLandingImages(db, session.user.id, tenantId).catch(denied)]) : [null, null];
  const sales = landing ? JSON.parse(JSON.stringify({ landing: landing.landing, reviews: landing.reviews, images: images ?? [] })) as SalesData : null;
  const everPublished = writable && item.kind === "course" ? await wasEverPublished(db, session.user.id, tenantId, itemId).catch(denied) : false;
  const { community } = await searchParams;
  return <CatalogEditor key={item.id} viewer={session.user.id} fromCommunity={typeof community === "string" ? community : undefined} everPublished={everPublished ?? true} progress={progress} memberCounts={memberCounts} shareLink={catalogLink(item.kind, item.slug)} tenantId={tenantId} kind={item.kind} host={workspace.name} writable={writable}
    initial={JSON.parse(JSON.stringify(item)) as CatalogItem} communities={(communities ?? []).map(({ id, name }) => ({ id, name }))}
    files={JSON.parse(JSON.stringify(files ?? [])) as CatalogFile[]} sales={sales} />;
}
