import { redirect } from "next/navigation";
import { adsShown } from "@/server/nav-features";
import { requireSocialScreens } from "@/server/social-publish-gate";

/** Ads are hidden until after launch (docs/decisions/2026-12-25-ads-after-launch.md): a typed or saved address goes to the Planner. Nothing is deleted. */
export default async function AdsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenantId: string }> }) {
  requireSocialScreens();
  if (!(await adsShown())) redirect(`/workspaces/${(await params).tenantId}/social/planner`);
  return children;
}
