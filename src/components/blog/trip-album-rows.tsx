import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Images } from "lucide-react";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import type { TeamTrip } from "@/lib/blog-team";

/** The trips a person is on the team of, each with its album of their own photos. */
export async function TripAlbumRows({ trips }: { trips: TeamTrip[] }) {
  const t = await getTranslations("Blog.team");
  return <ItemGroup className="mb-4 gap-2" data-trip-albums="">
    {trips.map((trip) => <div key={trip.campaignId} role="listitem"><Item asChild variant="outline" className="rounded-[20px] border-0 bg-card shadow-soft">
      <Link href={`/account/trips/${trip.ministryId}/${trip.campaignId}`} prefetch={false}>
        <ItemMedia><span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-[var(--hv-tile-teal)] text-[var(--hv-tile-fg)]"><Images className="size-5" /></span></ItemMedia>
        <ItemContent><ItemTitle>{t("title")}</ItemTitle><ItemDescription>{t("line", { name: trip.name, photos: t("count", { count: trip.photos }) })}</ItemDescription></ItemContent>
        <ItemActions><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></ItemActions>
      </Link></Item></div>)}
  </ItemGroup>;
}
