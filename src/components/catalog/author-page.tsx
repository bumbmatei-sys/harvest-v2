/** Harvest-owned: the page of the author a course or product shows. Addressed through the item, so no user id is in the address. */
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { EmptyState } from "@/components/empty-state";
import { AuthorProfile, type AuthorCard } from "@/components/catalog/course-page/author-profile";
import { getDb } from "@/db/client";
import { publicCoverSrc, publicPath, type CatalogKind } from "@/lib/catalog";
import { catalogLink } from "@/lib/site-address";
import { publicAuthorWithItems } from "@/server/authors";
import { optionalSession } from "@/server/page-session";
import { publicReadCharge } from "@/server/public-read-limit";

export async function AuthorByItem({ slug, kind }: { slug: string; kind: CatalogKind }) {
  const limited = (await publicReadCharge(await headers(), "discover")).limited, t = await getTranslations("DiscoverScreens");
  const brand = (await getTranslations("Invitations"))("personalBrand"), session = await optionalSession().catch(() => null);
  const frame = { signedIn: session !== null, tab: "discover", brand, headerClassName: "max-lg:hidden", mainClassName: "pt-1 pb-10 lg:py-8" } as const;
  if (limited) return <DiscoverFrame {...frame}><h1 className="sr-only">{t("failedTitle")}</h1><EmptyState icon={TriangleAlert} title={t("failedTitle")} description={t("failedBody")} /></DiscoverFrame>;
  const page = await publicAuthorWithItems(getDb(), slug, session?.user.id).catch(() => null);
  if (!page) notFound();
  const { author } = page;
  const items: AuthorCard[] = page.items.map((item) => ({ href: publicPath(item.kind, item.slug), slug: item.slug, title: item.title, summary: item.summary, kind: item.kind, cover: item.hasCover ? publicCoverSrc(item.slug) : null }));
  return <DiscoverFrame {...frame}>
    <AuthorProfile name={author.name} line={author.line} bio={author.bio} photo={author.photo ? `/api/catalog/${slug}/author-photo?v=${author.photo.slice(0, 8)}` : null}
      link={`${catalogLink(kind, slug)}/author`} backHref={publicPath(kind, slug)} items={items} />
  </DiscoverFrame>;
}

export const authorPagePath = (kind: CatalogKind, slug: string) => `${publicPath(kind, slug)}/author`;
