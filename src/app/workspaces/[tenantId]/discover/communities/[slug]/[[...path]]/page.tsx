import { MinistryCommunityPage, ministryCommunityMetadata, type MinistryCommunityProps } from "@/components/communities/ministry-community-page";

// A community opened from the ministry's Discover, inside the ministry shell on the desktop (founder, 6 Dec 2026).
export const dynamic = "force-dynamic";
export function generateMetadata(props: MinistryCommunityProps) { return ministryCommunityMetadata(props); }
export default function MinistryDiscoverCommunityPage(props: MinistryCommunityProps) { return MinistryCommunityPage(props, "discover"); }
