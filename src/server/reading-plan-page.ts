import "server-only";
import { notFound, redirect } from "next/navigation";
import { getDb } from "../db/client";
import { bibleScreensEnabled } from "./bible-mode";
import { optionalSession } from "./page-session";
import { AccessError } from "./permissions";
import { getPublishedReadingPlan, listMyReadingPlans } from "./reading-plans";

/** What a plan's screens read: the approved plan (null once withdrawn) and the signed-in person's own row. */
export async function readingPlanPage(planId: string) {
  if (!bibleScreensEnabled()) notFound();
  const id = planId.toLowerCase(), session = await optionalSession().catch(() => null), db = getDb();
  const plan = await getPublishedReadingPlan(db, id).catch((error) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  const mine = session ? (await listMyReadingPlans(db, session.user.id)).find((item) => item.planId === id) : undefined;
  if (!plan && !mine) notFound();
  return { id, session, plan, mine };
}
/** A screen of a followed plan: anyone who has not started it lands on the plan's page. */
export async function followedPlanPage(planId: string) {
  const found = await readingPlanPage(planId);
  if (!found.mine) redirect(`/bible/plans/${found.id}`);
  return { ...found, mine: found.mine, session: found.session! };
}
