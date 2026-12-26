import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { optionalSession } from "@/server/page-session";
import { FollowSystemTheme } from "@/components/theme-controls";
import { InvitationAccept } from "@/components/ministry-invitation-accept";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("MinistryInvitation"))("metaTitle"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

// The ministry invitation link. The token is in the URL fragment, so the server never sees it: the page reads nothing about the
// invitation and changes nothing on GET. A signed-out visitor is offered sign-in, and the browser keeps the token for the trip.
export default async function MinistryInvitationPage() {
  const session = await optionalSession();
  return <><InvitationAccept email={session?.user.email ?? null} /><FollowSystemTheme /></>;
}
