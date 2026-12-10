import { MinistryCommunityPage, ministryCommunityMetadata, type MinistryCommunityProps } from "@/components/communities/ministry-community-page";

// A community opened from Communities > Joined, inside the ministry shell on the desktop (founder, 6 Dec 2026).
export const dynamic = "force-dynamic";
export function generateMetadata() { return ministryCommunityMetadata(); }
export default function MinistryJoinedCommunityPage(props: MinistryCommunityProps) { return MinistryCommunityPage(props, "joined"); }
