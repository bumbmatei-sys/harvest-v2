/** Harvest-owned composition of the shared chip row (ChipRow); no kit code of its own. */
import { getTranslations } from "next-intl/server";
import { StoreMenu, type StoreEntry } from "@/components/store/store-menu";
import { getDb } from "@/db/client";
import { resolveUnifiedNavigation } from "@/lib/unified-navigation";
import { enabledNavFeatures } from "@/server/nav-features";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { getWorkspace } from "@/server/workspaces";

/**
 * The Store's pages for the computer, in the header's "…" menu: the same list the phone shows for this person (same order, same rights), so Dashboard,
 * Your access and Analytics have a desktop way in without new sidebar entries or a row of chips. Phones keep their own menu.
 */
export async function StoreTabs({ tenantId, path, views }: { tenantId: string; /** The open page below the ministry, e.g. `/store/access`. */ path: string; /** Created | Purchased on the lists. */ views?: StoreEntry[] }) {
  const session = await pageSession();
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return null;
  const nav = resolveUnifiedNavigation({ tenantId, role: workspace.role, audience: workspace.audience, pathname: `/workspaces/${tenantId}${path}`, features: enabledNavFeatures(), screen: "phone" });
  const pages = nav.destinations.flatMap((destination) => destination.sections).find((section) => section.id === "products")?.pages ?? [];
  if (pages.length < 2 && !views) return null;
  const t = await getTranslations("ComponentsAppShell");
  // The two lists carry their own way in; every other page goes back to Products.
  const list = path === "/products" || path === "/courses";
  return <StoreMenu pages={pages.map((page) => ({ id: page.id, label: t(page.label), href: page.href, active: page.href === `/workspaces/${tenantId}${path}` }))} views={views}
    back={list ? undefined : `/workspaces/${tenantId}/products`} />;
}
