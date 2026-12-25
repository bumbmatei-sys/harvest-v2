/** A cancelled event's public page (founder's drawing, docs/design/reference/missing-screens screens-2 "cancelled"): the picture, the ministry's words and when and where it would have been. */
"use client";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { CoverArt, VisitorEvent } from "@/components/events/visitor-event";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { PublicMinistryModel } from "@/lib/public-ministry";
import type { CancelledPublicEvent } from "@/server/public-events";

export function CancelledEventPage({ model, event }: { model: PublicMinistryModel; event: CancelledPublicEvent }) {
  const t = useTranslations("PublicEvent"), words = useTranslations("PublicMinistry");
  const base = `/@${encodeURIComponent(model.handle)}`;
  return <div data-public-ministry data-event-cancelled="" className="min-h-dvh bg-background text-foreground">
    <main id="main-content" className="relative mx-auto max-w-[520px] pb-10 sm:pt-4">
      <div className="absolute inset-x-3 top-3 z-10 flex sm:top-7">
        <PhoneRoundButton asChild className="size-[46px] before:inset-0" label={words("backToMinistry", { name: model.name })}><a href={base}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></a></PhoneRoundButton>
      </div>
      <VisitorEvent heading="h1" cover={<CoverArt seed={event.slug} url={null} className="h-56 sm:rounded-t-[25px]" />} title={event.title} ministry={{ name: model.name, logoUrl: model.logoUrl }}
        startsAt={event.startsAt} endsAt={event.endsAt} timeZone={event.timeZone} place={event.online ? words("online") : event.location} description="" answer={{ online: event.online, faded: true }}
        eyebrow={<StatusBadge tone="danger" label={t("cancelled")} />}
        notice={event.message ? <div className="rounded-[18px] bg-foreground/[0.05] px-4 py-3" data-cancel-message=""><p className="text-xs text-muted-foreground">{t("from", { name: model.name })}</p><p className="text-sm whitespace-pre-line break-words">{event.message}</p></div> : null}>
        <Button asChild data-round="" className="min-h-12 w-full rounded-full font-semibold"><a href={base}>{t("seeOthers")}</a></Button>
      </VisitorEvent>
    </main>
  </div>;
}
