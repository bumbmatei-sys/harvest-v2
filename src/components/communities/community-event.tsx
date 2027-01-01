/** One event inside a community, as the founder drew it for visitors (docs/design/reference/events): the public event page's own parts around the community's answer controls. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Share2 } from "lucide-react";
import { CoverArt, VisitorEvent, type VisitorDate } from "@/components/events/visitor-event";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { mapsHref } from "@/lib/link-in-bio";
import type { EventItem } from "@/lib/event-view";
import { notify } from "@/lib/toast";
import { UpLink } from "@/components/shared/up-link";

export function CommunityEvent({ dates, event, tenantId, back, ministry, calendarHref, ended, children }: {
  /** Every date of a repeating event, this one marked. */ dates: VisitorDate[]; event: EventItem; tenantId: string; /** The community's Events page. */ back: string; ministry: string; calendarHref: string; ended: boolean; children: React.ReactNode;
}) {
  const t = useTranslations("Events"), page = useTranslations("PublicMinistry"), locale = useLocale();
  const cover = useEventCoverUrl(`/api/workspaces/${tenantId}/events/${event.id}`, event.coverFileId ?? null);
  async function share() {
    const url = window.location.href;
    if (navigator.share) { await navigator.share({ title: event.title, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); notify.success(page("linkCopied")); } catch { notify.error(page("copyFailed")); }
  }
  return <article className="relative mx-auto min-w-0 max-w-[520px] pb-28 lg:max-w-[1040px] lg:p-6" lang={locale} data-community-event="">
    <div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between lg:static lg:mb-3 lg:px-4">
      <PhoneRoundButton asChild className="size-[46px] before:inset-0 lg:size-11 lg:before:inset-[3px]" label={t("title")}><UpLink href={back} prefetch={false}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>
      <PhoneRoundButton className="size-[46px] before:inset-0 lg:size-11 lg:before:inset-[3px]" label={page("share")} onClick={() => void share()}><Share2 aria-hidden="true" className="size-5" /></PhoneRoundButton>
    </div>
    <VisitorEvent wide cover={<CoverArt seed={event.id} url={cover.url} onError={cover.failed} className="h-56 lg:h-80" />} title={event.title} ministry={{ name: ministry, logoUrl: null }}
      startsAt={event.startsAt} endsAt={event.endsAt} timeZone={event.timeZone} place={event.location ?? null} directionsHref={event.location ? mapsHref(event.location) : undefined}
      calendarHref={ended || event.status !== "published" ? undefined : calendarHref} description={event.description}
      dates={dates} repeats={event.series ? page("repeats", { frequency: event.series.frequency }) : undefined}>
      {children}
    </VisitorEvent>
  </article>;
}
