"use client";

import { useLocale, useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { languageName } from "@/lib/discover-ui";
import { memberInitials } from "@/lib/community-members";
import type { MinisterProfileInput } from "@/lib/minister-profile";
import { regionName } from "@/lib/region-name";

export type MinisterCardData = Pick<MinisterProfileInput, "displayName" | "roles" | "skills" | "languages" | "about" | "experience" | "country" | "region" | "travel" | "online" | "availableUntil" | "terms"> & {
  availability: MinisterProfileInput["availability"] | null; photo: string | null;
};

/** What another viewer sees of a minister profile: these fields and no others. Used by the owner's preview and the directory. */
export function MinisterCard({ minister }: { minister: MinisterCardData }) {
  const t = useTranslations("MinisterProfile"), locale = useLocale();
  const place = [minister.region, minister.country && regionName(minister.country, locale)].filter(Boolean).join(", ");
  const until = minister.availableUntil && new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${minister.availableUntil}T00:00:00Z`));
  const facts = [
    // A date that has passed claims nothing about today.
    [t("availability"), minister.availability === "not_accepting" ? t("availabilities.not_accepting")
      : minister.availability && until && minister.availableUntil! >= new Date().toISOString().slice(0, 10) ? t("until", { state: t(`availabilities.${minister.availability}`), date: until }) : ""],
    [t("serves"), [minister.travel && t("travel"), minister.online && t("online")].filter(Boolean).join(", ")],
    [t("languages"), minister.languages.map((code) => languageName(code, locale)).join(", ")],
    [t("terms"), minister.terms.map((term) => t(`termNames.${term}`)).join(", ")],
  ].filter(([, value]) => value);
  return <article className="space-y-4" data-minister-card="">
    <div className="flex items-center gap-3">
      <Avatar aria-hidden="true" className="size-16">{minister.photo && <AvatarImage src={minister.photo} alt="" />}<AvatarFallback className="bg-accent-sage-soft text-accent-sage text-xl font-semibold">{memberInitials(minister.displayName)}</AvatarFallback></Avatar>
      <div className="min-w-0">
        <p className="truncate text-lg font-semibold">{minister.displayName}</p>
        {place && <p className="truncate text-sm text-muted-foreground">{place}</p>}
      </div>
    </div>
    <ul className="flex flex-wrap gap-1.5">{minister.roles.map((role) => <li key={role}><Badge variant="secondary">{t(`roles.${role}`)}</Badge></li>)}
      {minister.skills.map((skill) => <li key={skill}><Badge variant="outline">{skill}</Badge></li>)}</ul>
    {minister.about && <p className="text-sm whitespace-pre-line">{minister.about}</p>}
    {minister.experience && <div className="space-y-1"><h3 className="text-sm font-medium">{t("experience")}</h3><p className="text-sm whitespace-pre-line">{minister.experience}</p></div>}
    <dl className="space-y-2 text-sm">{facts.map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd className="text-end">{value}</dd></div>)}</dl>
  </article>;
}
