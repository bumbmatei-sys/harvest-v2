"use client";
import { ClipboardList, Heart, QrCode, RotateCcw, Handshake, Users, UserPlus, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { MoneyInput } from "@/components/campaigns/money-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AppTile } from "@/components/phone-nav/app-dock";
import { currencySign } from "@/components/campaigns/budget-step";
import { drawerCard, insetLine } from "@/components/campaigns/drawer-ui";
import { currencyDigits, outreachBlocked, setOutreach, withTool, type OutreachKey, type WizardForm } from "@/lib/campaign-wizard-form";
import type { SetStep } from "@/components/campaigns/wizard-steps";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

const marks: Record<OutreachKey, { icon: LucideIcon; tone: PhoneTone; tool?: string }> = {
  registration: { icon: ClipboardList, tone: "blue", tool: "registration_forms" },
  qrResponse: { icon: QrCode, tone: "slate", tool: "qr_response_forms" },
  followUp: { icon: RotateCcw, tone: "teal", tool: "discipleship_follow_up" },
  accountInvites: { icon: UserPlus, tone: "violet" },
  communityDiscovery: { icon: Users, tone: "green" },
  churchReferrals: { icon: Handshake, tone: "orange" },
};
/** The drawing offers these three. The other stored options stay; one already on is shown so it can be turned off. */
const offered: readonly OutreachKey[] = ["registration", "qrResponse", "followUp"];
const others: readonly OutreachKey[] = ["accountInvites", "communityDiscovery", "churchReferrals"];

function SwitchRow({ id, icon, tone, title, line, checked, disabled, onChange }: { id: string; icon: LucideIcon; tone: PhoneTone; title: string; line: string; checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const t = useTranslations("CampaignWizard.connect");
  return <Label htmlFor={id} className="flex min-h-15 min-w-0 items-center gap-3 px-3.5 py-2.5 font-normal has-[button:disabled]:[&_[data-switch-words]]:opacity-60">
    <AppTile app={{ icon, tone }} className="size-10" />
    <span className="min-w-0 flex-1" data-switch-words=""><span className="block text-[15px] font-semibold">{title}</span><span className="block text-sm text-muted-foreground">{line}</span></span>
    <Switch id={id} checked={checked} disabled={disabled} aria-label={t("toggle", { name: title })} onCheckedChange={onChange} />
  </Label>;
}

/**
 * The "Giving and sign-up" drawer: raising money with its goal, then how people answer. A switch turned on brings its tool with it. Settings only:
 * nothing is published, sent or collected. Online donations are not offered while the app takes no payments: the stored answer stays "no".
 */
export function GivingStep({ form, set, disabled, problems }: { form: WizardForm; set: SetStep; disabled: boolean; problems: Record<string, string> }) {
  const t = useTranslations("CampaignWizard.connect"), tb = useTranslations("CampaignWizard.budget"), locale = useLocale(), budget = form.budget, blocked = outreachBlocked(form.connect);
  const raise = (on: boolean) => set("budget", (current) => {
    const next = { ...current, budget: { ...current.budget, fundraisingEnabled: on, onlineDonations: false, goal: on ? current.budget.goal : "" } };
    return on ? withTool(next, "fundraising_donations") : next;
  }, 120);
  const answer = (key: OutreachKey, on: boolean) => set("connect", (current) => {
    const next = { ...current, connect: setOutreach(current.connect, key, on) }, tool = marks[key].tool;
    return on && tool ? withTool(next, tool) : next;
  }, 120);
  const shown = [...offered, ...others.filter((key) => form.connect[key])];
  return <div className="flex flex-col gap-3" role="group" aria-label={t("groupLabel")}>
    <div className={drawerCard} data-giving="money">
      <SwitchRow id="budget-fundraising" icon={Heart} tone="fuchsia" title={t("raise")} line={t("lines.raise")} checked={budget.fundraisingEnabled} disabled={disabled} onChange={raise} />
      {budget.fundraisingEnabled && <div className="space-y-1.5 ps-[4.25rem] pe-3.5 pb-3.5">
        <div className="flex min-h-12 items-center gap-1 rounded-[14px] bg-[var(--hv-field)] ps-3.5 pe-3.5 focus-within:ring-[3px] focus-within:ring-ring/50">
          <span aria-hidden="true" className="text-muted-foreground">{currencySign(budget.currency, locale)}</span>
          <MoneyInput currency={budget.currency} id="budget-goal" aria-label={tb("goal")} className="min-w-0 flex-1 border-0 !bg-transparent px-1 shadow-none focus-visible:ring-0" value={budget.goal} maxLength={24} disabled={disabled}
            onChange={(event) => set("budget", (current) => ({ ...current, budget: { ...current.budget, goal: event.target.value } }))} {...(problems.goal ? { "aria-invalid": true, "aria-describedby": "budget-goal-problem" } : {})} />
          <span aria-hidden="true" className="text-sm text-muted-foreground">{t("goalWord")}</span>
        </div>
        {problems.goal && <p id="budget-goal-problem" role="alert" className="text-sm text-destructive">{tb("amountProblem", { digits: currencyDigits(budget.currency) })}</p>}
      </div>}
    </div>
    <ul className={drawerCard} data-giving="answers">
      {shown.map((key) => {
        const reason = form.connect[key] ? undefined : blocked[key];
        return <li key={key} className={cn(insetLine)}><SwitchRow id={`connect-${key}`} icon={marks[key].icon} tone={marks[key].tone} title={t(`options.${key}`)}
          line={reason ? t(`reasons.${reason}`) : t(`lines.${key}`)} checked={form.connect[key]} disabled={disabled || !!reason} onChange={(on) => answer(key, on)} /></li>;
      })}
    </ul>
  </div>;
}
