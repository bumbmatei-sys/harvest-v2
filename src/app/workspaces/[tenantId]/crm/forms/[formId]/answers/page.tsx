import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { AccessState } from "@/components/access-state";
import { FormAnswersList } from "@/components/crm/forms/form-answers";
import { preview } from "@/lib/crm-form-answers";
import { listCrmFormAnswers } from "@/server/crm-form-publication";
import { serverNow } from "@/server/event-page";
import { answersAccess, orNotFound } from "./answers-access";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("FormAnswers");
  return { title: t("pageTitle") };
}

const day = 24 * 60 * 60 * 1000;

export default async function FormAnswersPage({ params, searchParams }: { params: Promise<{ tenantId: string; formId: string }>; searchParams: Promise<{ cursor?: string; q?: string; week?: string }> }) {
  const [{ tenantId, formId }, search, t, format] = await Promise.all([params, searchParams, getTranslations("FormAnswers"), getFormatter()]);
  const access = await answersAccess(tenantId, formId);
  if (!access) return <AccessState />;
  const one = (value: unknown) => (typeof value === "string" ? value : undefined);
  const cursor = one(search.cursor), q = one(search.q)?.trim().slice(0, 100).trim() || undefined, week = one(search.week) === "1";
  const list = await orNotFound(listCrmFormAnswers(access.db, access.userId, tenantId, formId, { cursor, q, week }));
  const now = serverNow();
  // Worked out here, once, so the screen and its first paint in the browser agree.
  const when = (at: string) => {
    const age = Math.max(0, now - Date.parse(at));
    if (age < 60 * 60 * 1000) return t("minutes", { count: Math.max(1, Math.round(age / 60_000)) });
    if (age < day) return t("hours", { count: Math.floor(age / (60 * 60 * 1000)) });
    return format.dateTime(new Date(at), age < 7 * day ? { weekday: "short" } : { month: "short", day: "numeric" });
  };
  return <FormAnswersList tenantId={tenantId} formId={formId} title={list.title} count={list.count} older={Boolean(cursor)} nextCursor={list.nextCursor} q={q ?? ""} week={week}
    rows={list.answers.map((answer) => ({ id: answer.id, name: answer.contactName, line: preview(answer.blocks, answer.answers), when: when(answer.submittedAt) }))} />;
}
