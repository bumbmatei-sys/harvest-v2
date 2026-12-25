"use client";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { answersComplete, QuestionFields } from "@/components/forms/question-fields";
import { useCrmRequest } from "@/components/crm/request";
import { sharedMessage } from "@/i18n/errors";
import type { Answers, Question } from "@/lib/questions";

/** The join form's fields: the owner's questions, the rules and the confirmations. The dialog passes live state; the editor preview passes inert copies of the draft. */
export function JoinFormFields({ questions, answers, onAnswers, rules, rulesOk, onRulesOk, adult, onAdult, preview = false }: {
  questions: Question[]; answers: Answers; onAnswers?: (next: Answers) => void; rules: string[]; rulesOk: boolean; onRulesOk?: (value: boolean) => void;
  adult: boolean; onAdult?: (value: boolean) => void; preview?: boolean;
}) {
  const t = useTranslations("JoinDialog");
  const mark = (field: string) => preview ? { "data-preview-field": field } : {};
  return <>
    {questions.length > 0 && (preview
      ? <div {...mark("questions")}><QuestionFields questions={questions} values={answers} disabled idPrefix="preview-question" /></div>
      : <QuestionFields questions={questions} values={answers} onChange={onAnswers} idPrefix="join-question" />)}
    {rules.length > 0 && <section {...mark("rules")} aria-label={t("rules")} className="max-h-60 overflow-y-auto rounded-md border p-3">
      <ol className="list-decimal space-y-1 pl-5 text-sm">{rules.map((rule, i) => <li key={i} className="break-words">{rule}</li>)}</ol></section>}
    <div className="space-y-2">
      {rules.length > 0 && <Label htmlFor={preview ? "preview-join-rules" : "join-rules"} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
        <Checkbox id={preview ? "preview-join-rules" : "join-rules"} checked={rulesOk} disabled={preview} onCheckedChange={(v) => onRulesOk?.(v === true)} />{t("acceptRules")}</Label>}
      <Label htmlFor={preview ? "preview-join-adult" : "join-adult"} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
        <Checkbox id={preview ? "preview-join-adult" : "join-adult"} checked={adult} disabled={preview} onCheckedChange={(v) => onAdult?.(v === true)} />{t("adult")}</Label>
    </div>
  </>;
}

/**
 * Join (open), apply (approval on) or accept an invitation (by link token or, from the account page, by invite id).
 * Order: the owner's questions, then the rules (if any), then the 18+ confirmation (PRD launch policy).
 */
export function JoinDialog({ slug, name, rules, rulesVersion, questions, questionsVersion, apply = false, invite, inviteId, qr, signedIn, signInHref, action: kind, memberHref, short, triggerClassName }: {
  slug: string; name: string; rules: string[]; rulesVersion: number; questions: Question[]; questionsVersion: number; apply?: boolean;
  invite?: string; inviteId?: string;
  /** C20: the QR page code the visitor came from; the server only adds one to that page's join count. */
  qr?: string; signedIn: boolean; signInHref: string; action?: "join" | "accept" | "apply";
  /** Where a new member lands; the community's own forum unless the ministry app opened it (its in-shell forum). */
  memberHref?: string;
  /** A shorter word on the button that opens it (its name stays the full action), and its look in a row. */
  short?: string; triggerClassName?: string;
}) {
  const t = useTranslations("JoinDialog"), request = useCrmRequest(), router = useRouter();
  const [open, setOpen] = useState(false), [rulesOk, setRulesOk] = useState(false), [adult, setAdult] = useState(false), [answers, setAnswers] = useState<Answers>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [applied, setApplied] = useState(false);
  const invited = Boolean(invite || inviteId);
  const action = t(kind ?? (invited ? "accept" : apply ? "apply" : "join"));
  // What opens the form says what happens: an application is a request to join.
  const opener = apply && !invite ? t("askToJoin") : action;
  if (!signedIn) return <Button asChild className="min-h-11 w-full"><Link href={signInHref} prefetch={false}>{opener}</Link></Button>;
  const ready = adult && (rules.length === 0 || rulesOk) && answersComplete(questions, answers) && !busy;
  async function submit() {
    setBusy(true); setError("");
    const result = await request<{ outcome: string }>(`/api/communities/${slug}/join`, { method: "POST",
      body: { rulesVersion, questionsVersion, answers, adult, ...(invite ? { invite } : {}), ...(inviteId ? { inviteId } : {}), ...(qr && !invite && !inviteId ? { qr } : {}) } });
    if (result.ok) {
      if (result.data.outcome === "applied") { setBusy(false); setApplied(true); router.refresh(); return; }
      router.push(memberHref ?? `/communities/${slug}/forum`); return;
    }
    setBusy(false); setError(result.error);
    // New rules or questions: reload them and ask again.
    if ([sharedMessage("Errors.communityRulesChanged"), sharedMessage("Errors.communityQuestionsChanged")].includes(result.error)) { setRulesOk(false); router.refresh(); }
  }
  return <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setError(""); }}>
    <DialogTrigger asChild><Button data-round={short ? "" : undefined} className={cn("min-h-11 w-full", triggerClassName)} aria-label={short ? action : undefined}>{short ?? opener}</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{t("title", { name })}</DialogTitle></DialogHeader>
      {applied
        ? <><Alert role="status"><AlertDescription>{t("applied")}</AlertDescription></Alert>
          <DialogFooter><Button asChild variant="outline" className="min-h-11"><Link href="/account/communities" prefetch={false}>{t("myCommunities")}</Link></Button></DialogFooter></>
        : <>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <JoinFormFields questions={questions} answers={answers} onAnswers={setAnswers} rules={rules} rulesOk={rulesOk} onRulesOk={setRulesOk} adult={adult} onAdult={setAdult} />
          <DialogFooter><Button className="min-h-11" disabled={!ready} onClick={() => void submit()}>{busy ? t("joining") : action}</Button></DialogFooter>
        </>}
    </DialogContent>
  </Dialog>;
}
