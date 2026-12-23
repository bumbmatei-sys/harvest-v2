/** Harvest composition on the Settings form group (FieldCard, CardField, the switch row and a native select); no kit code of its own. */
"use client";
import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { useHydrated } from "@/hooks/use-hydrated";
import { languageCodes } from "@/lib/language-codes";
import { languageName } from "@/lib/discover-ui";
import { accessibilityOptions } from "@/lib/ministry-profile";

/** The languages a church holds its services in and what it offers for access. What is chosen is shown on the church page; nothing chosen says nothing. */
export function ChurchFacts({ languages, accessibility, onLanguages, onAccessibility }: { languages: string[]; accessibility: string[]; onLanguages: (next: string[]) => void; onAccessibility: (next: string[]) => void }) {
  const t = useTranslations("SettingsScreens.church"), option = useTranslations("Accessibility"), locale = useLocale(), hydrated = useHydrated();
  const name = (code: string) => hydrated ? languageName(code, locale) : code;
  // Names come from the browser, so the list is filled once the page is in it.
  const choices = (hydrated ? languageCodes : []).filter((code) => !languages.includes(code)).map((code) => [code, name(code)] as const).sort((a, b) => a[1].localeCompare(b[1], locale));
  return <>
    <FieldCard title={t("languages")}>
      {languages.map((code) => <div key={code} className="st-item" data-church-language={code}>
        <span className="st-grow"><span className="st-title">{name(code)}</span></span>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removeLanguage", { language: name(code) })} onClick={() => onLanguages(languages.filter((item) => item !== code))}><X aria-hidden="true" /></Button>
      </div>)}
      {languages.length >= 10 && <p className="st-note !m-0 px-3 py-3" role="status">{t("languageLimit")}</p>}
      {languages.length < 10 && <CardField label={t("addLanguage")}>{(id) => <NativeSelect id={id} value="" onChange={(event) => { if (event.target.value) onLanguages([...languages, event.target.value]); }}>
        <NativeSelectOption value="">{t("chooseLanguage")}</NativeSelectOption>
        {choices.map(([code, label]) => <NativeSelectOption key={code} value={code}>{label}</NativeSelectOption>)}
      </NativeSelect>}</CardField>}
    </FieldCard>
    <FieldCard title={t("accessibility")}>
      {accessibilityOptions.map((value) => <label key={value} className="st-item st-switch-row">
        <span className="st-grow"><span className="st-title">{option(value)}</span></span>
        <Switch checked={accessibility.includes(value)} onCheckedChange={(on) => onAccessibility(accessibilityOptions.filter((item) => item === value ? on : accessibility.includes(item)))} aria-label={option(value)} className="after:absolute after:inset-0 after:content-['']" />
      </label>)}
    </FieldCard>
  </>;
}
