/** Derived from Shadcn UI Kit item theme-switcher2 (free), registry retrieved 2026-12-03, approved 2026-12-01 (Studio Admin audit fixes). Local changes: docs/ui-sources.md. */
"use client";
import { Check, Monitor, Moon, RotateCcw, Search, Sun, X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useThemeControls } from "@/components/theme-controls";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MODE_PREFERENCES, type BrandTheme, type ColorMode, type ModePreference } from "@/lib/theme";
import { BRAND_THEMES, themeRegistry } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

const modeIcons: Record<ModePreference, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };
const modeLabels = { light: "day", dark: "night", system: "system" } as const;
/**
 * Kit item theme-switcher2 (approved 1 Dec 2026): a native label around a visually hidden radio, a border-2 frame that takes the primary border when
 * checked, the page and card blocks with their text lines, and the name under it. Colours are the previewed theme's tokens (`.theme-preview`), and
 * the blocks are arranged as the Harvest Mobile miniature: one card window with two lines and the primary dot.
 */
export const tile = "group/tile relative [&:has([data-state=checked])>div]:border-primary [&:has(:focus-visible)>div]:ring-[3px] [&:has(:focus-visible)>div]:ring-ring/50 flex-col cursor-pointer has-[[data-disabled]]:cursor-default has-[[data-disabled]]:opacity-60";
export const frame = "hover:border-ring/60 relative items-center overflow-hidden rounded-xl border-2 p-1 transition-colors";

/** One preview in `brand` and `mode`: the page block holding the card window (two text lines and the primary dot). */
function Preview({ brand, mode, className }: { brand: BrandTheme; mode: ColorMode; className?: string }) {
  return <div aria-hidden="true" data-preview-brand={brand} data-preview-mode={mode} className={cn("theme-preview aspect-[1.48] space-y-2 rounded-lg bg-background p-2", className)}>
    <div className="flex h-full flex-col justify-between space-y-2 rounded-md border bg-card p-2 shadow-xs">
      <div className="space-y-1.5"><div className="h-1.5 w-1/2 rounded-lg bg-foreground/60" /><div className="h-1.5 w-1/3 rounded-lg bg-foreground/40" /></div>
      <div className="flex items-center justify-end space-x-2"><div className="h-4 w-4 rounded-full bg-action" /></div>
    </div>
  </div>;
}
/** The miniature: one preview, or for System the Day and Night previews split on the diagonal. */
function Miniature({ brand, mode }: { brand: BrandTheme; mode: ModePreference }) {
  if (mode !== "system") return <Preview brand={brand} mode={mode} />;
  return <div className="relative"><Preview brand={brand} mode="light" /><Preview brand={brand} mode="dark" className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]" /></div>;
}
export function SelectedCheck() {
  return <span aria-hidden="true" className="absolute right-2 top-2 hidden size-5 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background group-has-[[data-state=checked]]/tile:grid"><Check className="size-3.5" strokeWidth={2.2} /></span>;
}

/** Day, Night or System as three miniature tiles of the active theme. Applies at once and is saved on this browser. */
export function ColorModePicker() {
  const t = useTranslations("ComponentsAppearancePicker");
  const { hydrated, mode, modePreference, activeBrand, save } = useThemeControls();
  return <div className="space-y-2">
    <RadioGroup aria-label={t("colorMode")} value={modePreference} onValueChange={(value) => save("harvest-color-mode", value)} disabled={!hydrated} className="grid max-w-xl grid-cols-3 gap-2.5">
      {MODE_PREFERENCES.map((value) => { const Icon = modeIcons[value];
        return <label key={value} className={tile} data-testid={`appearance-mode-${value}`}>
          <RadioGroupItem value={value} className="sr-only" />
          <div className={frame}><Miniature brand={activeBrand} mode={value} /></div>
          <span className="flex min-h-11 w-full items-center justify-center gap-1.5 p-2 text-center text-xs font-normal text-muted-foreground group-has-[[data-state=checked]]/tile:font-medium group-has-[[data-state=checked]]/tile:text-foreground"><Icon className="size-3.5" aria-hidden="true" />{t(modeLabels[value])}</span>
        </label>; })}
    </RadioGroup>
    {modePreference === "system" && <p className="text-xs text-muted-foreground">{t("followingDevice", { mode: t(modeLabels[mode]) })}</p>}
  </div>;
}

/** The 13 themes as miniature windows in the current mode, with a name search and a return to the ministry default. Applies at once and is saved on this browser. */
export function ThemePicker({ threeAcross = false }: { /** Always three themes per row (the Settings pop-up and phone), as in the Settings reference. */ threeAcross?: boolean } = {}) {
  const t = useTranslations("ComponentsAppearancePicker"), names = useTranslations("ThemeNames");
  const { hydrated, brand, mode, modePreference, activeBrand, save } = useThemeControls();
  const [query, setQuery] = useState("");
  const visible = BRAND_THEMES.filter((id) => names(themeRegistry[id].labelKey).toLowerCase().includes(query.trim().toLowerCase()));
  const following = brand === "default";
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <InputGroup className="min-h-11 max-w-sm flex-1 rounded-full">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("findTheme")} aria-label={t("findTheme")} />
        {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" className="size-11 lg:size-8" aria-label={t("clearSearch")} onClick={() => setQuery("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
      <Button type="button" variant="ghost" size="sm" className="min-h-11 lg:min-h-8" aria-pressed={following} disabled={!hydrated || following} onClick={() => save("harvest-brand-theme", "default")}>
        {following ? <Check aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}{t("ministryDefault")}
      </Button>
    </div>
    {visible.length ? <RadioGroup aria-label={t("themes")} value={activeBrand} onValueChange={(value) => save("harvest-brand-theme", value)} disabled={!hydrated} className={cn("grid gap-x-3.5 gap-y-4", threeAcross ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5")}>
      {visible.map((id) => <label key={id} className={tile} data-testid={`appearance-theme-${id}`}>
        <RadioGroupItem value={id} className="sr-only" />
        <div className={frame}><Miniature brand={id} mode={mode} /><SelectedCheck /></div>
        <span className="block min-h-10 w-full px-1 pt-2.5 text-xs font-normal leading-normal [overflow-wrap:anywhere] group-has-[[data-state=checked]]/tile:font-medium">{names(themeRegistry[id].labelKey)}</span>
      </label>)}
    </RadioGroup> : <p className="py-8 text-center text-sm text-muted-foreground">{t("noThemesMatch")}</p>}
    <p role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-4 text-xs text-muted-foreground">
      <span>{t("selection", { theme: names(themeRegistry[activeBrand].labelKey), mode: t(modeLabels[modePreference]) })}</span><span>{t("savedAutomatically")}</span>
    </p>
  </div>;
}
