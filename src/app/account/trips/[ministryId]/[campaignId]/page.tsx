import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft } from "lucide-react";
import { TripAlbum } from "@/components/blog/trip-album";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { teamAlbum } from "@/server/blog-team";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** A trip's album for someone on its team; for anyone else the neutral 404. */
export default async function TripAlbumPage({ params }: { params: Promise<{ ministryId: string; campaignId: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), { ministryId, campaignId } = await params;
  const album = await teamAlbum(getDb(), session.user.id, ministryId, campaignId).catch(() => null);
  if (!album) notFound();
  const t = await getTranslations("Blog.team"), brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="serving" titleAligned brand={brand} headerClassName="hidden" mainClassName="flex min-h-[80dvh] flex-col pt-4 pb-24 lg:py-16">
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4">
      <header className="flex items-center gap-3">
        <Button asChild variant="secondary" size="icon" className="size-11 shrink-0 rounded-full shadow-soft"><Link href="/account/serving" aria-label={t("back")}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" /></Link></Button>
        <div className="min-w-0 flex-1 text-center lg:text-start"><h1 className="truncate text-xl font-semibold">{t("title")}</h1><p className="truncate text-sm text-muted-foreground">{album.name}</p></div>
        <span aria-hidden="true" className="size-11 shrink-0 lg:hidden" />
      </header>
      <TripAlbum ministryId={ministryId} campaignId={campaignId} initial={album} />
    </div>
  </DiscoverFrame>;
}
