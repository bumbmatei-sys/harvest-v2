import { getTranslations } from "next-intl/server";
import { ViewPills } from "@/components/phone-nav/view-pills";

/** Ministry Discover's views (founder, 6 Dec 2026): Browse for every member, Your listings for owners and admins only (the listings page keeps its own check). */
export async function MinistryDiscoverViews({ tenantId, active, listings }: { tenantId: string; active: "browse" | "listings"; listings: boolean }) {
  const t = await getTranslations("ViewPills"), root = `/workspaces/${tenantId}/discover`;
  if (!listings) return null;
  return <ViewPills id="ministry-discover" label={t("discoverLabel")} items={[
    { id: "browse", href: root, label: t("browse"), active: active === "browse" },
    { id: "listings", href: `${root}/manage`, label: t("listings"), active: active === "listings" }]} />;
}
