import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BookOpen, Compass, Link2, MailPlus, MessagesSquare, Package, ShoppingBag } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCatalog } from "@/server/free-catalog";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readMinistryProfile } from "@/server/ministry-profile";
import { communitiesEnabled } from "@/server/communities-mode";
import { newsletterEnabled } from "@/server/newsletter";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { creatorLink } from "@/lib/site-address";
import { navEntries, visibleTo, type NavFeature } from "@/lib/navigation";
import { AccessState } from "@/components/access-state";
import { EmptyState } from "@/components/empty-state";
import { ChipRow } from "@/components/discover/discover-chips";
import { StoreChecklist, type StoreStep } from "@/components/store/store-checklist";
import { StoreTools, type StoreTool } from "@/components/store/store-tools";

export async function generateMetadata() { return { title: (await getTranslations("StoreDashboard"))("title") }; }

/**
 * Store > Selling > Dashboard (Harvest Mobile M22, founder approval of 11 Dec 2026; Eden 27 and 33, the prototype has none): a Start selling card with
 * the kinds this ministry can offer today, three start steps and the Tools grid. Read only, from what exists: the ministry page (published with a
 * name) and the ministry's published courses and downloads. Payments stay greyed until paid selling launches; coaching, membership and workshop kinds
 * are left out until they exist. Owners and admins (catalog:manage); phone only in the menu, and a desktop visit shows the same page.
 */
export default async function StoreDashboardPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!freeCatalogEnabled()) notFound();
  const t = await getTranslations("StoreDashboard"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "catalog:manage")) return <AccessState />;
  const [items, profile] = await Promise.all([listCatalog(db, user, tenantId, null).catch(denied), readMinistryProfile(db, user, tenantId).catch(denied)]);
  if (!items) return <AccessState />;

  const root = `/workspaces/${tenantId}`, role = workspace.role;
  const features: NavFeature[] = ["catalog", ...(communitiesEnabled() ? ["communities" as const] : []), ...(newsletterEnabled() ? ["newsletter" as const] : []), ...(linkInBioEnabled() ? ["linkInBio" as const] : [])];
  const shows = (id: string) => navEntries.some((entry) => entry.id === id && visibleTo(entry, role, workspace.audience, features));
  const name = typeof profile?.fields?.name === "string" ? profile.fields.name.trim() : "";
  const pageDone = Boolean(profile && "published" in profile && profile.published && name), published = items.filter((item) => item.state === "published").length;
  const pageHref = shows("churchProfile") ? `${root}/church-profile` : undefined;

  const steps: StoreStep[] = [
    { id: "page", title: t("steps.page"), description: pageDone ? creatorLink(tenantId).replace(/^https?:\/\//, "") : t("steps.pageTodo"), state: pageDone ? "done" : "next", href: pageHref },
    { id: "payments", title: t("steps.payments"), description: t("steps.paymentsLine"), state: "waiting" },
    { id: "product", title: t("steps.product"), description: published > 0 ? t("steps.productDone", { count: published }) : t("steps.productTodo"), state: published > 0 ? "done" : "next", href: `${root}/products` },
  ];
  const kinds = [
    { id: "courses", href: `${root}/courses`, entry: "courses" }, { id: "downloads", href: `${root}/products`, entry: "products" },
    { id: "communities", href: `${root}/communities`, entry: "communities" }, { id: "newsletters", href: `${root}/newsletter/campaigns`, entry: "newsletterCampaigns" },
  ].filter((kind) => shows(kind.entry));
  const tools: StoreTool[] = [
    { id: "products", label: t("tool.products"), icon: Package, href: `${root}/products`, entry: "products" },
    { id: "courses", label: t("tool.courses"), icon: BookOpen, href: `${root}/courses`, entry: "courses" },
    { id: "communities", label: t("tool.communities"), icon: MessagesSquare, href: `${root}/communities`, entry: "communities" },
    { id: "newsletter", label: t("tool.newsletter"), icon: MailPlus, href: `${root}/newsletter/campaigns`, entry: "newsletterCampaigns" },
    { id: "linkInBio", label: t("tool.linkInBio"), icon: Link2, href: `${root}/link-in-bio`, entry: "linkInBio" },
  ].filter((tool) => shows(tool.entry)).map(({ id, label, icon, href }, index) => ({ id, label, icon, href, tone: (index % 4) as StoreTool["tone"] }));
  // The public store page answers only once something on it is public.
  if (pageDone || published > 0) tools.push({ id: "viewStore", label: t("tool.viewStore"), icon: Compass, href: `/creators/${encodeURIComponent(tenantId)}`, tone: (tools.length % 4) as StoreTool["tone"], external: true });

  return <div className="min-w-0 space-y-6" data-store-dashboard="">
    <h1 className="sr-only">{t("title")}</h1>
    {published === 0 && <EmptyState icon={ShoppingBag} solid title={t("startTitle")} description={t("startLine")} headingLevel={2} className="shadow-soft rounded-2xl"
      action={kinds.length > 0 && <ChipRow label={t("kindsLabel")} labelHidden className="mx-0 flex-wrap justify-center overflow-visible px-0" chips={kinds.map((kind) => ({ id: kind.id, label: t(`kinds.${kind.id}`), active: false, href: kind.href }))} />} />}
    <StoreChecklist label={t("stepsLabel")} steps={steps} />
    {tools.length > 0 && <StoreTools title={t("tools")} tools={tools} />}
  </div>;
}
