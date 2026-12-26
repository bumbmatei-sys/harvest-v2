"use client";
import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { fontStacks, httpsUrl, type BrandKit, type FontId } from "@/lib/email/blocks";
import { tint } from "@/lib/email/colour";
import { emailColors as K, emailSwatches } from "@/lib/email/email-theme-registry";

/** The sample letters on each style. */
const sample = "Aa";
/** The three letter styles drawn, and the font each keeps. */
const letters = [["modern", "helvetica"], ["classic", "georgia"], ["friendly", "trebuchet"]] as const;
const corners = [["round", "pill"], ["soft", "soft"], ["square", "square"]] as const;

/** One choice out of a few, as one rounded track. */
function Segments({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  const id = useId();
  return <div className="space-y-2"><span id={id} className="text-sm font-semibold">{label}</span>
    <ToggleGroup type="single" aria-labelledby={id} value={value} onValueChange={(next) => { if (next) onChange(next); }} spacing={1} className="grid w-full grid-cols-3 rounded-3xl bg-muted p-1">
      {options.map(([key, name]) => <ToggleGroupItem key={key} value={key} data-form-plain="" className="before:hidden min-h-11 w-full rounded-full! text-muted-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-soft">{name}</ToggleGroupItem>)}
    </ToggleGroup></div>;
}

/** The look of the whole newsletter: colour, letters, corners and background, as drawn. Changes show in the email at once; the switch keeps them for every new one. */
export function DesignPanel({ brand, onChange, onSave, saving, onDone }: { brand: BrandKit; onChange: (patch: Partial<BrandKit>, key?: string) => void; onSave: () => void; saving: boolean; onDone: () => void }) {
  const t = useTranslations("NewsletterCampaigns.design"), invalidText = useTranslations("NewsletterCampaigns.fields")("invalidLink"), uid = useId();
  const [kept, setKept] = useState(false), custom = useRef<HTMLInputElement>(null);
  const logoInvalid = brand.logoUrl !== "" && !httpsUrl(brand.logoUrl);
  const primary = brand.primary.toLowerCase(), own = !emailSwatches.some((swatch) => swatch.value === primary);
  const tinted = tint(primary, 0.9), background = brand.canvas.toLowerCase();
  const swatch = "relative grid size-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:ring-2 aria-pressed:ring-foreground";
  return <div className="space-y-4" data-design-panel>
    <div className="space-y-2"><span id={`${uid}-color`} className="text-sm font-semibold">{t("color")}</span>
      <div role="group" aria-labelledby={`${uid}-color`} className="flex flex-wrap gap-1.5">
        {emailSwatches.map((one) => <button key={one.name} type="button" className={swatch} aria-pressed={primary === one.value} aria-label={t(`colors.${one.name}`)} onClick={() => onChange({ primary: one.value, ...(background === tinted ? { canvas: tint(one.value, 0.9) } : {}) })}>
          <span aria-hidden="true" className="block size-9 rounded-full" style={{ background: one.value }} /></button>)}
        <button type="button" className={`${swatch} bg-muted`} aria-pressed={own} aria-label={t("ownColor")} onClick={() => custom.current?.click()}>
          {own ? <span aria-hidden="true" className="block size-9 rounded-full" style={{ background: brand.primary }} /> : <Plus aria-hidden="true" className="size-5" />}</button>
        <input ref={custom} type="color" className="sr-only" tabIndex={-1} aria-label={t("primary")} value={brand.primary} onChange={(event) => onChange({ primary: event.target.value }, "primary")} />
      </div></div>
    <div className="space-y-2"><span id={`${uid}-letters`} className="text-sm font-semibold">{t("font")}</span>
      <ToggleGroup type="single" aria-labelledby={`${uid}-letters`} value={letters.find(([, font]) => font === brand.font)?.[0] ?? ""} spacing={2} className="grid w-full grid-cols-3"
        onValueChange={(next) => { const found = letters.find(([name]) => name === next); if (found) onChange({ font: found[1] as FontId }); }}>
        {letters.map(([name, font]) => <ToggleGroupItem key={name} value={name} data-form-plain="" className="before:hidden h-auto! w-full flex-col gap-0.5 rounded-2xl! border-2 border-transparent bg-muted py-3 data-[state=on]:border-[var(--hv-blue)] data-[state=on]:bg-muted">
          <span aria-hidden="true" className="text-[32px] leading-none font-bold" style={{ fontFamily: fontStacks[font] }}>{sample}</span><span className="text-[15px] font-medium">{t(`letters.${name}`)}</span></ToggleGroupItem>)}
      </ToggleGroup></div>
    <Segments label={t("buttonRadius")} value={corners.find(([, radius]) => radius === brand.buttonRadius)?.[0] ?? ""} options={corners.map(([name]) => [name, t(`corners.${name}`)] as const)}
      onChange={(next) => { const found = corners.find(([name]) => name === next); if (found) onChange({ buttonRadius: found[1] }); }} />
    <Segments label={t("canvas")} value={background === K.defaultCanvas ? "grey" : background === K.white ? "white" : background === tinted ? "tinted" : ""} options={(["grey", "white", "tinted"] as const).map((name) => [name, t(`backgrounds.${name}`)] as const)}
      onChange={(next) => onChange({ canvas: next === "grey" ? K.defaultCanvas : next === "white" ? K.white : tinted })} />
    <Collapsible>
      <CollapsibleTrigger asChild><Button type="button" variant="ghost" className="min-h-11 w-full justify-between px-1 [&[data-state=open]>svg]:rotate-180">{t("details")}<ChevronDown aria-hidden="true" /></Button></CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 pt-2">
        <div className="space-y-2"><Label htmlFor={`${uid}-address`}>{t("address")}</Label>
          <textarea id={`${uid}-address`} rows={2} maxLength={300} value={brand.address} onChange={(event) => onChange({ address: event.target.value }, "address")} className="w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" /></div>
        <div className="space-y-2"><Label htmlFor={`${uid}-logo`}>{t("logo")}</Label>
          <Input id={`${uid}-logo`} className="min-h-11" inputMode="url" aria-invalid={logoInvalid || undefined} value={brand.logoUrl} onChange={(event) => onChange({ logoUrl: event.target.value }, "logo")} />
          {logoInvalid && <p className="text-sm text-destructive">{invalidText}</p>}</div>
        <Segments label={t("buttonStyle")} value={brand.buttonStyle} options={[["solid", t("solid")], ["outline", t("outline")]]} onChange={(next) => onChange({ buttonStyle: next as BrandKit["buttonStyle"] })} />
      </CollapsibleContent>
    </Collapsible>
    <Label htmlFor={`${uid}-keep`} className="flex min-h-11 items-center justify-between gap-3">{t("everyNew")}
      <Switch id={`${uid}-keep`} checked={kept} disabled={saving} onCheckedChange={(on) => { setKept(on); if (on) onSave(); }} /></Label>
    <button type="button" className="min-h-12 w-full rounded-full bg-[var(--hv-blue)] text-[15px] font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={onDone} data-design-done="">{t("done")}</button>
  </div>;
}
