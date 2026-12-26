"use client";

import { useReaderZone } from "@/components/reader-zone";
import { zonedIsoDate } from "@/lib/time-zone";

import { useLocale, useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { languageName } from "@/lib/discover-ui";
import { memberInitials } from "@/lib/community-members";
import type { MinisterProfileInput } from "@/lib/minister-profile";
import { regionName } from "@/lib/region-name";

export type MinisterCardData = Pick<MinisterProfileInput, "displayName" | "roles" | "skills" | "languages" | "about" | "experience" | "country" | "region" | "denomination" | "denominationOther" | "travel" | "online" | "availableUntil" | "terms"> & {
  availability: MinisterProfileInput["availability"] | null; photo: string | null;
};

/** What another viewer sees of a minister profile: these fields and no others. Used by the owner's preview and the directory. */
export function MinisterCard({ minister }: { minister: MinisterCardData }) {
  const t = useTranslations("MinisterProfile"), locale = useLocale(), zone = useReaderZone();
  const place = [minister.region, minister.country && regionName(minister.country, locale)].filter(Boolean).join(", ");
  const until = minister.availableUntil && new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${minister.availableUntil}T00:00:00Z`));
  const facts = [
    // A date that has passed claims nothing about today.
    [t("availability"), minister.availability === "not_accepting" ? t("availabilities.not_accepting")
      : minister.availability && until && minister.availableUntil! >= zonedIsoDate(new Date(), zone) ? t("until", { state: t(`availabilities.${minister.availability}`), date: until }) : ""],
    [t("serves"), [minister.travel && t("travel"), minister.online && t("online")].filter(Boolean).join(", ")],
    [t("denomination"), minister.denomination === "Other" ? minister.denominationOther || minister.denomination : minister.denomination ?? ""],
    [t("languages"), minister.languages.map((code) => languageName(code, locale)).join(", ")],
    [t("terms"), minister.terms.map((term) => t(`termNames.${term}`)).join(", ")],
  ].filter(([, value]) => value);
  // The same shape as a church's profile: a large round picture and the name in the middle, then one card per part.
  const part = (title: string, text: string) => text && <section className="space-y-2" aria-label={title}><h3 className="px-1 text-sm font-medium text-muted-foreground">{title}</h3>
    <Card className="gap-0 py-0"><p className="px-4 py-3 text-sm whitespace-pre-line break-words">{text}</p></Card></section>;
  return <article className="space-y-5" data-minister-card="">
    <div className="flex flex-col items-center gap-1 text-center">
      <Avatar aria-hidden="true" className="size-24">{minister.photo && <AvatarImage src={minister.photo} alt="" className="object-cover" />}<AvatarFallback className="bg-accent-sage-soft text-accent-sage text-2xl font-semibold">{memberInitials(minister.displayName)}</AvatarFallback></Avatar>
      <p className="pt-2 text-2xl font-semibold tracking-tight break-words">{minister.displayName}</p>
      {place && <p className="text-sm text-muted-foreground">{place}</p>}
    </div>
    <ul className="flex flex-wrap justify-center gap-1.5">{minister.roles.map((role) => <li key={role}><Badge variant="secondary">{t(`roles.${role}`)}</Badge></li>)}
      {minister.skills.map((skill) => <li key={skill}><Badge variant="outline">{skill}</Badge></li>)}</ul>
    {part(t("about"), minister.about)}
    {part(t("experience"), minister.experience)}
    {facts.length > 0 && <Card className="gap-0 py-0"><dl className="divide-y text-sm">{facts.map(([label, value]) => <div key={label} className="grid min-h-13 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 px-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}</dl></Card>}
  </article>;
}
