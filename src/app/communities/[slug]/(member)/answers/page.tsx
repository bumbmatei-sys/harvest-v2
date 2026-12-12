import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { forumContext } from "@/server/community-forum";
import { ownJoinAnswers } from "@/server/community-extras";
import { getPublicCommunity } from "@/server/community-joining";
import { pageSession } from "@/server/page-session";
import { communitiesEnabled } from "@/server/communities-mode";
import { AccessError } from "@/server/permissions";
import { OwnAnswers, type OwnAnswer } from "@/components/communities/own-answers";

export const dynamic = "force-dynamic";

/**
 * Your answers (Harvest Mobile M20, Eden 21's community menu): the questions the member answered when they joined, read only, from the member's own
 * answers route. The questions' wording comes from the community's public page; an answer to a question since removed keeps a plain "Question" label.
 */
export default async function AnswersPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, db = getDb();
  const ctx = await forumContext(db, session.user.id, slug);
  if (!ctx) redirect(`/communities/${encodeURIComponent(slug)}`);
  const [own, community] = await Promise.all([
    ownJoinAnswers(db, session.user.id, ctx.slug).catch((error: unknown) => { if (error instanceof AccessError) return { answers: {} as Record<string, string | string[]> }; throw error; }),
    getPublicCommunity(db, ctx.slug),
  ]);
  const questions = community?.joinQuestions ?? [], known = new Set(questions.map((question) => question.id));
  const answers: OwnAnswer[] = [
    ...questions.filter((question) => own.answers[question.id] !== undefined).map((question) => ({ id: question.id, label: question.label, value: own.answers[question.id] })),
    ...Object.entries(own.answers).filter(([id]) => !known.has(id)).map(([id, value]) => ({ id, label: null, value })),
  ];
  return <OwnAnswers slug={ctx.slug} answers={answers} />;
}
