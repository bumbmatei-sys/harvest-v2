"use client";
import { useId } from "react";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AppTile } from "@/components/phone-nav/app-dock";
import { drawerCard, drawerHeading, insetLine } from "@/components/campaigns/drawer-ui";
import { moduleMarks } from "@/components/campaigns/wizard-icons";
import { campaignTemplates, listedModuleKeys, type ModuleKey } from "@/lib/campaign-wizard";
import { toolsOff, type CampaignType, type WizardForm } from "@/lib/campaign-wizard-form";
import type { SetStep } from "@/components/campaigns/wizard-steps";

/** The Tools drawer: the tools that suit the project's type first, then the others. Turning one off also turns off what only it can serve. */
export function ToolsStep({ form, set, disabled, type }: { form: WizardForm; set: SetStep; disabled: boolean; type: CampaignType | null }) {
  const t = useTranslations("CampaignWizard"), id = useId();
  const suited = listedModuleKeys.filter((key) => type && campaignTemplates[type].modules.includes(key));
  const rest = listedModuleKeys.filter((key) => !suited.includes(key));
  const toggle = (key: ModuleKey, on: boolean) => set("tools", (current) => on
    ? { ...current, tools: { modules: [...current.tools.modules, key] } }
    : toolsOff(current, key), 120);
  const group = (keys: readonly ModuleKey[], heading: string, part: string) => keys.length > 0 && <section className="space-y-2">
    <h3 id={`${id}${part}`} className={drawerHeading}>{heading}</h3>
    <div role="group" aria-labelledby={`${id}${part}`} data-tools={part}><ul className={drawerCard}>
      {keys.map((key) => {
        const name = t(`modules.${key}`);
        return <li key={key} className={insetLine}><Label htmlFor={`tool-${key}`} className="flex min-h-15 min-w-0 items-center gap-3 px-3.5 font-normal has-[button:disabled]:opacity-60">
          <AppTile app={{ icon: moduleMarks[key].icon, tone: moduleMarks[key].tone }} className="size-10" />
          <span className="min-w-0 flex-1 text-[15px] font-semibold [overflow-wrap:anywhere]">{name}</span>
          <Switch id={`tool-${key}`} checked={form.tools.modules.includes(key)} disabled={disabled} aria-label={t("tools.toggle", { name })} onCheckedChange={(next) => toggle(key, next)} />
        </Label></li>;
      })}
    </ul></div>
  </section>;
  return <div className="flex flex-col gap-4">
    {type && group(suited, t("tools.goodFor", { type }), "suited")}
    {group(rest, suited.length ? t("tools.more") : t("page.tools"), "more")}
  </div>;
}
