import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { myCommunities } from "@/server/community-joining";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** "Manage community" in a community's ••• menu: the setup screen of a community the person hosts, else not found. */
export default async function ManageCommunity({ params }: { params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params;
  const community = (await myCommunities(getDb(), session.user.id)).hosted.find((item) => item.slug === slug);
  if (!community) notFound();
  redirect(`/workspaces/${community.tenantId}/communities/${community.id}/edit`);
}
