"use client";
import { SaveClash } from "@/components/save-clash";
import { CalendarDays, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { SavedStatus } from "@/components/settings/saved-status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { SettingsList } from "@/components/settings/settings-list";
import { useSoonRows } from "@/components/settings/soon-rows";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountProfile } from "@/hooks/use-account-profile";
import { preferredLanguages } from "@/i18n/locale";
import { timeZoneChoices } from "@/lib/time-zone";

/** Account → Language and region: the interface language and the person's time zone (empty keeps the browser's). Saves by itself. */
export function LanguageRegionScreen() {
  const t = useTranslations("SettingsScreens.language"), languages = useTranslations("Profile"), { state, change, saving, clash, retry } = useAccountProfile(), soon = useSoonRows();
  if (state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>;
  if (state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={retry}>{t("retry")}</Button></AlertDescription></Alert>;
  const { profile } = state;
  const theirText = (key: string) => key === "locale" ? (clash!.values.locale ? languages(`languages.${clash!.values.locale as (typeof preferredLanguages)[number]}`) : t("automatic")) : clash!.values.timeZone ?? t("deviceTimeZone");
  return <div className="max-w-xl" data-settings-screen="account/language">
    {clash && <SaveClash device theirs={clash.both.map((key) => ({ label: key === "locale" ? t("appLanguage") : t("timeZone"), value: theirText(key) }))} onMine={() => clash.choose("mine")} onTheirs={() => clash.choose("theirs")} />}
    <FieldCard title={t("language")}>
      <CardField label={t("appLanguage")}>{(id) => <><NativeSelect id={id} aria-describedby={`${id}-note`} value={profile.locale ?? "auto"} onChange={(event) => change({ locale: event.target.value === "auto" ? null : event.target.value }, true)}>
        <NativeSelectOption value="auto">{t("automatic")}</NativeSelectOption>
        {preferredLanguages.map((code) => <NativeSelectOption key={code} value={code}>{languages(`languages.${code}`)}</NativeSelectOption>)}
      </NativeSelect><p id={`${id}-note`} className="text-xs text-muted-foreground">{languages("englishOnly")}</p></>}</CardField>
    </FieldCard>
    <FieldCard title={t("regional")}>
      <CardField label={t("timeZone")}>{(id) => <NativeSelect id={id} value={profile.timeZone ?? ""} onChange={(event) => change({ timeZone: event.target.value || null }, true)}>
        <NativeSelectOption value="">{t("deviceTimeZone")}</NativeSelectOption>
        {timeZoneChoices(profile.timeZone ?? undefined).map((zone) => <NativeSelectOption key={zone} value={zone}>{zone}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
    </FieldCard>
    <SettingsList groups={[{ id: "formats", rows: [...soon(CalendarDays, ["dateFormat"]), ...soon(Clock, ["timeFormat"]), ...soon(CalendarDays, ["weekStart"])] }]} />
    {!clash && <SavedStatus state={saving} />}
  </div>;
}
