"use client";
import { useTranslations } from "next-intl";
import { planCatalog, type MeterId, type PlanId } from "@/lib/plan-catalog";

/** Each plan's lines as drawn; every figure comes from the plan catalog. */
export function usePlanLines() {
  const t = useTranslations("Plans.lines"), units = useTranslations("Plans");
  return (id: PlanId) => {
    const { limits, features } = planCatalog[id], n = (meter: MeterId) => Number(limits[meter]);
    const size = limits.storageBytes === "unlimited" ? "" : n("storageBytes") >= 1e9 ? units("units.gb", { value: n("storageBytes") / 1e9 }) : units("units.mb", { value: n("storageBytes") / 1e6 });
    const files = t("files", { size }), social = () => t("social", { accounts: n("socialAccounts"), automations: n("automations") });
    const communities = () => limits.communities === "unlimited" ? t("communitiesUnlimited", { members: n("communityMembers") }) : t("communities", { count: n("communities"), members: n("communityMembers") });
    if (id === "free") return [t("freeBasics", { admins: n("seats"), people: n("contacts"), tasks: n("tasks") }), t("freeOne", { count: n("activeProjects") }), communities(), t("freeGiving"), files];
    return [
      features.multiCampus ? t("campusAdmins", { count: n("seats") }) : features.customRoles ? t("rolesAdmins", { count: n("seats") }) : t("admins", { count: n("seats") }),
      t("unlimited"),
      limits.activeEvents === "unlimited" ? t("contentUnlimited") : t("content", { events: n("activeEvents"), courses: n("courses") }),
      communities(), t("newsletter", { count: n("newsletterSends") }), social(), files,
      // Sold with the plan, not built yet.
      ...(features.websiteBuilder ? [t("websiteSoon")] : []), ...(features.customDomain ? [t("domainSoon")] : []), t("adsSoon"),
    ];
  };
}

/** A line sold with the plan and not built yet: it is shown with a grey clock, not the tick of what works today. */
export function useSoonLine() {
  const t = useTranslations("Plans.lines");
  return (line: string) => line === t("websiteSoon") || line === t("domainSoon") || line === t("adsSoon");
}
