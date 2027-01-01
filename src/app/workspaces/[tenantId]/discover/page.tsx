import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { discoverGateOpen } from "@/server/discover/gate";
import { loadDiscoverBrowse } from "@/server/discover/browse";
import { discoverScope, publicReadCharge } from "@/server/public-read-limit";
import { parseFilters } from "@/lib/discover-ui";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { DiscoverBrowser } from "@/components/discover/discover-browser";
import { MinistryDiscoverViews } from "@/components/discover/ministry-discover-views";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("DiscoverScreens"))("title") }; }

/**
 * The ministry app's Discover (founder, 6 Dec 2026): the free app's browse page (communities, courses and products from every ministry) inside the
 * ministry shell, for every member. Courses and products open under this address so the sidebar stays; communities open in their own shell. Owners
 * and admins also get the "Your listings" view. Hard-off with the rest of Discover.
 */
export default async function MinistryDiscoverPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!discoverGateOpen()) notFound();
  const t = await getTranslations("DiscoverScreens"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  // Shares the per-visitor Discover budgets with /discover and the listing and search APIs; over one nothing is read.
  const limited = (await publicReadCharge(await headers(), discoverScope(await searchParams))).limited;
  const filters = parseFilters(await searchParams), base = `/workspaces/${tenantId}/discover`;
  const { initial, failed, savedKeys, shelves } = await loadDiscoverBrowse(filters, session.user.id, limited);
  return <div className="min-w-0 space-y-6">
    {/* The title and the views share one row (founder, 6 Dec 2026). */}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <MinistryDiscoverViews tenantId={tenantId} active="browse" listings={can(workspace.role, "catalog:manage")} />
    </div>
    <DiscoverBrowser filters={filters} initial={initial} signedIn failed={failed} shelves={shelves} savedKeys={savedKeys} base={base} itemBase={base} />
  </div>;
}
