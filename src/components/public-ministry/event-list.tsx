/** Harvest-owned, from the drawings of 24 Dec 2026: the public list of events with the phone header, laid out like the article list. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, Share } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { BioEvents } from "@/components/link-in-bio/blocks/bio-events";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PublicSheetPage } from "@/components/public-sheet-page";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import type { BioEventCard } from "@/lib/link-in-bio";
import { goUp } from "@/lib/go-up";

export function EventList({ handle, name, link, events }: { handle: string; name: string; /** The list's full address, for Share. */ link: string; events: BioEventCard[] }) {
  const t = useTranslations("LinkInBio.public"), tm = useTranslations("PublicMinistry"), router = useRouter(), [sharing, setSharing] = useState(false);
  return <div className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto w-full max-w-3xl pb-10">
      <PublicSheetPage title={t("eventsLabel")} backLabel={tm("back")} onBack={() => goUp(router, `/@${encodeURIComponent(handle)}`)}
        action={<PhoneRoundButton label={t("share")} data-events-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}>
        <main id="main-content" className="@container">
          <h1 className="sr-only">{name}</h1>
          {events.length ? <BioEvents title="" handle={handle} events={events} seeAll={false} headingLevel={1} beside />
            : <EmptyState icon={CalendarDays} title={t("noEvents")} headingLevel={2} solid />}
        </main>
      </PublicSheetPage>
    </div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={name} />
  </div>;
}
