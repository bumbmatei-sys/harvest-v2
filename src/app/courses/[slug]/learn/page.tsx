import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getCatalogContent, getPublicCatalogItem } from "@/server/free-catalog";
import { AccessError } from "@/server/permissions";
import { PublicFrame } from "@/components/connect/public-frame";
import { CourseLearner, type LearnerLesson, type LearnerStructure } from "@/components/catalog/course-learner";
import { publicCoverSrc, publicPath } from "@/lib/catalog";
import { continueLesson } from "@/lib/course-progress";
import { catalogLink } from "@/lib/site-address";
import { publicLanding } from "@/server/catalog-landing";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lesson?: string }> };

export async function generateMetadata() {
  return { title: (await getTranslations("CatalogPublic"))("lessons"), referrer: "no-referrer" as const, robots: { index: false, follow: false } };
}

/** The enrolled learner's lessons. Signed out goes to sign-in and back; signed in without a grant goes to the public page; a download has no lessons. */
export default async function CourseLearnPage({ params, searchParams }: Props) {
  if (!freeCatalogEnabled()) notFound();
  const { slug } = await params, { lesson } = await searchParams, here = `/courses/${slug}/learn`;
  const session = await optionalSession();
  if (!session) redirect(`/sign-in?personal=1&next=${encodeURIComponent(here)}`);
  const content = await getCatalogContent(getDb(), session.user.id, slug).catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  if (!content) redirect(publicPath("course", slug));
  if (content.kind !== "course") redirect(publicPath(content.kind, slug));
  // The cover is shown only when the item has one (the metadata read says so); a failed read just shows the course art.
  // The ministry's name comes from the public landing; a failed read leaves the ministry card out.
  const [meta, landing] = await Promise.all([getPublicCatalogItem(getDb(), slug, session.user.id).catch(() => null),
    publicLanding(getDb(), slug, session.user.id).catch(() => null)]);
  const lessons = content.lessons as LearnerLesson[];
  const completed = content.completed ?? [];
  const structure: LearnerStructure = { labels: content.labels, levels: content.levels, sections: content.sections };
  return <PublicFrame personal notice={false}>
    <CourseLearner slug={slug} title={content.title} lessons={lessons} currentId={lessons.find((item) => item.id === lesson)?.id ?? continueLesson(lessons, completed) ?? ""}
      structure={structure} completed={completed} notes={content.notes ?? []} coverSrc={meta?.hasCover ? publicCoverSrc(slug) : null}
      host={landing?.host || null} summary={content.summary ?? ""} link={catalogLink("course", slug)} />
  </PublicFrame>;
}
