"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { EarlyTap } from "@/components/early-tap";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useHydrated } from "@/hooks/use-hydrated";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { answersComplete, QuestionFields } from "@/components/forms/question-fields";
import { useCrmRequest } from "@/components/crm/request";
import type { Answers, Question } from "@/lib/questions";
import type { MyApplication } from "@/server/community-joining";

/** Two buttons of one size side by side: half each on a phone, the same fixed width from a tablet. */
export const pills = "grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto";
const pill = "min-h-11 w-full rounded-full sm:w-28";

/** Keeps only answers that still match the current questions and options (the owner may have edited them). */
function currentAnswers(questions: Question[], answers: Answers): Answers {
  const out: Answers = {};
  for (const q of questions) {
    const value = answers[q.id];
    if (value === undefined) continue;
    if (q.type === "checkboxes") { const kept = (Array.isArray(value) ? value : []).filter((v) => q.options?.includes(v)); if (kept.length) out[q.id] = kept; }
    else if (typeof value === "string" && (q.type !== "choice" || q.options?.includes(value))) out[q.id] = value;
  }
  return out;
}

/** The applicant's own actions: withdraw a pending application, or edit answers after the community asked for more. */
export function ApplicationActions({ application }: { application: MyApplication }) {
  const t = useTranslations("MyCommunities"), request = useCrmRequest(), router = useRouter();
  const ready = useHydrated();
  const [open, setOpen] = useState(false), [answers, setAnswers] = useState(() => currentAnswers(application.joinQuestions, application.answers)), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function send(body: Record<string, unknown>) {
    setBusy(true); setError("");
    const result = await request(`/api/account/community-applications/${application.id}`, { method: "PATCH", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setOpen(false); router.refresh();
  }
  // A declined request: ask again where the community's rules allow it, or take it off the list.
  if (application.status === "declined") return <div className={pills}>
    {error && <Alert variant="destructive" role="alert" className="col-span-full w-full"><AlertDescription>{error}</AlertDescription></Alert>}
    {application.canApply && <Button asChild data-round="" className={pill}><Link href={`/communities/${application.slug}`} prefetch={false}>{t("applyAgain")}</Link></Button>}
    <Button variant="outline" data-round="" className={pill} disabled={busy || !ready} aria-busy={!ready || undefined} aria-label={t("removeNamed", { name: application.name })} onClick={() => void send({ action: "dismiss" })}>{!ready && <Spinner decorative size="sm" />}{t("removeDeclined")}</Button>
  </div>;
  return <div className={pills}>
    {error && !open && <Alert variant="destructive" role="alert" className="col-span-full w-full"><AlertDescription>{error}</AlertDescription></Alert>}
    {application.status === "info_requested" && <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <EarlyTap><DialogTrigger asChild><Button data-round="" className={pill}>{t("editAnswers")}</Button></DialogTrigger></EarlyTap>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{application.name}</DialogTitle></DialogHeader>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        {application.infoRequest && <p className="text-sm"><span className="font-medium">{t("askedFor")} </span>{application.infoRequest}</p>}
        <QuestionFields questions={application.joinQuestions} values={answers} onChange={setAnswers} idPrefix={`application-${application.id}`} />
        <DialogFooter><Button className="min-h-11" disabled={busy || !answersComplete(application.joinQuestions, answers)}
          onClick={() => void send({ action: "resubmit", questionsVersion: application.currentQuestionsVersion, answers })}>{t("resubmit")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>}
    <Button variant="outline" data-round="" className={pill} disabled={busy || !ready} aria-busy={!ready || undefined} onClick={() => void send({ action: "withdraw" })}>{!ready && <Spinner decorative size="sm" />}{t("withdraw")}</Button>
  </div>;
}

/** Says no to an invitation; it leaves the list and its link stops working. */
export function DeclineInvite({ inviteId, name }: { inviteId: string; name: string }) {
  const t = useTranslations("MyCommunities"), request = useCrmRequest(), router = useRouter(), ready = useHydrated();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function decline() {
    setBusy(true); setError("");
    const result = await request(`/api/account/community-invites/${inviteId}`, { method: "DELETE", body: {} });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }
  return <>
    <Button variant="outline" data-round="" className={pill} disabled={busy || !ready} aria-busy={!ready || undefined} aria-label={t("declineNamed", { name })} onClick={() => void decline()}>{!ready && <Spinner decorative size="sm" />}{t("decline")}</Button>
    {error && <Alert variant="destructive" role="alert" className="col-span-full w-full"><AlertDescription>{error}</AlertDescription></Alert>}
  </>;
}
