import { notFound, redirect } from "next/navigation";
import { PlanFrame } from "@/components/bible/plans/plan-frame";
import { PlanReader } from "@/components/bible/plans/plan-reader";
import { dayParts, nextDay } from "@/lib/reading-plan";
import { readingPlanPage } from "@/server/reading-plan-page";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** One day, read in parts. `sample=1` shows day 1 of a plan not started, and keeps nothing. */
export default async function ReadPlanPage({ params, searchParams }: { params: Promise<{ planId: string }>; searchParams: Promise<{ day?: string; part?: string; sample?: string }> }) {
  const { id, session, plan, mine } = await readingPlanPage((await params).planId), query = await searchParams;
  const sample = query.sample === "1";
  if (!sample && !mine) redirect(`/bible/plans/${id}`);
  const days = plan?.days;
  // A plan no longer published has no text to read; the person's progress stays on its overview.
  if (!days) { if (mine) redirect(`/bible/plans/${id}/overview`); notFound(); }
  const asked = Number(query.day), day = sample ? 1 : Number.isInteger(asked) && asked >= 1 && asked <= days.length ? asked : nextDay(mine!.done, days.length);
  const content = days[day - 1], read = sample ? [] : mine!.parts[day] ?? (mine!.done.includes(day) ? dayParts(content) : []);
  return <PlanFrame owner={session?.user.id ?? null}>
    <PlanReader key={`${day}-${sample}`} sample={sample} startPart={query.part} owner={session?.user.id ?? null}
      plan={{ id, title: plan.title, cover: plan.cover, total: days.length, day, content, read, done: sample ? [] : mine!.done, stars: mine?.stars ?? null }} />
  </PlanFrame>;
}
