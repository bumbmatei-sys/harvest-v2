import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { previewCampaignInvitation } from "@/server/campaign-wizard-invitations";
import { AcceptInvitation } from "@/components/campaigns/accept-invitation";
import { FollowSystemTheme } from "@/components/theme-controls";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CampaignInvitation"))("pageTitle"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

// The link a person receives for a project department. Signed out it says nothing about the project; signed in, only the invited account is told.
// Opening it changes nothing.
export default async function CampaignInvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  const session = await optionalSession();
  const invitation = session ? await previewCampaignInvitation(getDb(), session.user.id, token) : null;
  return <><AcceptInvitation token={token} email={session?.user.email ?? null} invitation={invitation} signInHref={`/sign-in?next=${encodeURIComponent(`/campaign-invitations/${token}`)}`} /><FollowSystemTheme /></>;
}
