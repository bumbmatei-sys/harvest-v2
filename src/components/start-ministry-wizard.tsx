/** Derived from Shadcn UI Kit item onboarding-screen3 (premium), registry retrieved 2026-12-18, approved 2026-12-17 (Start a ministry wizard). Local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, CornerDownLeftIcon } from "lucide-react";
import { requestError } from "@/i18n/errors";
import { audiences, type Audience } from "@/lib/audience";
import { startGoals, startMinistryPath, type GoalPathsByType, type StartGoal } from "@/lib/start-ministry";
import { signOut } from "@/lib/sign-out";
import { browserTimeZone } from "@/lib/time-zone";
import { useHydrated } from "@/hooks/use-hydrated";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";

const steps = ["type", "name", "goal"] as const;
type Step = typeof steps[number];
// The ministry types a person can start with (the creator type belongs to the Communities workspace, not to this screen) and what they want to do first.
const types = audiences.filter((audience): audience is Exclude<Audience, "creator"> => audience !== "creator");
const goals = startGoals;
type Goal = StartGoal;

/**
 * The Start a ministry wizard: one question per full-height step (type, name, goal), a thin progress bar, a step count, number-key shortcuts on the
 * choice steps and a keyboard hint row on desktop. It always creates through POST /api/workspaces and then opens the page for the chosen goal (Home when
 * the goal is skipped). Free forever: nothing here asks for a plan or a card. The type can be skipped; nothing stores the goal, it only picks the landing page.
 */
export function StartMinistryWizard({ goalPaths }: { goalPaths: GoalPathsByType }) {
  const t = useTranslations("ComponentsStartMinistryWizard"), router = useRouter(), hydrated = useHydrated();
  const [at, setAt] = useState(0), [audience, setAudience] = useState<Audience | null>(null), [name, setName] = useState(""), [goal, setGoal] = useState<Goal | null>(null);
  const [nameError, setNameError] = useState(""), [failure, setFailure] = useState(""), [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), nameField = useRef<HTMLInputElement>(null), moved = useRef(false);
  const step: Step = steps[at], last = at === steps.length - 1;
  const choices: readonly string[] = step === "type" ? types : step === "goal" ? goals : [];
  const disabled = !hydrated || busy;

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    // The name step puts the cursor in its field; the others put focus on the question so a screen reader hears it first.
    if (step === "name") nameField.current?.focus({ preventScroll: true }); else heading.current?.focus({ preventScroll: true });
  }, [step]);

  async function leave() {
    try { const result = await signOut(); if (result === null) return; if (result.error) { setFailure(t("signOutFailed")); return; } window.location.replace("/sign-in"); }
    catch { setFailure(t("signOutFailed")); }
  }
  function go(to: number) { moved.current = true; setFailure(""); setAt(to); }
  function validName() {
    const value = name.trim();
    const problem = !value ? t("nameRequired") : value.length > 100 ? t("nameTooLong") : "";
    setNameError(problem);
    if (problem) nameField.current?.focus();
    return !problem;
  }
  async function create(chosen: Goal | null = goal) {
    if (!validName()) { if (step !== "name") go(1); return; }
    setBusy(true); setFailure("");
    try {
      const response = await fetch("/api/workspaces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim(), audience, timeZone: browserTimeZone() }) });
      if (response.status === 401) { router.replace("/sign-in"); return; }
      if (!response.ok) { setFailure(requestError((await response.json().catch(() => ({}))).error)); setBusy(false); return; }
      // The page for the chosen goal opens (Home when skipped); the ministry shell then remembers the ministry as the one last opened.
      router.replace(startMinistryPath((await response.json()).tenantId, chosen, goalPaths[audience ?? "none"]));
    } catch { setFailure(t("couldNotConnect")); setBusy(false); }
  }
  function next() {
    if (busy) return;
    if (step === "name" && !validName()) return;
    if (last) void create(); else go(at + 1);
  }
  function pick(value: string) { if (step === "type") setAudience(value as Audience); else if (step === "goal") setGoal(value as Goal); }

  // Number keys choose an answer only while focus is inside the wizard (WCAG 2.1.4: never a page-wide shortcut) and not in a text field, as in the kit's
  // keyboard row; the arrow keys move between choices in the radio group itself.
  function onKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
    const number = Number(event.key);
    if (number >= 1 && number <= choices.length) { event.preventDefault(); pick(choices[number - 1]); }
  }

  const title = t(`${step}Title`), selected = step === "type" ? audience : goal;
  const options = step === "type" ? types.map((value) => [value, t(`types.${value}`)] as const) : goals.map((value) => [value, t(`goals.${value}`)] as const);
  return <section className="flex min-h-dvh w-full flex-col px-4 pt-[env(safe-area-inset-top)] lg:px-8" aria-label={t("startAMinistry")} data-slot="start-ministry-wizard">
    <header className="flex items-center justify-between gap-4 py-4">
      <p className="flex items-center gap-2 font-semibold"><Image src="/brand/harvest-logo.png" width={24} height={24} alt="" className="size-6 shrink-0 object-contain" />{t("brand")}</p>
      <div className="flex items-center gap-2 sm:gap-4">
        <p className="text-xs font-medium tabular-nums text-muted-foreground">{t("stepCount", { step: at + 1, total: steps.length })}</p>
        <Button type="button" variant="ghost" size="responsive" disabled={!hydrated || busy} onClick={() => void leave()}>{t("signOut")}</Button>
      </div>
    </header>
    <Progress value={((at + 1) / steps.length) * 100} aria-label={t("progress")} className="h-1 rounded-none" />
    <form noValidate onKeyDown={onKeyDown} onSubmit={(event) => { event.preventDefault(); next(); }} className="flex flex-1 flex-col">
      <div className="flex flex-1 items-start justify-center py-8 lg:items-center lg:py-10">
        <div className="w-full max-w-xl space-y-6">
          {failure && <Alert variant="destructive" role="alert"><AlertDescription>{failure}</AlertDescription></Alert>}
          <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none lg:text-2xl">{title}</h1>
          {step === "name" ? <Field data-invalid={nameError ? true : undefined}>
            <FieldLabel htmlFor="ministry-name" className="sr-only">{t("nameLabel")}</FieldLabel>
            <Input ref={nameField} id="ministry-name" className="min-h-11" value={name} maxLength={100} autoComplete="organization" placeholder={t("namePlaceholder")} disabled={disabled}
              aria-invalid={nameError ? true : undefined} aria-describedby={nameError ? "ministry-name-error" : undefined}
              onChange={(event) => { setName(event.target.value); if (nameError) setNameError(""); }} />
            {nameError && <FieldError id="ministry-name-error">{nameError}</FieldError>}
          </Field> : <RadioGroup aria-label={title} value={selected ?? ""} onValueChange={pick} disabled={disabled} className="grid gap-3 sm:grid-cols-2">
            {options.map(([value, label], index) => <label key={value} htmlFor={`ministry-${step}-${value}`}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm font-medium transition-colors hover:bg-muted/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-muted/50 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 has-[[data-disabled]]:cursor-not-allowed has-[[data-disabled]]:opacity-60">
              <RadioGroupItem id={`ministry-${step}-${value}`} value={value} />
              <span className="flex-1">{label}</span>
              <Kbd aria-hidden="true" className="hidden lg:inline-flex">{index + 1}</Kbd>
            </label>)}
          </RadioGroup>}
        </div>
      </div>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:justify-center lg:border-t-0 lg:bg-transparent lg:px-0 lg:pb-0">
        <div className="flex w-full max-w-xl flex-wrap items-center gap-2">
          {at > 0 ? <Button type="button" variant="ghost" size="responsive" disabled={disabled} onClick={() => go(at - 1)}><ArrowLeftIcon aria-hidden="true" />{t("back")}</Button>
            : <Button asChild variant="ghost" size="responsive"><Link href="/">{t("notNow")}</Link></Button>}
          <span className="flex-1" />
          {step === "type" && <Button type="button" variant="ghost" size="responsive" disabled={disabled} onClick={() => { setAudience(null); go(at + 1); }}>{t("skip")}</Button>}
          {step === "goal" && <Button type="button" variant="ghost" size="responsive" disabled={disabled} onClick={() => { setGoal(null); void create(null); }}>{t("skip")}</Button>}
          <Button size="responsive" disabled={disabled}>{busy ? <><Spinner decorative size="sm" />{t("creating")}</> : last ? t("create") : t("next")}</Button>
        </div>
      </div>
    </form>
    <div className="hidden flex-wrap items-center justify-center gap-x-4 gap-y-2 pb-6 pt-6 text-xs text-muted-foreground lg:flex">
      {choices.length > 0 && <span className="flex items-center gap-1.5"><KbdGroup><Kbd><ArrowUpIcon aria-hidden="true" /></Kbd><Kbd><ArrowDownIcon aria-hidden="true" /></Kbd></KbdGroup>{t("hintMove")}</span>}
      <span className="flex items-center gap-1.5"><Kbd><CornerDownLeftIcon aria-hidden="true" /></Kbd>{t("hintContinue")}</span>
      {choices.length > 0 && <span className="flex items-center gap-1.5"><Kbd>{1}</Kbd>{t("hintTo")}<Kbd>{choices.length}</Kbd>{t("hintPick")}</span>}
    </div>
  </section>;
}
