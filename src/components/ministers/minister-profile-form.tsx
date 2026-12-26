"use client";

import { heldFetch } from "@/lib/session-held";
import { SignInAgainLine } from "@/components/sign-in-again";
import { LeaveGuard } from "@/components/leave-guard";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Eye, X } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { MinisterCard } from "@/components/ministers/minister-card";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-mobile";
import { languageName } from "@/lib/discover-ui";
import { availabilityDays, blankMinisterProfile, countryCodes, dayAfter, languageCodes, listingProblems, ministerAvailabilities, ministerLimits, ministerProfileInput,
  ministerRoles, ministerTerms, ministerVisibilities, type MinisterProfile, type MinisterProfileInput } from "@/lib/minister-profile";
import { denominations } from "@/lib/ministry-profile";
import { regionName } from "@/lib/region-name";

function toInput(profile: MinisterProfile): MinisterProfileInput {
  // Only the fields the save route accepts.
  return Object.fromEntries(Object.keys(ministerProfileInput.shape).map((key) => [key, profile[key as keyof MinisterProfileInput]])) as MinisterProfileInput;
}
const chips = "flex w-full flex-wrap justify-start";

/**
 * The person's own minister profile: nothing is listed until they choose who may see it, say they are an adult and save. Preview shows exactly the
 * fields others get. There is no field for a phone, email, address or calendar.
 */
export function MinisterProfileForm({ initial, name, photo, today }: { initial: MinisterProfile | null; name: string; photo: string | null; today: string }) {
  const t = useTranslations("MinisterProfile"), shell = useTranslations("ComponentsAppShell"), locale = useLocale(), router = useRouter(), hydrated = useHydrated(), phone = useIsMobile();
  const [draft, setDraft] = useState<MinisterProfileInput>(() => initial ? toInput(initial) : blankMinisterProfile(name));
  const [exists, setExists] = useState(initial !== null), [skills, setSkills] = useState(draft.skills.join(", "));
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [preview, setPreview] = useState(false);
  // The age question is asked until it has been saved once.
  const [confirmed, setConfirmed] = useState(initial?.adult ?? false), [done, setDone] = useState(false);
  const set = (patch: Partial<MinisterProfileInput>) => { setError(""); setDone(false); setDraft((current) => ({ ...current, ...patch })); };
  const current = (): MinisterProfileInput => ({ ...draft, skills: [...new Set(skills.split(",").map((skill) => skill.trim()).filter(Boolean))], region: draft.region?.trim() || null, denominationOther: draft.denomination === "Other" ? draft.denominationOther?.trim() || null : null });
  // What is stored, to know whether something typed here is not.
  const [stored, setStored] = useState(() => JSON.stringify(current()));
  // The server and the browser name and order places differently: the long lists are drawn in the browser only.
  const sorted = <T extends string>(codes: readonly T[], label: (code: T) => string) => (hydrated ? codes : []).map((code) => [code, label(code)] as const).sort((a, b) => a[1].localeCompare(b[1], locale));
  const language = (code: string) => hydrated ? languageName(code, locale) : code;

  async function send(method: "PUT" | "DELETE", body?: unknown) {
    setBusy(true); setError("");
    try {
      const { response, leave } = await heldFetch("/api/account/minister-profile", { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (leave) { router.replace("/sign-in?personal=1"); return false; }
      if (!response.ok) { setError(t("saveFailed")); return false; }
      return true;
    } catch { setError(t("saveFailed")); return false; }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDone(false);
    const body = current(), parsed = ministerProfileInput.safeParse(body);
    const [problem] = listingProblems(body, today);
    if (problem) { setError(t(`problems.${problem}`)); return; }
    if (!parsed.success) { setError(t("problems.invalid")); return; }
    const typed = JSON.stringify(body);
    if (await send("PUT", parsed.data)) { setStored(typed); setExists(true); setConfirmed(parsed.data.adult); setDone(true); router.refresh(); }
  }
  async function remove() {
    if (!await send("DELETE")) return t("saveFailed");
    const blank = blankMinisterProfile(name);
    setDraft(blank); setSkills(""); setStored(JSON.stringify({ ...blank, skills: [], region: null, denominationOther: null })); setExists(false); setConfirmed(false); setDone(false); router.refresh();
  }

  const card = <MinisterCard minister={{ ...current(), displayName: draft.displayName || name, photo: draft.showPhoto ? photo : null }} />;
  const section = (title: string, children: React.ReactNode) => <Card className="py-4"><CardContent className="space-y-4 px-4">
    <h2 className="text-sm font-medium">{title}</h2>{children}</CardContent></Card>;
  const toggle = (id: string, label: string, checked: boolean, onChange: (on: boolean) => void) => <label htmlFor={id} className="flex min-h-11 items-center justify-between gap-3 text-sm">
    <span>{label}</span><Switch id={id} checked={checked} onCheckedChange={onChange} /></label>;
  const area = (id: "about" | "experience") => <Field><FieldLabel htmlFor={`minister-${id}`}>{t(id)}</FieldLabel>
    <Textarea id={`minister-${id}`} rows={4} maxLength={ministerLimits[id]} value={draft[id]} onChange={(event) => set({ [id]: event.target.value })} /></Field>;

  return <form onSubmit={save} noValidate className="space-y-4" data-minister-form="">
    <LeaveGuard dirty={JSON.stringify(current()) !== stored} />
    {initial?.suspended && <Alert variant="destructive"><AlertDescription>{t("suspended")}</AlertDescription></Alert>}
    <fieldset disabled={!hydrated || busy} className="space-y-4">
      {section(t("visibility"), <>
        <RadioGroup value={draft.visibility} onValueChange={(visibility) => set({ visibility: visibility as MinisterProfileInput["visibility"] })} aria-label={t("visibility")}>
          {ministerVisibilities.map((value) => <label key={value} htmlFor={`visibility-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50">
            <RadioGroupItem id={`visibility-${value}`} value={value} /><span>{t(`visibilities.${value}`)}</span></label>)}
        </RadioGroup>
        {draft.visibility !== "hidden" && toggle("minister-paused", t("paused"), draft.paused, (paused) => set({ paused }))}
      </>)}
      {section(t("profile"), <>
        <Field><FieldLabel htmlFor="minister-name">{t("displayName")}</FieldLabel>
          <Input id="minister-name" className="min-h-11" maxLength={ministerLimits.displayName} value={draft.displayName} onChange={(event) => set({ displayName: event.target.value })} autoComplete="name" /></Field>
        {photo && toggle("minister-photo", t("showPhoto"), draft.showPhoto, (showPhoto) => set({ showPhoto }))}
        <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("rolesTitle")}</legend>
          <ToggleGroup type="multiple" variant="filled" spacing={2} className={chips} value={draft.roles} onValueChange={(roles) => set({ roles: roles as MinisterProfileInput["roles"] })}>
            {ministerRoles.map((role) => <ToggleGroupItem key={role} value={role}>{t(`roles.${role}`)}</ToggleGroupItem>)}
          </ToggleGroup>
        </fieldset>
        <Field><FieldLabel htmlFor="minister-skills">{t("skills")}</FieldLabel>
          <Input id="minister-skills" className="min-h-11" value={skills} placeholder={t("skillsPlaceholder")} onChange={(event) => { setError(""); setDone(false); setSkills(event.target.value); }} /></Field>
        <Field><FieldLabel htmlFor="minister-language">{t("languages")}</FieldLabel>
          <NativeSelect id="minister-language" className="min-h-11" value="" onChange={(event) => { if (event.target.value && draft.languages.length < ministerLimits.languages) set({ languages: [...draft.languages, event.target.value] }); }}>
            <NativeSelectOption value="">{t("addLanguage")}</NativeSelectOption>
            {sorted(languageCodes.filter((code) => !draft.languages.includes(code)), (code) => languageName(code, locale)).map(([code, label]) => <NativeSelectOption key={code} value={code}>{label}</NativeSelectOption>)}
          </NativeSelect>
          {draft.languages.length > 0 && <ul className="flex flex-wrap gap-2">{draft.languages.map((code) => <li key={code}>
            <Button type="button" variant="secondary" className="min-h-11" aria-label={t("removeLanguage", { name: language(code) })} onClick={() => set({ languages: draft.languages.filter((other) => other !== code) })}>
              {language(code)}<X aria-hidden="true" /></Button></li>)}</ul>}
        </Field>
        {area("about")}{area("experience")}
        <Field><FieldLabel htmlFor="minister-denomination">{t("denomination")}</FieldLabel>
          <NativeSelect id="minister-denomination" className="min-h-11" value={draft.denomination ?? ""} onChange={(event) => set({ denomination: (event.target.value || null) as MinisterProfileInput["denomination"] })}>
            <NativeSelectOption value="">{t("notSaid")}</NativeSelectOption>
            {denominations.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
          </NativeSelect></Field>
        {draft.denomination === "Other" && <Field><FieldLabel htmlFor="minister-denomination-other">{t("denominationOther")}</FieldLabel>
          <Input id="minister-denomination-other" className="min-h-11" maxLength={ministerLimits.denomination} value={draft.denominationOther ?? ""} onChange={(event) => set({ denominationOther: event.target.value })} /></Field>}
      </>)}
      {section(t("whereAndWhen"), <>
        <Field><FieldLabel htmlFor="minister-country">{t("country")}</FieldLabel>
          <NativeSelect id="minister-country" className="min-h-11" value={draft.country ?? ""} onChange={(event) => set({ country: event.target.value || null })}>
            <NativeSelectOption value="">{t("notSaid")}</NativeSelectOption>
            {sorted(countryCodes, (code) => regionName(code, locale)).map(([code, label]) => <NativeSelectOption key={code} value={code}>{label}</NativeSelectOption>)}
          </NativeSelect></Field>
        <Field><FieldLabel htmlFor="minister-region">{t("region")}</FieldLabel>
          <Input id="minister-region" className="min-h-11" maxLength={ministerLimits.region} value={draft.region ?? ""} onChange={(event) => set({ region: event.target.value })} autoComplete="address-level1" /></Field>
        {toggle("minister-travel", t("travel"), draft.travel, (travel) => set({ travel }))}
        {toggle("minister-online", t("online"), draft.online, (online) => set({ online }))}
        <Field><FieldLabel htmlFor="minister-availability">{t("availability")}</FieldLabel>
          <NativeSelect id="minister-availability" className="min-h-11" value={draft.availability} onChange={(event) => set({ availability: event.target.value as MinisterProfileInput["availability"] })}>
            {ministerAvailabilities.map((value) => <NativeSelectOption key={value} value={value}>{t(`availabilities.${value}`)}</NativeSelectOption>)}
          </NativeSelect></Field>
        {draft.availability !== "not_accepting" && <Field><FieldLabel htmlFor="minister-until">{t("confirmUntil")}</FieldLabel>
          <Input id="minister-until" type="date" className="min-h-11" min={today} max={dayAfter(today, availabilityDays)} value={draft.availableUntil ?? ""} onChange={(event) => set({ availableUntil: event.target.value || null })} /></Field>}
        <fieldset className="space-y-2"><legend className="text-sm font-medium">{t("terms")}</legend>
          <ToggleGroup type="multiple" variant="filled" spacing={2} className={chips} value={draft.terms} onValueChange={(terms) => set({ terms: terms as MinisterProfileInput["terms"] })}>
            {ministerTerms.map((term) => <ToggleGroupItem key={term} value={term}>{t(`termNames.${term}`)}</ToggleGroupItem>)}
          </ToggleGroup>
        </fieldset>
      </>)}
      {exists && <ConfirmDialog trigger={<Button type="button" variant="ghost" className="min-h-11 w-full text-destructive">{t("remove")}</Button>}
        title={t("removeTitle")} description={t("removeDescription")} confirmLabel={t("remove")} cancelLabel={t("cancel")} onConfirm={remove} />}
      {/* Preview and Save stay in reach; what happened on saving is said here, over no field. */}
      <div className="sticky bottom-0 z-10 -mx-4 space-y-2 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]" data-minister-actions="">
        <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}</SignInAgainLine>
        <p role="status" className="text-center text-sm text-muted-foreground empty:hidden">{done ? t("saved") : ""}</p>
        {!confirmed && <label htmlFor="minister-adult" className="flex min-h-11 items-center gap-3 text-sm"><Checkbox id="minister-adult" checked={draft.adult} onCheckedChange={(adult) => set({ adult: adult === true })} />{t("adult")}</label>}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setPreview(true)}><Eye aria-hidden="true" />{t("preview")}</Button>
          <Button type="submit" className="min-h-11">{t("save")}</Button>
        </div>
      </div>
    </fieldset>
    {/* The drawer on a phone; a dialog on a wide screen. */}
    {phone ? <PhoneSheet open={preview} onOpenChange={setPreview}>
      <PhoneSheetContent title={t("preview")} closeLabel={shell("phoneBack")} className="mx-auto max-h-[90dvh] max-w-md" data-minister-preview="">
        <div className="min-h-0 overflow-y-auto pb-2">{card}</div>
      </PhoneSheetContent>
    </PhoneSheet> : <Dialog open={preview} onOpenChange={setPreview}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined} data-minister-preview="">
        <DialogHeader><DialogTitle>{t("preview")}</DialogTitle></DialogHeader>
        {card}
      </DialogContent>
    </Dialog>}
  </form>;
}
