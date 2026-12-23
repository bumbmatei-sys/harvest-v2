import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { WebsiteHub, type WebsiteRow } from "@/components/website/website-hub";
import { ministryPageManage } from "@/lib/ministry-page";
import { uuidInput } from "@/lib/contact-input";
import { creatorLink } from "@/lib/site-address";
import { readMinistryProfile } from "@/server/ministry-profile";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { websiteHubSummary } from "@/server/website-hub";
import { getWorkspace } from "@/server/workspaces";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> { return { title: (await getTranslations("WebsiteHub"))("title") }; }

// The Website tool's first screen on phones (founder's navigation reference): the ministry page, Link in bio and the Journal, each opening its own
// screen. A row appears only for a person who may manage it.
export default async function WebsitePage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("WebsiteHub"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !(can(workspace.role, "blog:manage") || can(workspace.role, "bio:manage") || can(workspace.role, ministryPageManage))) return <AccessState />;
  const [profile, summary] = await Promise.all([
    can(workspace.role, ministryPageManage) ? readMinistryProfile(db, user, tenantId).catch(denied) : null,
    websiteHubSummary(db, user, tenantId).catch(denied),
  ]);
  const root = `/workspaces/${tenantId}`, rows: WebsiteRow[] = [];
  const published = Boolean(profile && "published" in profile && profile.published);
  const church = workspace.audience === "church";
  // Where "Your page" is on it is the one public page: it comes first, and the second row is the profile kept in Settings, as on Publish > Pages.
  if (summary?.bio) {
    const pages = await getTranslations("PublishPages");
    rows.push({ id: "bio", title: pages("yourPage"), detail: summary.bio.published ? t("published") : t("draft"), href: `${root}/link-in-bio`, editedAt: summary.bio.editedAt });
    if (can(workspace.role, ministryPageManage)) rows.push({ id: "page", title: pages(church ? "churchProfile" : "ministryProfile"), detail: published ? t("published") : t("notPublished"), href: `${root}/site?settings=ministry/${church ? "church" : "public"}` });
  } else if (can(workspace.role, ministryPageManage)) rows.push({ id: "page", title: t("publicPage"), detail: published ? creatorLink(tenantId).replace(/^https?:\/\//, "") : t("notPublished"),
    href: `${root}/church-profile` });
  if (summary?.journal) rows.push({ id: "journal", title: t("journal"), detail: t("articles", { count: summary.journal.articles }), href: `${root}/blog`, editedAt: summary.journal.editedAt });
  return <WebsiteHub rows={rows} publicPage={published ? `/creators/${encodeURIComponent(tenantId)}` : null} />;
}
