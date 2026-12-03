/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/settings/appearance/page.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { Check, Monitor, Moon, RotateCcw, Search, Sun, X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useThemeControls } from "@/components/theme-controls";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MODE_PREFERENCES, type BrandTheme, type ColorMode, type ModePreference } from "@/lib/theme";
import { BRAND_THEMES, themeRegistry } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

const modeIcons: Record<ModePreference, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };
const modeLabels = { light: "day", dark: "night", system: "system" } as const;
/** The kit's radio tile: the radio is visually hidden, the label is the target, and the checked tile takes the primary border. */
const tile = "group/tile relative flex cursor-pointer flex-col items-stretch gap-0 rounded-2xl font-normal has-[[data-disabled]]:cursor-default has-[[data-disabled]]:opacity-60";
const frame = "relative block rounded-[15px] border p-px transition-colors group-hover/tile:border-ring/60 group-has-[[data-state=checked]]/tile:border-primary group-has-[[data-state=checked]]/tile:ring-1 group-has-[[data-state=checked]]/tile:ring-primary group-has-[:focus-visible]/tile:ring-[3px] group-has-[:focus-visible]/tile:ring-ring/50";

/** One miniature window drawn in `brand` and `mode` (Harvest Mobile `.ap-mini`): the page colour, a card with two text lines and the primary dot. */
function MiniWindow({ brand, mode, className }: { brand: BrandTheme; mode: ColorMode; className?: string }) {
  return <span aria-hidden="true" data-preview-brand={brand} data-preview-mode={mode} className={cn("theme-preview absolute inset-0 block rounded-[14px] bg-background p-[7%]", className)}>
    <span className="relative block size-full rounded-[10px] border bg-card shadow-xs">
      <span className="absolute left-[10%] top-[18%] flex w-1/2 flex-col gap-[6px]"><span className="block h-1 rounded-full bg-foreground/60 sm:h-[5px]" /><span className="block h-1 w-2/3 rounded-full bg-foreground/40 sm:h-[5px]" /></span>
      <span className="absolute bottom-[12%] right-[8%] block size-4 rounded-full bg-action sm:size-[19px]" />
    </span>
  </span>;
}
/** The miniature: one window, or for System the Day and Night windows split on the diagonal. */
function Miniature({ brand, mode }: { brand: BrandTheme; mode: ModePreference }) {
  return <span className="relative block aspect-[1.48] overflow-hidden rounded-[14px]">
    {mode === "system" ? <><MiniWindow brand={brand} mode="light" /><MiniWindow brand={brand} mode="dark" className="[clip-path:polygon(100%_0,100%_100%,0_100%)]" /></> : <MiniWindow brand={brand} mode={mode} />}
  </span>;
}
function SelectedCheck() {
  return <span aria-hidden="true" className="absolute right-1.5 top-1.5 hidden size-5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background group-has-[[data-state=checked]]/tile:grid"><Check className="size-3.5" strokeWidth={2.2} /></span>;
}

/** Day, Night or System as three miniature tiles of the active theme. Applies at once and is saved on this browser. */
export function ColorModePicker() {
  const t = useTranslations("ComponentsAppearancePicker");
  const { hydrated, mode, modePreference, activeBrand, save } = useThemeControls();
  return <div className="space-y-2">
    <RadioGroup aria-label={t("colorMode")} value={modePreference} onValueChange={(value) => save("harvest-color-mode", value)} disabled={!hydrated} className="grid max-w-xl grid-cols-3 gap-2.5">
      {MODE_PREFERENCES.map((value) => { const Icon = modeIcons[value];
        return <Label key={value} htmlFor={`appearance-mode-${value}`} className={tile} data-testid={`appearance-mode-${value}`}>
          <RadioGroupItem id={`appearance-mode-${value}`} value={value} className="sr-only" />
          <span className={frame}><Miniature brand={activeBrand} mode={value} /></span>
          <span className="flex min-h-11 items-center justify-center gap-1.5 text-xs text-muted-foreground group-has-[[data-state=checked]]/tile:font-medium group-has-[[data-state=checked]]/tile:text-foreground"><Icon className="size-3.5" aria-hidden="true" />{t(modeLabels[value])}</span>
        </Label>; })}
    </RadioGroup>
    {modePreference === "system" && <p className="text-xs text-muted-foreground">{t("followingDevice", { mode: t(modeLabels[mode]) })}</p>}
  </div>;
}

/** The 13 themes as miniature windows in the current mode, with a name search and a return to the ministry default. Applies at once and is saved on this browser. */
export function ThemePicker() {
  const t = useTranslations("ComponentsAppearancePicker"), names = useTranslations("ThemeNames");
  const { hydrated, brand, mode, modePreference, activeBrand, save } = useThemeControls();
  const [query, setQuery] = useState("");
  const visible = BRAND_THEMES.filter((id) => names(themeRegistry[id].labelKey).toLowerCase().includes(query.trim().toLowerCase()));
  const following = brand === "default";
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <InputGroup className="min-h-11 max-w-sm flex-1 rounded-full">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("findTheme")} aria-label={t("findTheme")} />
        {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" className="size-11 lg:size-8" aria-label={t("clearSearch")} onClick={() => setQuery("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
      <Button type="button" variant="ghost" size="sm" className="min-h-11 lg:min-h-8" aria-pressed={following} disabled={!hydrated || following} onClick={() => save("harvest-brand-theme", "default")}>
        {following ? <Check aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}{t("ministryDefault")}
      </Button>
    </div>
    {visible.length ? <RadioGroup aria-label={t("themes")} value={activeBrand} onValueChange={(value) => save("harvest-brand-theme", value)} disabled={!hydrated} className="grid grid-cols-2 gap-x-3.5 gap-y-4 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {visible.map((id) => <Label key={id} htmlFor={`appearance-theme-${id}`} className={tile} data-testid={`appearance-theme-${id}`}>
        <RadioGroupItem id={`appearance-theme-${id}`} value={id} className="sr-only" />
        <span className={frame}><Miniature brand={id} mode={mode} /><SelectedCheck /></span>
        <span className="block min-h-10 px-1 pt-2.5 text-xs leading-normal [overflow-wrap:anywhere] group-has-[[data-state=checked]]/tile:font-medium">{names(themeRegistry[id].labelKey)}</span>
      </Label>)}
    </RadioGroup> : <p className="py-8 text-center text-sm text-muted-foreground">{t("noThemesMatch")}</p>}
    <p role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-4 text-xs text-muted-foreground">
      <span>{t("selection", { theme: names(themeRegistry[activeBrand].labelKey), mode: t(modeLabels[modePreference]) })}</span><span>{t("savedAutomatically")}</span>
    </p>
  </div>;
}
