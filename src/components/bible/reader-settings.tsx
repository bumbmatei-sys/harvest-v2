/** Harvest-owned composition, no kit code of its own: the bottom sheet is composed like sheet6's create menu (approved 2026-12-01), the option groups are toggle5's outline ToggleGroup (approved 2026-12-03), and the theme swatches reuse theme-switcher2's tile from appearance-picker.tsx (approved 2026-12-01). Bible reader, founder approval 12 Dec 2026. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Settings, X } from "lucide-react";
import { frame, SelectedCheck, tile } from "@/components/appearance-picker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { readingFontFamily } from "@/lib/bible/fonts";
import { FONT_SIZE, stepFontSize } from "@/lib/bible/settings";
import { readingThemeVars } from "@/lib/bible/theme";
import { LINE_SPACINGS, READING_FONTS, READING_THEME_IDS, type ReadingSettings, type ReadingThemeId } from "@/lib/bible/types";

/** A reading theme's swatch: the page colour with three text lines, as the reference's swatches. */
function Swatch({ theme }: { theme: ReadingThemeId }) {
  const vars = readingThemeVars(theme) as React.CSSProperties;
  return <div aria-hidden="true" style={vars} className="flex aspect-[0.8] w-full flex-col gap-1.5 rounded-lg border border-[var(--reading-border)] bg-[var(--reading-bg)] p-2.5">
    <span className="h-1 w-full rounded-full bg-[var(--reading-fg)]" /><span className="h-1 w-3/4 rounded-full bg-[var(--reading-muted)]" /><span className="h-1 w-1/2 rounded-full bg-[var(--reading-muted)]" />
  </div>;
}

/**
 * Fonts and settings (founder, 12 Dec 2026): text size down and up, line spacing, font, continuous scrolling, the reading themes as swatches, and All
 * settings (the account Preferences). Each change applies at once and is saved through the Bible client.
 */
export function ReaderSettingsSheet({ open, onOpenChange, settings, onChange }: {
  open: boolean; onOpenChange: (open: boolean) => void; settings: ReadingSettings; onChange: (change: Partial<ReadingSettings>) => void;
}) {
  const t = useTranslations("Bible");
  const group = "grid w-full grid-cols-3", item = "min-h-11";
  const swatches = useCallback((node: HTMLDivElement | null) => { node?.querySelector('[data-state="checked"]')?.closest("label")?.scrollIntoView({ block: "nearest", inline: "center" }); }, []);
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} data-reader-settings="" className="max-h-[88dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] lg:mx-auto lg:max-w-xl lg:rounded-t-2xl">
      <SheetHeader className="grid grid-cols-[44px_1fr_44px] items-center gap-2 px-4 pt-3 pb-2">
        <span aria-hidden="true" />
        <SheetTitle className="truncate text-center text-[17px] font-[650] tracking-[-0.4px]">{t("fontsAndSettings")}</SheetTitle>
        <button type="button" className="grid size-11 place-items-center" aria-label={t("close")} data-sheet-dismiss="" onClick={() => onOpenChange(false)}>
          <span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close,var(--muted))]"><X className="size-5 stroke-[1.75]" aria-hidden="true" /></span>
        </button>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-2">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("textSize")}>
          <Button type="button" variant="outline" className="h-12 rounded-xl text-sm" aria-label={t("smaller")} disabled={settings.fontSize <= FONT_SIZE.min} onClick={() => onChange({ fontSize: stepFontSize(settings.fontSize, -1) })} data-size-down="">{t("sizeGlyph")}</Button>
          <Button type="button" variant="outline" className="h-12 rounded-xl text-2xl" aria-label={t("larger")} disabled={settings.fontSize >= FONT_SIZE.max} onClick={() => onChange({ fontSize: stepFontSize(settings.fontSize, 1) })} data-size-up="">{t("sizeGlyph")}</Button>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground" id="reader-spacing">{t("lineSpacing")}</p>
          <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby="reader-spacing" value={settings.lineSpacing} className={group}
            onValueChange={(value) => { if (value) onChange({ lineSpacing: value as ReadingSettings["lineSpacing"] }); }}>
            {LINE_SPACINGS.map((value) => <ToggleGroupItem key={value} value={value} className={item}>{t(`spacing.${value}`)}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground" id="reader-font">{t("font")}</p>
          <ToggleGroup type="single" variant="outline" spacing={2} aria-labelledby="reader-font" value={settings.font} className={group}
            onValueChange={(value) => { if (value) onChange({ font: value as ReadingSettings["font"] }); }}>
            {READING_FONTS.map((value) => <ToggleGroupItem key={value} value={value} className={`${item} text-[15px]`} style={{ fontFamily: readingFontFamily[value] }}>{t(`fonts.${value}`)}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <div className="relative flex min-h-12 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2 shadow-soft">
          <Label htmlFor="reader-continuous" className="text-sm font-normal">{t("continuousScroll")}</Label>
          <Switch id="reader-continuous" className="after:absolute after:inset-0 after:content-['']" checked={settings.continuousScroll} onCheckedChange={(value) => onChange({ continuousScroll: value })} />
        </div>
        {/* One row of page colours, scrolled sideways on a phone with the chosen one in view (data-form-plain: not the form's stacked radio rows). */}
        <RadioGroup ref={swatches} data-form-plain="" aria-label={t("readingTheme")} value={settings.theme} onValueChange={(value) => onChange({ theme: value as ReadingThemeId })} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1">
          {READING_THEME_IDS.map((theme) => <label key={theme} className={`${tile} flex w-14 shrink-0 items-center`} data-reading-swatch={theme}>
            <RadioGroupItem value={theme} className="sr-only" aria-label={t(`themes.${theme}`)} />
            <div className={`${frame} flex w-full`}><Swatch theme={theme} /><SelectedCheck /></div>
            <span className="block min-h-6 w-full pt-1 text-center text-xs text-muted-foreground group-has-[[data-state=checked]]/tile:font-medium group-has-[[data-state=checked]]/tile:text-foreground">{t(`themes.${theme}`)}</span>
          </label>)}
        </RadioGroup>
        <Button asChild variant="ghost" className="mx-auto min-h-11 gap-2"><Link href="/account/preferences" prefetch={false}><Settings aria-hidden="true" />{t("allSettings")}</Link></Button>
      </div>
    </SheetContent>
  </Sheet>;
}
