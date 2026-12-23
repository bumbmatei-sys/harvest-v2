"use client";
import { useLocale, useTranslations } from "next-intl";
import { EventBody, eventWhen, PublicFrame } from "@/components/public-ministry/ministry-page";
import type { PublicEvent, PublicMinistryModel } from "@/lib/public-ministry";

/** One public event as a page (the sheet's content with its own address, for sharing and for the sign-in return). */
export function EventPage({ model, event, ended }: { model: PublicMinistryModel; event: PublicEvent; ended: boolean }) {
  const t = useTranslations("PublicMinistry"), locale = useLocale(), w = eventWhen(event, locale, t("online"));
  const base = `/@${encodeURIComponent(model.handle)}`;
  return <PublicFrame centered title={t("eventDetails")} back={base} share={t("share")} shareUrl={`${model.shareUrl}/events/${encodeURIComponent(event.slug)}`} handle={model.handle}
    pill={<div className="min-w-0 flex-1"><b className="block truncate text-[13px]">{model.name}</b><span className="block text-xs text-muted-foreground">{t("handle", { handle: model.handle })}</span></div>}>
    <main id="main-content" className="my-3 grid gap-3 rounded-[19px] border border-border bg-card p-4 sm:p-6">
      <h1 className="font-bold text-[clamp(23px,5vw,32px)] leading-tight tracking-[-1px]">{event.title}</h1>
      <p className="text-muted-foreground">{w.when}<br />{w.where}</p>
      <EventBody event={event} model={model} ended={ended} />
      <a href={base} className="inline-flex min-h-11 items-center text-[13px] font-semibold text-primary underline-offset-2 hover:underline">{t("backToMinistry", { name: model.name })}</a>
    </main>
  </PublicFrame>;
}
