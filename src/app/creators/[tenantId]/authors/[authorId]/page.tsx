import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { authorCards, creatorView } from "@/lib/creator-page";
import { publicAuthorPage } from "@/server/creator-page";
import { authorLink } from "@/lib/site-address";
import { AccessError } from "@/server/permissions";
import { optionalSession } from "@/server/page-session";
import { publicReadCharge } from "@/server/public-read-limit";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { CreatorPage } from "@/components/creator/creator-page";
import { EmptyState } from "@/components/empty-state";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ tenantId: string; authorId: string }> };

// One read serves the metadata and the page. An unknown author, one with nothing public, an unknown ministry and a closed catalogue all answer the same 404.
const load = cache(async (tenant: string, author: string) => {
  try { return await publicAuthorPage(getDb(), tenant, author, {}); } catch (error) {
    if (error instanceof AccessError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

export async function generateMetadata({ params }: Props) {
  const { tenantId, authorId } = await params, page = await load(tenantId, authorId);
  if (!page) return { robots: { index: false, follow: false } };
  return { title: page.author.name, referrer: "no-referrer" as const, robots: { index: false, follow: false }, openGraph: { title: page.author.name, type: "website" as const } };
}

/** One author's public courses and products in a ministry: the creator page's screen (header, cards, Load more) with the author's name and no profile fields. */
export default async function AuthorPage({ params }: Props) {
  const { tenantId, authorId } = await params;
  const limited = (await publicReadCharge(await headers(), "discover")).limited, t = await getTranslations("DiscoverScreens");
  const brand = (await getTranslations("Invitations"))("personalBrand"), signedIn = (await optionalSession().catch(() => null)) !== null;
  const frame = { signedIn, tab: "discover", brand, headerClassName: "max-lg:hidden", mainClassName: "pt-1 pb-10 lg:py-16" } as const;
  if (limited) return <DiscoverFrame {...frame}><h1 className="sr-only">{t("failedTitle")}</h1><EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} /></DiscoverFrame>;
  const page = await load(tenantId, authorId);
  if (!page) notFound();
  const items = authorCards(page.items, page.author.name);
  const view = creatorView({ name: page.author.name, profile: null, counts: { community: 0, course: items.filter((item) => item.type === "course").length, product: items.filter((item) => item.type === "product").length } });
  return <DiscoverFrame {...frame}>
    <CreatorPage tenant={tenantId} link={authorLink(tenantId, authorId)} view={view} tabs={[]} active="all" items={JSON.parse(JSON.stringify(items))} next={page.next} author={page.author} />
  </DiscoverFrame>;
}
