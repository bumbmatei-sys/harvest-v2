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
import { churchDirectoryListingEnabled, readChurchListing } from "@/server/church-directory";
import { newsletterEnabled } from "@/server/newsletter";
import { readMinistryProfile } from "@/server/ministry-profile";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { publishedLandingCounts, websiteHubSummary } from "@/server/website-hub";
import { getWorkspace } from "@/server/workspaces";

/**
 * The ministry's public presence in one list, each part with its state and the way to edit it, in the founder's order: Public profile, Link in bio,
 * Directory listing, Articles, Domains (a website builder joins once it exists), then the published landing pages. A row appears only for a person who
 * may manage it. A read that creates nothing.
 */
export async function WebsiteListPage({ tenantId }: { tenantId: string }) {
  const session = await pageSession();
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !(can(workspace.role, "blog:manage") || can(workspace.role, "bio:manage") || can(workspace.role, ministryPageManage))) return <AccessState />;
  const on = linkInBioEnabled();
  const church = workspace.audience === "church", listable = church || workspace.audience === "ministry_nonprofit" || workspace.audience === "evangelist_missionary";
  const [t, pages, listingWords, profile, summary, landing, listing] = await Promise.all([getTranslations("WebsiteHub"), getTranslations("PublishPages"),
    getTranslations("ChurchListing"), can(workspace.role, ministryPageManage) ? readMinistryProfile(db, user, tenantId).catch(denied) : null,
    websiteHubSummary(db, user, tenantId), publishedLandingCounts(db, user, tenantId),
    // Churches and the other listable ministries; only someone who may see the listing gets the row.
    listable && churchDirectoryListingEnabled() ? readChurchListing(db, user, tenantId).catch(denied) : null]);
  const root = `/workspaces/${tenantId}`, rows: WebsiteRow[] = [];
  const published = Boolean(profile && "published" in profile && profile.published);
  const state = (live: boolean, unlisted = false) => live ? { label: pages(unlisted ? "unlisted" : "published"), tone: "success" as const } : { label: pages("draft"), tone: "pending" as const };
  if (can(workspace.role, ministryPageManage)) rows.push(on
    ? { id: "page", title: t("publicProfile"), detail: "", href: `${root}/pages?settings=ministry/public`, state: state(published) }
    : { id: "page", title: t("publicPage"), detail: published ? creatorLink(tenantId).replace(/^https?:\/\//, "") : "", href: `${root}/church-profile`, state: state(published) });
  if (summary.bio) rows.push({ id: "bio", title: t("linkInBio"), detail: summary.bio.handle ? bioPath(summary.bio.handle) : "", href: `${root}/link-in-bio`, state: state(summary.bio.published, summary.bio.unlisted), editedAt: summary.bio.editedAt });
  if (listing) rows.push({ id: "directory", title: t("directory"), detail: "", href: `${root}/pages?settings=ministry/${church ? "church" : "listing"}`,
    state: { label: listingWords(`states.${listing.state}`), tone: listing.state === "listed" ? "success" as const : "pending" as const } });
  if (summary.journal) rows.push({ id: "journal", title: t("journal"), detail: summary.journal.articles ? t("articles", { count: summary.journal.articles }) : "", href: `${root}/blog`, editedAt: summary.journal.editedAt });
  // The domains screen today manages sending domains, for those who may.
  if (newsletterEnabled() && can(workspace.role, "newsletter:delivery")) rows.push({ id: "domains", title: t("domains"), detail: t("domainsDetail"), href: `${root}/pages?settings=domains` });
  if (landing.givePage) rows.push({ id: "givePage", title: t("givePage"), detail: `${bioPath(landing.givePage)}/give`, href: `${root}/giving/ways-to-give`, state: state(true, Boolean(summary.bio?.unlisted)) });
  // Published landing pages: one row per kind, opening that kind's own editors.
  for (const [id, total, path] of [["givingPages", landing.giving, "giving/fundraising"], ["eventPages", landing.eventPages, "events"], ["qrPages", landing.landings, "connect/links"]] as const)
    if (total) rows.push({ id, title: t(id), detail: t("pageCount", { count: total }), href: `${root}/${path}` });
  return <WebsiteHub title={on ? pages("title") : t("title")} searchLabel={on ? t("searchPages") : t("search")} rows={rows} publicPage={published ? `/creators/${encodeURIComponent(tenantId)}` : null} />;
}
