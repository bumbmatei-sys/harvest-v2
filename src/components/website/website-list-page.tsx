/** Harvest-owned: the data of the one Website list (WebsiteHub), for Publish > Pages and the phone's Website tool. No kit code; notes in docs/ui-sources.md. */
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { WebsiteHub, type WebsiteRow } from "@/components/website/website-hub";
import { bioPath } from "@/lib/link-in-bio";
import { ministryPageManage } from "@/lib/ministry-page";
import { uuidInput } from "@/lib/contact-input";
import { creatorLink } from "@/lib/site-address";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";
import { readMinistryProfile } from "@/server/ministry-profile";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { publishedLandingCounts, websiteHubSummary } from "@/server/website-hub";
import { getWorkspace } from "@/server/workspaces";

/**
 * The ministry's public pages in one list, each with its state and the way to edit it. Where "Your page" is on it is the one public page and comes first,
 * then the profile kept in Settings, then the articles; where it is off, the Ministry page takes the first place. A row appears only for a person who may
 * manage it. A read that creates nothing.
 */
export async function WebsiteListPage({ tenantId }: { tenantId: string }) {
  const session = await pageSession();
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !(can(workspace.role, "blog:manage") || can(workspace.role, "bio:manage") || can(workspace.role, ministryPageManage))) return <AccessState />;
  const on = linkInBioEnabled();
  const [t, pages, profile, summary, landing] = await Promise.all([getTranslations("WebsiteHub"), getTranslations("PublishPages"),
    can(workspace.role, ministryPageManage) ? readMinistryProfile(db, user, tenantId).catch(denied) : null, websiteHubSummary(db, user, tenantId),
    publishedLandingCounts(db, user, tenantId)]);
  const root = `/workspaces/${tenantId}`, rows: WebsiteRow[] = [], church = workspace.audience === "church";
  const published = Boolean(profile && "published" in profile && profile.published);
  const state = (live: boolean, unlisted = false) => live ? { label: pages(unlisted ? "unlisted" : "published"), tone: "success" as const } : { label: pages("draft"), tone: "pending" as const };
  if (summary.bio) rows.push({ id: "bio", title: pages("yourPage"), detail: summary.bio.handle ? bioPath(summary.bio.handle) : "", href: `${root}/link-in-bio`, state: state(summary.bio.published, summary.bio.unlisted), editedAt: summary.bio.editedAt });
  if (can(workspace.role, ministryPageManage)) rows.push(on
    ? { id: "page", title: pages(church ? "churchProfile" : "ministryProfile"), detail: "", href: `${root}/pages?settings=ministry/${church ? "church" : "public"}`, state: state(published) }
    : { id: "page", title: t("publicPage"), detail: published ? creatorLink(tenantId).replace(/^https?:\/\//, "") : "", href: `${root}/church-profile`, state: state(published) });
  if (summary.journal) rows.push({ id: "journal", title: t("journal"), detail: summary.journal.articles ? t("articles", { count: summary.journal.articles }) : "", href: `${root}/blog`, editedAt: summary.journal.editedAt });
  if (landing.givePage) rows.push({ id: "givePage", title: t("givePage"), detail: `${bioPath(landing.givePage)}/give`, href: `${root}/giving/ways-to-give`, state: state(true, Boolean(summary.bio?.unlisted)) });
  // Published landing pages: one row per kind, opening that kind's own editors.
  for (const [id, total, path] of [["givingPages", landing.giving, "giving/fundraising"], ["eventPages", landing.eventPages, "events"], ["qrPages", landing.landings, "connect/links"]] as const)
    if (total) rows.push({ id, title: t(id), detail: t("pageCount", { count: total }), href: `${root}/${path}` });
  return <WebsiteHub title={on ? pages("title") : t("title")} searchLabel={on ? t("searchPages") : t("search")} rows={rows} publicPage={published ? `/creators/${encodeURIComponent(tenantId)}` : null} />;
}
