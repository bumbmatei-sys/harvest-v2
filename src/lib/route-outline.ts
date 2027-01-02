/**
 * The shape drawn at once when a page change starts (founder, 2 Jan 2027). Every page of the app is listed here: tests/unit/route-outline.test.ts
 * fails when a new page is missing. A shape only: no titles, names or numbers, so it says nothing about what a person may see.
 */
export type OutlineKind = "overview" | "list" | "tasks" | "cards" | "calendar" | "board" | "record" | "editor" | "chat" | "article" | "form";

/** Page addresses by shape, written as their folders under src/app (route groups left out). */
export const outlinePages: Record<OutlineKind, readonly string[]> = {
  // Totals and cards.
  overview: [
    "/account/welcome", "/platform", "/platform/home", "/platform/totals", "/workspaces/[tenantId]/appearance",
    "/workspaces/[tenantId]/church-profile", "/workspaces/[tenantId]/content", "/workspaces/[tenantId]/crm/reports",
    "/workspaces/[tenantId]/giving/ledger", "/workspaces/[tenantId]/home", "/workspaces/[tenantId]/newsletter/analytics",
    "/workspaces/[tenantId]/newsletter/analytics/[campaignId]", "/workspaces/[tenantId]/newsletter/dashboard", "/workspaces/[tenantId]/pages",
    "/workspaces/[tenantId]/settings", "/workspaces/[tenantId]/social/ads/overview", "/workspaces/[tenantId]/social/analytics",
    "/workspaces/[tenantId]/social/dashboard", "/workspaces/[tenantId]/store", "/workspaces/[tenantId]/store/analytics",
  ],
  // Rows.
  list: [
    "/", "/account/activity", "/account/bible/saved", "/account/churches", "/account/churches/[tenantId]", "/account/communities",
    "/account/downloads", "/account/events", "/account/ministers", "/account/notes", "/account/notifications", "/account/prayer",
    "/account/purchases", "/account/serving", "/coming-soon/[tab]", "/communities/[slug]/events", "/communities/[slug]/forum",
    "/communities/[slug]/home", "/communities/[slug]/members", "/communities/[slug]/moderation", "/communities/[slug]/points",
    "/creators/[tenantId]/authors/[authorId]", "/dev/ui", "/platform/churches", "/platform/communities", "/platform/directory", "/platform/discover",
    "/platform/giving", "/platform/help/issues", "/platform/help/news", "/platform/history", "/platform/ministries", "/platform/reading-plans",
    "/platform/team", "/workspaces", "/workspaces/[tenantId]/blog", "/workspaces/[tenantId]/campaigns/drafts",
    "/workspaces/[tenantId]/connect/follow-up", "/workspaces/[tenantId]/connect/links", "/workspaces/[tenantId]/connect/referrals",
    "/workspaces/[tenantId]/connect/responses", "/workspaces/[tenantId]/connect/waiting", "/workspaces/[tenantId]/contacts",
    "/workspaces/[tenantId]/crm/companies", "/workspaces/[tenantId]/crm/forms", "/workspaces/[tenantId]/crm/forms/[formId]/answers",
    "/workspaces/[tenantId]/crm/imports", "/workspaces/[tenantId]/crm/imports/status", "/workspaces/[tenantId]/crm/people",
    "/workspaces/[tenantId]/crm/privacy-requests", "/workspaces/[tenantId]/crm/settings/fields", "/workspaces/[tenantId]/crm/settings/pipelines",
    "/workspaces/[tenantId]/crm/tasks/lists", "/workspaces/[tenantId]/discover/manage",
    "/workspaces/[tenantId]/docs", "/workspaces/[tenantId]/events", "/workspaces/[tenantId]/giving/donors", "/workspaces/[tenantId]/giving/gifts",
    "/workspaces/[tenantId]/giving/import", "/workspaces/[tenantId]/giving/pledges", "/workspaces/[tenantId]/giving/recurring",
    "/workspaces/[tenantId]/home/activity", "/workspaces/[tenantId]/ministers", "/workspaces/[tenantId]/newsletter",
    "/workspaces/[tenantId]/newsletter/audience/[[...lens]]", "/workspaces/[tenantId]/newsletter/automations",
    "/workspaces/[tenantId]/newsletter/campaigns", "/workspaces/[tenantId]/newsletter/forms", "/workspaces/[tenantId]/requests",
    "/workspaces/[tenantId]/services", "/workspaces/[tenantId]/site", "/workspaces/[tenantId]/social/accounts", "/workspaces/[tenantId]/social/ads",
    "/workspaces/[tenantId]/social/ads/leads", "/workspaces/[tenantId]/social/ads/rules", "/workspaces/[tenantId]/social/auto-dm",
    "/workspaces/[tenantId]/social/publish", "/workspaces/[tenantId]/store/access", "/workspaces/[tenantId]/volunteers",
  ],
  // Rows under four number cards.
  tasks: ["/workspaces/[tenantId]/crm/tasks"],
  // A grid of cards.
  cards: [
    "/account/learning", "/account/resources", "/account/saved", "/bible/plans", "/communities/[slug]/classroom", "/communities/[slug]/live",
    "/communities/[slug]/products", "/courses", "/creators/[tenantId]", "/creators/[tenantId]/catalog", "/discover", "/l/[handle]/courses",
    "/l/[handle]/events", "/l/[handle]/pdfs", "/products", "/workspaces/[tenantId]/browser", "/workspaces/[tenantId]/campaigns",
    "/workspaces/[tenantId]/communities", "/workspaces/[tenantId]/courses", "/workspaces/[tenantId]/discover", "/workspaces/[tenantId]/files",
    "/workspaces/[tenantId]/giving/fundraising", "/workspaces/[tenantId]/livestream", "/workspaces/[tenantId]/products",
    "/workspaces/[tenantId]/reading-plans", "/workspaces/[tenantId]/settings/illustrations",
  ],
  // Days.
  calendar: [
    "/account/calendar", "/workspaces/[tenantId]/bookings", "/workspaces/[tenantId]/calendar", "/workspaces/[tenantId]/social/planner",
  ],
  // Columns.
  board: [
    "/workspaces/[tenantId]/campaigns/[campaignId]/boards", "/workspaces/[tenantId]/crm/pipelines",
    "/workspaces/[tenantId]/crm/pipelines/[pipelineId]",
  ],
  // One person, event or gift.
  record: [
    "/account/events/[tenantId]/[eventId]", "/account/trips/[ministryId]/[campaignId]", "/communities/[slug]/events/[eventId]",
    "/communities/[slug]/members/[userId]", "/communities/[slug]/points/challenges/[challengeId]", "/platform/ministries/[id]",
    "/workspaces/[tenantId]/campaigns/[campaignId]/budget", "/workspaces/[tenantId]/campaigns/drafts/[draftId]",
    "/workspaces/[tenantId]/communities/[communityId]/points", "/workspaces/[tenantId]/communities/[communityId]/points/challenges/[challengeId]",
    "/workspaces/[tenantId]/contacts/[contactId]", "/workspaces/[tenantId]/crm/companies/[companyId]", "/workspaces/[tenantId]/crm/deals/[dealId]",
    "/workspaces/[tenantId]/crm/forms/[formId]/answers/[responseId]", "/workspaces/[tenantId]/crm/imports/[importId]",
    "/workspaces/[tenantId]/crm/people/[contactId]", "/workspaces/[tenantId]/crm/people/[contactId]/statements/[year]",
    "/workspaces/[tenantId]/events/[eventId]", "/workspaces/[tenantId]/events/[eventId]/roster",
    "/workspaces/[tenantId]/giving/fundraising/[fundraisingId]", "/workspaces/[tenantId]/giving/gifts/[entryId]/receipt",
    "/workspaces/[tenantId]/livestream/[eventId]",
  ],
  // Something being written.
  editor: [
    "/account/notes/[id]", "/communities/[slug]/live/control-room", "/courses/[slug]/author", "/products/[slug]/author",
    "/workspaces/[tenantId]/blog/[postId]", "/workspaces/[tenantId]/bookings/meetings/[kindId]", "/workspaces/[tenantId]/campaigns/[campaignId]",
    "/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/landing", "/workspaces/[tenantId]/campaigns/new",
    "/workspaces/[tenantId]/communities/[communityId]/edit", "/workspaces/[tenantId]/crm/forms/[formId]", "/workspaces/[tenantId]/crm/forms/new",
    "/workspaces/[tenantId]/docs/[docId]", "/workspaces/[tenantId]/events/[eventId]/edit", "/workspaces/[tenantId]/events/new",
    "/workspaces/[tenantId]/giving/ledger/budget", "/workspaces/[tenantId]/giving/receipt-settings", "/workspaces/[tenantId]/giving/ways-to-give",
    "/workspaces/[tenantId]/link-in-bio", "/workspaces/[tenantId]/newsletter/automations/[automationId]",
    "/workspaces/[tenantId]/newsletter/campaigns/[campaignId]", "/workspaces/[tenantId]/newsletter/forms/[formId]",
    "/workspaces/[tenantId]/newsletter/sender", "/workspaces/[tenantId]/products/[itemId]", "/workspaces/[tenantId]/products/new",
    "/workspaces/[tenantId]/products/new/[kind]", "/workspaces/[tenantId]/reading-plans/[planId]", "/workspaces/[tenantId]/services/[serviceId]",
    "/workspaces/[tenantId]/social/ads/leads/forms/[formId]", "/workspaces/[tenantId]/social/ads/new",
    "/workspaces/[tenantId]/social/auto-dm/[ruleId]", "/workspaces/[tenantId]/social/auto-dm/new", "/workspaces/[tenantId]/social/compose",
    "/workspaces/new",
  ],
  // Conversations.
  chat: [
    "/communities/[slug]/chat", "/communities/[slug]/messages", "/workspaces/[tenantId]/link-in-bio/messages", "/workspaces/[tenantId]/mail",
    "/workspaces/[tenantId]/social/inbox",
  ],
  // Reading.
  article: [
    "/account/communities/manage/[slug]", "/account/help", "/account/resources/[slug]/[fileId]", "/bible", "/bible/books", "/bible/plans/[planId]",
    "/bible/plans/[planId]/overview", "/bible/plans/[planId]/read", "/bible/plans/[planId]/settings", "/bible/plans/[planId]/start", "/bible/search",
    "/bible/versions", "/bible/versions/languages", "/blog/[handle]", "/blog/[handle]/[slug]", "/communities/[slug]", "/communities/[slug]/about",
    "/communities/[slug]/answers", "/communities/[slug]/posts/[postId]", "/courses/[slug]", "/courses/[slug]/learn", "/docs-print/[tenantId]/[docId]",
    "/l/[handle]", "/l/[handle]/events/[slug]", "/l/[handle]/give", "/l/[handle]/ministry", "/legal/[document]", "/platform/help", "/products/[slug]",
    "/shared-docs/[token]", "/workspaces/[tenantId]/communities/joined/[slug]/[[...path]]",
    "/workspaces/[tenantId]/discover/communities/[slug]/[[...path]]", "/workspaces/[tenantId]/discover/courses/[slug]",
    "/workspaces/[tenantId]/discover/products/[slug]",
  ],
  // A few fields.
  form: [
    "/account/connect", "/account/delete", "/account/minister", "/account/onboarding", "/account/preferences", "/account/preferences/appearance",
    "/account/preferences/apps/[tool]", "/account/preferences/calendar", "/account/profile", "/booking/[token]", "/booking/[token]/join",
    "/c/[publicCode]", "/campaign-invitations/[token]", "/communities/unsubscribe", "/connect/claim", "/connect/rights", "/f/[slug]", "/give/[slug]",
    "/invitations/accept", "/newsletter/confirm", "/newsletter/link", "/newsletter/unsubscribe", "/platform/check", "/platform/join", "/profile",
    "/resources/start", "/resources/start/[resourceId]", "/s/[shortCode]", "/sign-in", "/subscribe/[slug]", "/welcome", "/welcome/ready",
    "/workspaces/[tenantId]/campaigns/[campaignId]/connect", "/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/present",
    "/workspaces/[tenantId]/campaigns/[campaignId]/connect/[linkId]/preview", "/workspaces/[tenantId]/campaigns/[campaignId]/connect/forms",
    "/workspaces/[tenantId]/connect/follow-up/[caseId]", "/workspaces/[tenantId]/connect/links/[linkId]",
    "/workspaces/[tenantId]/connect/referrals/[referralId]",
  ],
};

const table = (Object.entries(outlinePages) as [OutlineKind, readonly string[]][]).flatMap(([kind, pages]) => pages.map((page) => ({ kind, parts: page.split("/").filter(Boolean) })));

/** The shape for an address: the most exact listed page, else rows. */
export function outlineFor(pathname: string): OutlineKind {
  const parts = pathname.split("/").filter(Boolean);
  let best: { kind: OutlineKind; score: number } | null = null;
  for (const entry of table) {
    const rest = entry.parts.at(-1)?.startsWith("[[...") ? entry.parts.length - 1 : null;
    if (rest === null ? entry.parts.length !== parts.length : parts.length < rest) continue;
    let score = 0;
    const fits = entry.parts.every((part, at) => {
      if (part.startsWith("[")) return true;
      // A written folder beats a placeholder, and an earlier one beats a later one.
      score += 2 ** (20 - at);
      return part === parts[at];
    });
    if (fits && (!best || score > best.score)) best = { kind: entry.kind, score };
  }
  return best?.kind ?? "list";
}
