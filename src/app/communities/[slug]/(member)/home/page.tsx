import { notFound } from "next/navigation";
import { communitiesEnabled } from "@/server/communities-mode";
import { pageSession } from "@/server/page-session";
import { OverviewScreen } from "@/components/communities/phone/screens";
import { DesktopToForum } from "@/components/communities/phone/desktop-to-forum";

// Phones (founder mockup): the community's Overview. Desktop keeps the forum as its home (links sent before the forum existed still land there).
export default async function CommunityHome({ params }: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params;
  return <><DesktopToForum href={`/communities/${encodeURIComponent(slug)}/forum`} /><div className="lg:hidden"><OverviewScreen userId={session.user.id} slug={slug} /></div></>;
}
