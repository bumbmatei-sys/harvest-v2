import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { communityChatEnabled } from "@/server/community-chat";
import { pageSession } from "@/server/page-session";
import { personalChats } from "@/server/personal-connect";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { ConnectChats } from "@/components/connect-chats/connect-chats";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("connect") }; }

/** The signed-in person's chats across the communities they belong to: private messages and chat channels, each opening the community's own screen. */
export default async function Connect() {
  if (!communityChatEnabled()) notFound();
  const session = await pageSession("personal");
  const [chats, create] = await Promise.all([personalChats(getDb(), session.user.id), freeCreateOptions(getDb(), session.user.id)]);
  if (!chats) notFound();
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "home", page: "connect", signedIn: true, name: session.user.name, returnTo: "/account/connect", create, title: (await getTranslations("MyConnect"))("pageTitle") };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="home" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <ConnectChats rows={chats.rows} communities={chats.canMessage} views={communitiesEnabled()} />
  </DiscoverFrame>;
}
