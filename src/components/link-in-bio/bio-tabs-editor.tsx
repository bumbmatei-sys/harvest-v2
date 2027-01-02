/** Harvest composition of the shared radio group; no kit code of its own. */
"use client";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { bioLayouts, type BioDefinition, type BioLayout } from "@/lib/link-in-bio";
import { tapArea } from "@/lib/tap-area";

/** Tabs or a single page with no tabs. The tabs themselves are named and ordered among the page's blocks. */
export function BioLayoutChoice({ value, onChange }: { value: BioDefinition["layout"]; onChange: (value: BioLayout) => void }) {
  const t = useTranslations("LinkInBio.tabsEditor");
  return <RadioGroup value={value} onValueChange={(next) => onChange(next as BioLayout)} className="grid gap-2 sm:grid-cols-2" aria-label={t("layout")}>
    {bioLayouts.map((layout) => <Label key={layout} htmlFor={`bio-layout-${layout}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
      <RadioGroupItem id={`bio-layout-${layout}`} value={layout} className={tapArea.box} />{t(`layouts.${layout}`)}</Label>)}
  </RadioGroup>;
}
