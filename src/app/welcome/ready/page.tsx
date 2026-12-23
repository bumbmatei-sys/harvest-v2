import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { serverNow } from "@/server/event-page";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { searchDiscover, type DiscoverCard } from "@/server/discover/public";
import { listDiscoverSaveKeys } from "@/server/discover/saves";
import { communitiesEnabled } from "@/server/communities-mode";
import { verseOfTheDay } from "@/server/verse-of-the-day";
import { formatReference } from "@/lib/bible/reference";
import { filtersToParams } from "@/lib/discover-ui";
import { landingDiscover, personalGoalIds, type PersonalGoalId } from "@/lib/first-run";
import { personalHomePath } from "@/lib/ministry-landing";
import { PersonalLanding, type LandingItem } from "@/components/onboarding/personal-landing";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

const safePath = (value: string | undefined) => value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : personalHomePath;

/**
 * The Personal landing of first-run onboarding (founder's mockup, 19 Dec 2026): the real thing for the goal just chosen. The Bible goal shows a verse from the reader's own text with a real
 * highlight; the others show the first approved listing Discover returns (a real cover when it has one) with Discover's own save. Where Discover has nothing (or is closed) the
 * mockup's example is shown, marked Example, and cannot be saved.
 */
export default async function Ready({ searchParams }: { searchParams: Promise<{ goal?: string; next?: string }> }) {
  const session = await optionalSession(), { goal: raw, next } = await searchParams;
  if (!session) redirect("/welcome");
  const goal = personalGoalIds.find((id) => id === raw), home = safePath(next);
  if (!goal) redirect(home);
  if (goal === "bible") {
    const today = await verseOfTheDay(getDb(), serverNow());
    return <PersonalLanding goal={goal} home={home} owner={session.user.id}
      verse={today ? { reference: formatReference(today.ref), version: today.version, number: today.verse, text: today.text, range: { ...today.ref, verse: today.verse } } : null} />;
  }
  const rule = landingDiscover[goal];
  let item: LandingItem | null = null;
  if (communitiesEnabled() && discoverGateOpen()) {
    const db = getDb(), deps = discoverRouteDeps();
    const find = (category?: string) => searchDiscover(db, filtersToParams({ type: rule.type, sort: "relevance", ...(category ? { category: category as never } : {}) }), deps, session.user.id).then((page) => page.items[0] as DiscoverCard | undefined).catch(() => undefined);
    const card = (rule.category ? await find(rule.category) : undefined) ?? await find();
    if (card) {
      const saved = await listDiscoverSaveKeys(db, session.user.id, deps).catch(() => [] as string[]);
      item = { type: card.type, id: card.id, name: card.name, meta: card.summary || card.hostName, cover: (card as { coverUrl?: string | null }).coverUrl ?? null, saved: saved.includes(`${card.type}:${card.id}`) };
    }
  }
  return <PersonalLanding goal={goal as Exclude<PersonalGoalId, "bible">} home={home} owner={session.user.id} item={item} />;
}
