import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { FormAnswerView } from "@/components/crm/forms/form-answers";
import { answerText, questions } from "@/lib/crm-form-answers";
import { getCrmFormAnswer } from "@/server/crm-form-publication";
import { serverNow } from "@/server/event-page";
import { can } from "@/server/permissions";
import { answersAccess, orNotFound } from "../answers-access";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("FormAnswers");
  return { title: t("pageTitle") };
}

export default async function FormAnswerPage({ params }: { params: Promise<{ tenantId: string; formId: string; responseId: string }> }) {
  const [{ tenantId, formId, responseId }, t, format] = await Promise.all([params, getTranslations("FormAnswers"), getFormatter()]);
  const access = await answersAccess(tenantId, formId, responseId);
  if (!access) return <AccessState />;
  const { answer } = await orNotFound(getCrmFormAnswer(access.db, access.userId, tenantId, formId, responseId));
  const sent = new Date(answer.submittedAt), today = (date: Date) => format.dateTime(date, { year: "numeric", month: "numeric", day: "numeric" });
  const isToday = (date: Date) => today(date) === today(new Date(serverNow()));
  const long = (at: string) => format.dateTime(new Date(at), { month: "long", day: "numeric", year: "numeric" });
  const pairs = questions(answer.blocks).flatMap((block) => {
    const value = answer.answers[block.id];
    const agreed = block.type === "consent" && value === "yes";
    const text = agreed || typeof value === "boolean" ? t(agreed || value ? "yes" : "no") : answerText(value);
    return text.trim() ? [{ id: block.id, label: block.label, value: text }] : [];
  });
  return <FormAnswerView tenantId={tenantId} formId={formId} contactId={answer.contactId} name={answer.contactName}
    sent={isToday(sent) ? t("today", { time: format.dateTime(sent, { hour: "numeric", minute: "2-digit" }) }) : format.dateTime(sent, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}
    pairs={pairs} personSince={answer.personSince ? (isToday(new Date(answer.personSince)) ? t("sinceToday") : t("since", { date: long(answer.personSince) })) : null}
    keptUntil={long(answer.expiresAt)} canFollowUp={can(access.workspace.role, "tasks:write")} />;
}
