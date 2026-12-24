/** Harvest-owned: the page of the author a course or product shows, built from the existing creator page. Addressed through the item, so no user id is in the address. */
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CreatorPage } from "@/components/creator/creator-page";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { EmptyState } from "@/components/empty-state";
import { getDb } from "@/db/client";
import { publicCoverSrc, publicPath, type CatalogKind } from "@/lib/catalog";
import { creatorView } from "@/lib/creator-page";
import { catalogLink } from "@/lib/site-address";
import { publicAuthorWithItems } from "@/server/authors";
import { optionalSession } from "@/server/page-session";
import { publicReadCharge } from "@/server/public-read-limit";
import type { DiscoverCard } from "@/server/discover/public";

export async function AuthorByItem({ slug, kind }: { slug: string; kind: CatalogKind }) {
  const limited = (await publicReadCharge(await headers(), "discover")).limited, t = await getTranslations("DiscoverScreens");
  const brand = (await getTranslations("Invitations"))("personalBrand"), session = await optionalSession().catch(() => null);
  const frame = { signedIn: session !== null, tab: "discover", brand, headerClassName: "max-lg:hidden", mainClassName: "pt-1 pb-10 lg:py-16" } as const;
  if (limited) return <DiscoverFrame {...frame}><h1 className="sr-only">{t("failedTitle")}</h1><EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} /></DiscoverFrame>;
  const page = await publicAuthorWithItems(getDb(), slug, session?.user.id).catch(() => null);
  if (!page) notFound();
  const { author } = page;
  const items: DiscoverCard[] = page.items.map((item) => ({ type: item.kind === "course" ? "course" : "product", id: item.slug, slug: item.slug, name: item.title, summary: item.summary || null, hostName: author.name,
    category: null, language: null, audience: null, free: true, pricing: "", admission: null, updatedAt: "", priceCents: null, currency: null, coverUrl: item.hasCover ? publicCoverSrc(item.slug) : null }));
  const counts = { community: 0, course: items.filter((item) => item.type === "course").length, product: items.filter((item) => item.type === "product").length };
  const base = creatorView({ name: author.name, profile: null, counts });
  const view = { ...base, logo: author.photo ? `/api/catalog/${slug}/author-photo?v=${author.photo.slice(0, 8)}` : base.logo, line: author.line, description: author.bio, hasAbout: false };
  return <DiscoverFrame {...frame}>
    <CreatorPage tenant="" link={`${catalogLink(kind, slug)}/author`} view={view} tabs={[]} active="all" items={items} next={null} />
  </DiscoverFrame>;
}

export const authorPagePath = (kind: CatalogKind, slug: string) => `${publicPath(kind, slug)}/author`;
