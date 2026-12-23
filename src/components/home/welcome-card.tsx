/** Harvest-owned composition of the shared Card and Button; no kit code of its own. */
"use client";
import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { savePersonalHomePrefs } from "./home-prefs";

/** The first visit to the personal Home: one line and where to start. Closing it is remembered on the account, so it never comes back. */
export function WelcomeCard({ church, bible, discover }: { church: boolean; bible: boolean; discover: boolean }) {
  const t = useTranslations("PersonalHome.body");
  const [closed, setClosed] = React.useState(false), [failed, setFailed] = React.useState(false);
  if (closed) return null;
  function close() {
    setFailed(false); setClosed(true);
    savePersonalHomePrefs({ welcomeClosed: true }).catch(() => { setClosed(false); setFailed(true); });
  }
  const links = [church && { href: "/account/churches", label: t("findChurch") }, bible && { href: "/bible", label: t("readBible") }, discover && { href: "/discover", label: t("welcomeDiscover") }].filter((link): link is { href: string; label: string } => Boolean(link));
  return <Card className="shadow-soft mb-3 rounded-[17px] py-3 lg:mb-0" data-home-welcome="">
    <CardContent className="space-y-2 px-4">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 pt-2.5 text-[15px] font-medium">{t("welcomeLine")}</p>
        <Button type="button" variant="ghost" size="icon" className="-me-2 size-11 shrink-0" aria-label={t("closeWelcome")} onClick={close}><X aria-hidden="true" /></Button>
      </div>
      {links.length > 0 && <div className="flex flex-wrap gap-2">{links.map((link, index) => <Button key={link.href} asChild variant={index === 0 ? "default" : "outline"} className="min-h-11"><Link href={link.href} prefetch={false}>{link.label}</Link></Button>)}</div>}
      {failed && <p role="alert" className="text-destructive text-sm">{t("couldNotSavePrefs")}</p>}
    </CardContent>
  </Card>;
}
