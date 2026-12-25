"use client";
import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DatePicker } from "@/components/date-field";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { TypeCards } from "@/components/campaigns/type-cards";
import type { WizardForm } from "@/lib/campaign-wizard-form";
import type { EditableStep } from "@/lib/campaign-wizard-form";
import { campaignStructures } from "@/lib/campaigns";
import { countryCodes } from "@/lib/minister-profile";
import { regionName } from "@/lib/region-name";
import { timeZoneOptions } from "@/lib/event-form";

export type SetStep = (step: EditableStep, update: (form: WizardForm) => WizardForm, delay?: number) => void;
type StepProps = { form: WizardForm; set: SetStep; disabled: boolean; problems: Record<string, string> };
/** A field-level problem, tied to its control by id so assistive technology reads it with the field. */
function Problem({ id, code }: { id: string; code?: string }) {
  const t = useTranslations("CampaignWizard.problems");
  return code ? <p id={id} role="alert" className="text-sm text-destructive">{t(code)}</p> : null;
}
const described = (id: string, code?: string) => code ? { "aria-invalid": true as const, "aria-describedby": id } : {};
// Text edits wait for a pause before saving; a switch, card or list change saves almost at once.
const TYPING = 800, DISCRETE = 120;

export function TypeStep({ form, set, disabled, problems }: StepProps) {
  const t = useTranslations("CampaignWizard");
  return <div className="space-y-4">
    <h3 id="wizard-type-label" className="sr-only">{t("steps.type")}</h3>
    <TypeCards value={form.type} labelledBy="wizard-type-label" disabled={disabled} className="p-1" onPick={(type) => set("type", (current) => ({ ...current, type }), DISCRETE)} />
    {problems.type && <p role="alert" className="text-sm text-destructive">{t("issues.TYPE_REQUIRED")}</p>}
    {form.type && <p className="px-1 text-sm text-muted-foreground">{t("changeType")}</p>}
  </div>;
}

/** "About": one sentence (the goal) and the story. The name and the cover are on the page itself. */
export function BasicsStep({ form, set, disabled }: StepProps) {
  const t = useTranslations("CampaignWizard.basics");
  const update = (key: keyof WizardForm["basics"], value: string) => set("basics", (current) => ({ ...current, basics: { ...current.basics, [key]: value } }), TYPING);
  return <div className="space-y-4">
    <Field><FieldLabel htmlFor="campaign-mission">{t("mission")}</FieldLabel>
      <Textarea id="campaign-mission" rows={1} className="min-h-12 resize-none py-3" value={form.basics.mission} maxLength={5000} disabled={disabled} onChange={(event) => update("mission", event.target.value)} /></Field>
    <Field><FieldLabel htmlFor="campaign-description">{t("description")}</FieldLabel>
      <Textarea id="campaign-description" rows={4} className="resize-none py-3" value={form.basics.description} maxLength={5000} disabled={disabled} onChange={(event) => update("description", event.target.value)} /></Field>
  </div>;
}

/** The zone's own city ("New York"); the whole name where two zones share one. */
function zoneLabel(zone: string, zones: readonly string[]) {
  const city = (name: string) => name.slice(name.lastIndexOf("/") + 1).replaceAll("_", " ");
  return zones.filter((other) => city(other) === city(zone)).length > 1 ? zone.replaceAll("_", " ") : city(zone);
}

export function PlaceStep({ form, set, disabled, problems }: StepProps) {
  const t = useTranslations("CampaignWizard.place"), locale = useLocale();
  const update = (key: keyof WizardForm["place"], value: string, delay = TYPING) => set("place", (current) => ({ ...current, place: { ...current.place, [key]: value } }), delay);
  const zones = timeZoneOptions(form.place.timeZone), online = form.place.structure === "online_hybrid";
  const countries = countryCodes.map((code) => regionName(code, locale)).sort((a, b) => a.localeCompare(b, locale));
  if (form.place.country && !countries.includes(form.place.country)) countries.unshift(form.place.country);
  // The drawer starts as drawn: one place, and the person's own time zone. Both can be changed; nothing already chosen is touched.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || disabled) return;
    started.current = true;
    let own = "";
    try { own = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* no time zone available */ }
    if (!form.place.structure) update("structure", "single", DISCRETE);
    if (!form.place.timeZone && own) update("timeZone", own, DISCRETE);
  });
  return <div className="space-y-4">
    <RadioGroup value={form.place.structure} onValueChange={(value) => update("structure", value, DISCRETE)} disabled={disabled} aria-label={t("structure")} data-form-plain="" className="grid grid-cols-3 gap-1 rounded-full bg-[var(--hv-field)] p-1">
      {campaignStructures.map((value) => <Label key={value} htmlFor={`campaign-structure-${value}`}
        className="relative flex min-h-11 min-w-0 items-center justify-center rounded-full px-2 text-sm font-medium text-muted-foreground has-data-[state=checked]:bg-card has-data-[state=checked]:text-foreground has-data-[state=checked]:shadow-soft has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
        <RadioGroupItem id={`campaign-structure-${value}`} value={value} className="sr-only" />{t(`segments.${value}`)}
      </Label>)}
    </RadioGroup>
    {!online && <>
      <Field><FieldLabel htmlFor="campaign-country">{t("country")}</FieldLabel>
        <NativeSelect id="campaign-country" className="min-h-12" value={form.place.country} disabled={disabled} onChange={(event) => update("country", event.target.value, DISCRETE)}>
          <option value="">{t("countryPlaceholder")}</option>
          {countries.map((name) => <option key={name} value={name}>{name}</option>)}
        </NativeSelect></Field>
      <Field><FieldLabel htmlFor="campaign-city">{t("cityRegion")}</FieldLabel>
        <Input id="campaign-city" value={form.place.cityRegion} maxLength={200} disabled={disabled} onChange={(event) => update("cityRegion", event.target.value)} /></Field>
    </>}
    <div className="grid grid-cols-2 gap-3">
      <Field><FieldLabel htmlFor="campaign-start">{t("startDate")}</FieldLabel>
        <DatePicker id="campaign-start" className="h-12 border-0 bg-[var(--hv-field)]" value={form.place.startDate} disabled={disabled} onChange={(value) => update("startDate", value, DISCRETE)} /></Field>
      <Field><FieldLabel htmlFor="campaign-end">{t("endDate")}</FieldLabel>
        <DatePicker id="campaign-end" className="h-12 border-0 bg-[var(--hv-field)]" value={form.place.endDate} min={form.place.startDate || undefined} disabled={disabled} onChange={(value) => update("endDate", value, DISCRETE)} />
        <Problem id="campaign-end-problem" code={problems.endDate} /></Field>
    </div>
    <Field><FieldLabel htmlFor="campaign-time-zone">{t("timeZone")}</FieldLabel>
      <NativeSelect id="campaign-time-zone" className="min-h-12" value={form.place.timeZone} disabled={disabled} onChange={(event) => update("timeZone", event.target.value, DISCRETE)} {...described("campaign-zone-problem", problems.timeZone)}>
        <option value="">{t("timeZonePlaceholder")}</option>
        {zones.map((zone) => <option key={zone} value={zone}>{zoneLabel(zone, zones)}</option>)}
      </NativeSelect>
      <Problem id="campaign-zone-problem" code={problems.timeZone} /></Field>
  </div>;
}
