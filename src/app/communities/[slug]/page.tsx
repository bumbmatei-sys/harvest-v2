import { cache } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { Button } from "@/components/ui/button";
import { communitiesEnabled } from "@/server/communities-mode";
import { getPublicCommunity, joinedCommunities } from "@/server/community-joining";
import { publicCommunityCover, publicCommunityPicture, publicCommunityPictureSrc } from "@/server/community-pictures-public";
import { publicReadCharge } from "@/server/public-read-limit";
import { communityCanJoin } from "@/lib/editor-preview";
import { landingJoinCode } from "@/lib/connect-landing";
import { optionalSession } from "@/server/page-session";
import { PublicFrame } from "@/components/connect/public-frame";
import { CommunityPageView } from "@/components/communities/community-page-view";
import { JoinDialog } from "@/components/communities/join-dialog";
import { CommunityHarvestReport } from "@/components/communities/harvest-report";

// C05: resolved per request through the published-only definer, so unpublishing or hiding takes effect at once.
export const dynamic = "force-dynamic";
// One per-visitor charge per request, shared by the metadata and the page. Over the limit nothing is read; a page cannot answer 429,
// so it shows a neutral notice and is never indexed.
const pageCharge = cache(async () => publicReadCharge(await headers(), "community-page"));
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ invite?: string; qr?: string }> };

export async function generateMetadata({ params, searchParams }: Props) {
  if (!communitiesEnabled()) return {};
  if ((await pageCharge()).limited) return { robots: { index: false, follow: false } };
  const community = await getPublicCommunity(getDb(), (await params).slug, (await searchParams).invite);
  // Only Listed communities may be indexed; unlisted, hidden and missing ones never are.
  if (!community) return { robots: { index: false, follow: false } };
  return { title: community.name, description: community.tagline ?? undefined, referrer: "no-referrer",
    robots: community.visibility === "listed" && !community.invited ? undefined : { index: false, follow: false } };
}

export default async function CommunityPage({ params, searchParams }: Props) {
  if (!communitiesEnabled()) notFound();
  const { slug } = await params, { invite, qr: rawQr } = await searchParams;
  if ((await pageCharge()).limited) return <PublicFrame personal notice={false}>
    <p role="status" className="text-sm text-muted-foreground">{(await getTranslations("CommunityPage"))("busy")}</p>
  </PublicFrame>;
  const community = await getPublicCommunity(getDb(), slug, invite);
  if (!community) notFound();
  const session = await optionalSession(), t = await getTranslations("CommunityPage");
  // Someone who has joined is offered the way in, not Join. A host without a membership can still join (the forum lets a host in either way).
  const member = session ? (await joinedCommunities(getDb(), session.user.id)).some((joined) => joined.slug === community.slug) : false;
  // The picture follows the page's rule without an invitation: a hidden community opened through one shows the initials. A failed read does too.
  const picture = publicCommunityPictureSrc(community.slug, (await publicCommunityPicture(getDb(), community.slug).catch(() => null))?.id);
  const cover = await publicCommunityCover(getDb(), community.slug).catch(() => null);
  const coverUrl = cover ? `/communities/${encodeURIComponent(community.slug)}/cover?v=${cover.id}` : null;
  const invited = community.invited ? invite : undefined, canJoin = communityCanJoin({ invited: Boolean(invited), allowOpen: community.allowOpen, allowApply: community.allowApply });
  // C20: a QR page code (link-level, never a person) is kept through sign-in so a join from that page adds one to its count.
  const qr = !invited && typeof rawQr === "string" && landingJoinCode.safeParse(rawQr).success ? rawQr : undefined;
  const back = `/communities/${community.slug}${invited ? `?invite=${invited}` : qr ? `?qr=${qr}` : ""}`;
  return <PublicFrame personal notice={false}>
    <CommunityPageView className="mx-auto max-w-xl" data={{ slug: community.slug, joining: community.allowApply ? "apply" : community.allowOpen ? "open" : "invite", name: community.name, tagline: community.tagline, description: community.description, rulesList: community.rulesList, hostName: community.hostName, picture, coverUrl }}
      join={member ? <Button asChild className="min-h-11"><Link href={`/communities/${community.slug}/home`} prefetch={false}>{t("open")}</Link></Button> : canJoin ? <JoinDialog slug={community.slug} name={community.name} rules={community.rulesList} rulesVersion={community.rulesVersion}
        questions={community.joinQuestions} questionsVersion={community.questionsVersion} apply={community.allowApply} invite={invited} qr={qr}
        signedIn={Boolean(session)} signInHref={`/sign-in?personal=1&next=${encodeURIComponent(back)}`} />
        : <p className="text-sm text-muted-foreground">{t("closed")}</p>} />
    <div className="mt-6 flex justify-end border-t pt-2"><CommunityHarvestReport slug={community.slug} /></div>
  </PublicFrame>;
}
