"use client";
import { CircleAlert } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { startersFor, unticked } from "@/lib/campaign-starters";
import { departmentKeys, listedModuleKeys, type WizardStep } from "@/lib/campaign-wizard";
import { currencyDigits, outreachKeys, parseMoney, type DraftView, type WizardForm } from "@/lib/campaign-wizard-form";
import type { Issue } from "@/lib/campaign-wizard";
import { formatCurrency } from "@/lib/money";
import type { WizardPerson } from "@/components/campaigns/teams-step";

/**
 * Step 8: a summary of everything chosen, a way back to any step, and the reasons Finish is blocked, each with a link to its step. It shows the
 * answers on screen (the unsaved ones included) and decides nothing: the server checks the draft again when Finish is pressed. Budget and registration
 * choices are not part of the wizard yet, so they are listed as not set up rather than left out.
 */
export function ReviewStep({ form, draft, people, issues, serverIssues, onEdit, skipped, onSkipped }: {
  form: WizardForm; draft: DraftView; people: WizardPerson[]; issues: readonly Issue[]; serverIssues: readonly Issue[]; onEdit: (step: WizardStep) => void;
  /** Starter items the person unticked. */ skipped: readonly string[]; onSkipped: (keys: string[]) => void;
}) {
  const t = useTranslations("CampaignWizard"), tr = useTranslations("CampaignWizard.review"), format = useFormatter(), locale = useLocale();
  const blocking = issues.length ? issues : serverIssues;
  const nameOf = (userId: string) => people.find((person) => person.id === userId)?.name || t("aMember");
  const owner = nameOf(draft.createdBy);
  const date = (value: string) => format.dateTime(new Date(`${value}T00:00:00Z`), { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const notSet = tr("notSet");
  const place = [[t("place.structure"), form.place.structure ? t(`place.structures.${form.place.structure}`) : notSet],
    [t("place.country"), form.place.country || notSet], [t("place.cityRegion"), form.place.cityRegion || notSet],
    [tr("dates"), form.place.startDate && form.place.endDate ? `${date(form.place.startDate)} – ${date(form.place.endDate)}` : notSet], [t("place.timeZone"), form.place.timeZone || notSet]];
  const money = (text: string) => { const parsed = parseMoney(text, form.budget.currency); return parsed.ok && parsed.minor !== null ? formatCurrency(parsed.minor / 10 ** currencyDigits(form.budget.currency), form.budget.currency, locale) : notSet; };
  const yesNo = (on: boolean) => tr(on ? "yes" : "no");
  const departments = departmentKeys.filter((key) => form.leaders.departments.includes(key));
  const connected = outreachKeys.filter((key) => form.connect[key]);
  const starters = startersFor(form.type, form.leaders.departments), ts = useTranslations("CampaignStarters");
  const room = draft.taskRoom, offeredTasks = starters.filter((item) => !item.milestone);
  const off = unticked(starters, skipped, room), full = room != null && offeredTasks.filter((item) => !off.includes(item.key)).length >= room;
  const modules = listedModuleKeys.filter((key) => form.tools.modules.includes(key));
  const section = (id: WizardStep, title: string, body: React.ReactNode) => <section key={id} aria-labelledby={`review-${id}`} className="space-y-3 rounded-xl border bg-card p-4">
    <div className="flex items-center justify-between gap-3"><h3 id={`review-${id}`} className="text-sm font-semibold">{title}</h3>
      <Button type="button" variant="outline" className="min-h-11" aria-label={tr("editLabel", { step: title })} onClick={() => onEdit(id)}>{tr("edit")}</Button></div>
    {body}
  </section>;
  const rows = (list: string[][]) => <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm">{value}</dd></div>)}</dl>;
  return <div className="space-y-4">
    {blocking.length > 0 && <Alert variant="destructive" role="alert"><CircleAlert aria-hidden="true" /><AlertTitle>{tr("blockedTitle")}</AlertTitle>
      <AlertDescription><ul className="space-y-1">{blocking.map((issue) => <li key={`${issue.step}-${issue.code}`} className="flex flex-wrap items-center gap-2">
        <span>{t(`issues.${issue.code}`)}</span>
        <Button type="button" variant="link" className="h-auto min-h-11 p-0" onClick={() => onEdit(issue.step as WizardStep)}>{tr("goTo", { step: t(`steps.${issue.step}`) })}</Button></li>)}</ul></AlertDescription></Alert>}
    {section("type", t("steps.type"), rows([[t("steps.type"), form.type ? t(`types.${form.type}.label`) : notSet]]))}
    {section("basics", t("steps.basics"), <>
      {rows([[t("basics.name"), form.basics.name.trim() || notSet], [tr("owner"), owner]])}
      {form.basics.description.trim() && <div><p className="text-xs text-muted-foreground">{t("basics.description")}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{form.basics.description}</p></div>}
      {form.basics.mission.trim() && <div><p className="text-xs text-muted-foreground">{t("basics.mission")}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{form.basics.mission}</p></div>}</>)}
    {section("place", t("steps.place"), rows(place))}
    {section("leaders", t("steps.leaders"), departments.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{departments.map((key) => {
      const leaders = draft.assignments.filter((row) => row.department === key && row.role === "leader").map((row) => nameOf(row.userId));
      const members = draft.assignments.filter((row) => row.department === key && row.role === "member").length;
      const pending = draft.invitations.filter((row) => row.department === key && row.state === "pending").length;
      return <li key={key} className="min-w-0 rounded-lg border px-3 py-2"><p className="text-sm font-medium">{t(`departments.${key}`)}</p>
        <p className="mt-1 break-words text-xs text-muted-foreground">{[leaders.length ? tr("leaders", { names: leaders.join(", ") }) : tr("noLeader"), tr("teamCount", { count: members }), pending ? tr("pending", { count: pending }) : ""].filter(Boolean).join(" · ")}</p></li>;
    })}</ul> : <p className="text-sm text-muted-foreground">{tr("noDepartments")}</p>)}
    {section("tools", t("steps.tools"), modules.length ? <ul className="flex flex-wrap gap-2">{modules.map((key) => <li key={key} className="rounded-md border px-2 py-1 text-sm">{t(`modules.${key}`)}</li>)}</ul> : <p className="text-sm text-muted-foreground">{tr("noTools")}</p>)}
    {section("budget", t("steps.budget"), rows([[tr("currency"), form.budget.currency], [tr("estimated"), money(form.budget.estimated)], [tr("fundraising"), yesNo(form.budget.fundraisingEnabled)],
      [tr("goal"), form.budget.fundraisingEnabled ? money(form.budget.goal) : notSet], [tr("online"), yesNo(form.budget.onlineDonations)]]))}
    {section("connect", t("steps.connect"), connected.length ? <ul className="flex flex-wrap gap-2">{connected.map((key) => <li key={key} className="rounded-md border px-2 py-1 text-sm">{t(`connect.options.${key}`)}</li>)}</ul> : <p className="text-sm text-muted-foreground">{tr("noConnect")}</p>)}
    {starters.length > 0 && <section aria-labelledby="review-starters" className="space-y-3 rounded-xl border bg-card p-4" data-wizard-starters="">
      <h3 id="review-starters" className="text-sm font-semibold">{tr("starters")}</h3>
      {room != null && offeredTasks.length > room && <p className="text-sm font-medium" data-starter-room="">{tr("starterRoom", { tasks: offeredTasks.length, room })}</p>}
      <ul className="grid gap-1 sm:grid-cols-2">{starters.map((item) => <li key={item.key}>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox className="relative max-lg:after:absolute max-lg:after:-inset-[14px]" checked={!off.includes(item.key)} disabled={full && !item.milestone && off.includes(item.key)}
            onCheckedChange={(value) => onSkipped(value === true ? off.filter((key) => key !== item.key) : [...off, item.key])} />
          <span className="min-w-0 flex-1 break-words">{ts(item.key as "kickoff")}<span className="block text-xs text-muted-foreground">{item.milestone ? tr("milestoneIn", { department: t(`departments.${item.department}`) }) : t(`departments.${item.department}`)}</span></span>
        </label></li>)}</ul>
    </section>}
    <p className="text-sm text-muted-foreground">{tr("nothingPublished")}</p>
  </div>;
}
