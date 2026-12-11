import { notFound } from "next/navigation";
import { communitiesEnabled } from "@/server/communities-mode";
import { pageSession } from "@/server/page-session";
import { CommunityMemberFrame } from "@/components/communities/community-member-frame";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

// C09: the member area at the community's own address (the frame is shared with the ministry app's in-shell view).
export default async function MemberLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params;
  return <CommunityMemberFrame user={session.user.id} slug={slug}>{children}</CommunityMemberFrame>;
}
