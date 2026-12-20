"use client";
import { useTranslations } from "next-intl";
import { SavedStatus } from "@/components/settings/saved-status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CardField, FieldCard, cardControl } from "@/components/settings/field-card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountProfile } from "@/hooks/use-account-profile";
import { preferredLanguages } from "@/i18n/locale";
import { timeZoneChoices } from "@/lib/time-zone";

/** Account → Language and region: the interface language and the person's time zone (empty keeps the browser's). Saves by itself. */
export function LanguageRegionScreen() {
  const t = useTranslations("SettingsScreens.language"), languages = useTranslations("Profile"), { state, change, saving, retry } = useAccountProfile();
  if (state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>;
  if (state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={retry}>{t("retry")}</Button></AlertDescription></Alert>;
  const { profile } = state;
  return <div className="max-w-xl space-y-5" data-settings-screen="account/language">
    <FieldCard title={t("language")}>
      <CardField label={t("appLanguage")}>{(id) => <NativeSelect id={id} className={`${cardControl} cursor-pointer`} value={profile.locale ?? "auto"} onChange={(event) => change({ locale: event.target.value === "auto" ? null : event.target.value }, true)}>
        <NativeSelectOption value="auto">{t("automatic")}</NativeSelectOption>
        {preferredLanguages.map((code) => <NativeSelectOption key={code} value={code}>{languages(`languages.${code}`)}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
    </FieldCard>
    <FieldCard title={t("regional")}>
      <CardField label={t("timeZone")}>{(id) => <NativeSelect id={id} className={`${cardControl} cursor-pointer`} value={profile.timeZone ?? ""} onChange={(event) => change({ timeZone: event.target.value || null }, true)}>
        <NativeSelectOption value="">{t("deviceTimeZone")}</NativeSelectOption>
        {timeZoneChoices(profile.timeZone ?? undefined).map((zone) => <NativeSelectOption key={zone} value={zone}>{zone}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
    </FieldCard>
    <SavedStatus state={saving} />
  </div>;
}
