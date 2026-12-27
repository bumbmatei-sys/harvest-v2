/** Harvest-owned: the head and foot of a drawn full screen (founder drawings, ministry tools): below 1024px the builder's header band and one docked button, from there a bar with Back, the title and its state, ••• and the main button. No kit code; shared parts only. */
"use client";
import { useTranslations } from "next-intl";
import { ArrowLeft, Ellipsis } from "lucide-react";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { UpLink } from "@/components/shared/up-link";

export function ScreenBar({ title, note, backHref, onMenu, action }: { title: string; /** One line of state under the title. */ note?: string; backHref: string; /** Left out where ••• would be empty. */ onMenu?: () => void; action?: React.ReactNode }) {
  const t = useTranslations("Builder");
  const more = onMenu && <PhoneRoundButton label={t("moreActions")} onClick={onMenu} data-screen-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  return <>
    <div className="contents lg:hidden"><BuilderHeader title={title} savedNote={note} backHref={backHref} menu={more} /></div>
    <header className="flex items-center gap-3 max-lg:hidden">
      <PhoneRoundButton asChild label={t("back")}><UpLink href={backHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>
      <div className="min-w-0 flex-1"><h1 className="truncate text-lg font-semibold">{title}</h1>{note && <p className="text-[13px] text-muted-foreground">{note}</p>}</div>
      {more}{action}
    </header>
  </>;
}

/** The one main button of a phone screen, docked at its foot: the page fades out under it. */
export function ScreenDock({ children }: { children: React.ReactNode }) {
  /* Comfortable: the compact density would draw the one main button 32px high. */
  return <div data-screen-dock="" data-density="comfortable" className="fixed inset-x-0 bottom-0 z-20 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden"><div className="mx-auto max-w-xl">{children}</div></div>;
}
