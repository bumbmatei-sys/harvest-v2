import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { optionalSession } from "@/server/page-session";
import { PublicFrame } from "@/components/connect/public-frame";
import { InvitationAccept } from "@/components/ministry-invitation-accept";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("MinistryInvitation"))("metaTitle"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

// The ministry invitation link. The token is in the URL fragment, so the server never sees it: the page reads nothing about the
// invitation and changes nothing on GET. A signed-out visitor is sent through sign-in by the browser, which keeps the token for the trip.
export default async function MinistryInvitationPage() {
  const session = await optionalSession();
  return <PublicFrame personal notice={false}><InvitationAccept email={session?.user.email ?? null} /></PublicFrame>;
}
