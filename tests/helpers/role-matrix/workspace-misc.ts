import { randomUUID } from "node:crypto";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  auditLogs, bioMessages, bioPages, catalogItems, communities, files, givingStatementRows, jobs, officeBrowserSettings,
  workspaceInvitations,
  ministryFirstSteps, planWishes,
} from "@/db/schema";
import type { Permission } from "@/lib/permissions";
import { areaCases, managers, permit, readers, type MatrixCase, type MatrixFixture } from "./cases";

/**
 * Routes whose permitted callers reach a record lookup or input check. The caller-chosen identifiers are fresh, so a permitted caller
 * receives the route's own "not found" or validation answer, and every other caller is refused before that point. That is the role
 * boundary; each module suite covers the success path with its own records.
 */
export const seedWorkspaceMisc = async (fixture: MatrixFixture) => ({ tenant: fixture.people.tenant });
type Records = Awaited<ReturnType<typeof seedWorkspaceMisc>>;
const ids = () => ({
  campaignId: randomUUID(), linkId: randomUUID(), draftId: randomUUID(), fileId: randomUUID(), itemId: randomUUID(), communityId: randomUUID(),
  docId: randomUUID(), pageId: randomUUID(), userId: "matrix-nobody", caseId: randomUUID(), fundraisingId: randomUUID(), invitationId: randomUUID(),
  id: randomUUID(), jobId: randomUUID(), messageId: randomUUID(), requestId: randomUUID(), conversationId: randomUUID(), runId: randomUUID(), referralId: randomUUID(),
});
type Access = ReturnType<typeof permit> | { staff: readonly ("owner" | "admin")[]; grants?: readonly ["communities"]; denied: 403 | 404 }
  | { staff: typeof readers; grants: readonly ["office" | "catalog", "manage"]; denied: 404 };
function row(path: string, method: MatrixCase<Records>["method"], access: Access, status: number, body?: unknown, tables: readonly [PgTable, ...PgTable[]] = [auditLogs]): MatrixCase<Records> {
  const prepare = () => ({ params: ids(), body: method === "GET" ? undefined : body ?? {} });
  return { path, method, ...access, status, prepare, tables } as MatrixCase<Records>;
}
const p = (permission: Permission, denied: 403 | 404) => permit(permission, denied);
/** Switched off in this environment before the session is read: every caller, signed out included, receives 404 and nothing changes. */
const off = (path: string, method: MatrixCase<Records>["method"]) =>
  ({ ...row(path, method, { staff: [], denied: 404 }, 404), signedOut: 404 }) as MatrixCase<Records>;

export const workspaceMiscCases = areaCases<Records>("", [
  // Campaign Connect links, landing pages, covers and the event plan.
  row("/campaigns/[campaignId]/connect/links", "GET", p("campaigns:read", 403), 404),
  row("/campaigns/[campaignId]/connect/links", "POST", p("campaigns:write", 403), 404, { label: "Synthetic" }),
  row("/campaigns/[campaignId]/connect/links/[linkId]/landing", "GET", p("campaigns:write", 403), 404),
  row("/campaigns/[campaignId]/connect/responses", "GET", p("connect:privacy", 403), 200),
  row("/campaigns/[campaignId]/cover", "GET", p("campaigns:read", 403), 404),
  row("/campaigns/[campaignId]/events", "GET", p("campaigns:write", 403), 404),
  row("/campaigns/drafts/[draftId]/cover", "GET", p("campaigns:read", 403), 404),
  row("/campaigns/drafts/[draftId]/cover/uploads/[fileId]/confirm", "POST", p("campaigns:write", 403), 404),
  // Catalog and community pictures and shelves.
  row("/catalog/[itemId]/cover", "GET", p("catalog:manage", 403), 404),
  row("/catalog/[itemId]/look-inside", "GET", p("catalog:manage", 403), 404),
  row("/catalog/[itemId]/look-inside", "POST", p("catalog:manage", 404), 404, { fileId: "11111111-1111-4111-8111-111111111111" }),
  row("/catalog/[itemId]/next", "GET", p("catalog:manage", 403), 404),
  row("/communities/[communityId]/catalog", "PUT", p("catalog:manage", 404), 400, {}, [catalogItems, communities]),
  row("/communities/[communityId]/picture", "GET", p("communities:read", 403), 404),
  row("/communities/[communityId]/picture/cover", "GET", p("communities:read", 403), 404),
  row("/communities/[communityId]/cover-image/cover", "GET", p("communities:read", 403), 404),
  row("/communities/[communityId]/picture/cover/uploads/[fileId]/confirm", "POST", p("communities:manage", 403), 404, {}, [files]),
  row("/communities/[communityId]/cover-image/cover/uploads/[fileId]/confirm", "POST", p("communities:manage", 403), 404, {}, [files]),
  row("/communities/email-suppressions", "GET", { staff: managers, grants: ["communities"], denied: 403 }, 200),
  // Connect privacy records and Discover listings.
  row("/connect/contact-decrypt-audit", "GET", p("connect:privacy", 404), 200),
  row("/connect/links", "GET", p("campaigns:read", 403), 200),
  // Data and security's CSV files: each kind asks for its own screen's permission; the events file stands for the route here.
  { ...row("/exports/[kind]", "GET", p("communities:manage", 403), 200), prepare: () => ({ params: { kind: "events" }, body: undefined }) } as MatrixCase<Records>,
  row("/connect/responses", "GET", p("connect:privacy", 403), 200),
  row("/discover/listings", "GET", p("catalog:manage", 404), 200),
  // Docs attachments and page shares, read through the doc's own visibility.
  row("/docs/[docId]/attachments", "GET", p("docs:read", 403), 404),
  row("/docs/[docId]/attachments/[fileId]", "DELETE", p("docs:read", 403), 404, undefined, [files]),
  row("/docs/[docId]/pages/[pageId]/shares", "GET", p("docs:read", 403), 404),
  row("/docs/[docId]/pages/[pageId]/shares/[userId]", "DELETE", p("docs:read", 403), 404),
  row("/docs/drive-import", "POST", p("docs:manage", 404), 400),
  // File metadata (founder decision, 11 Dec): staff roles and Files access; other collaborators receive the neutral 404. The catalog picker
  // list also serves catalog managers.
  { ...row("/files", "GET", { staff: readers, grants: ["office", "manage"], denied: 404 } as Access, 200),
    deniedFor: (actor) => actor.label === "non-member" || actor.label === "other ministry" ? 403 : undefined },
  { ...row("/files", "GET", { staff: readers, grants: ["catalog", "manage"], denied: 404 } as Access, 200),
    scenario: "the catalog picker list", prepare: () => ({ params: ids(), query: new URLSearchParams({ for: "catalog" }) }),
    deniedFor: (actor) => actor.label === "non-member" || actor.label === "other ministry" ? 403 : undefined },
  // "First steps" on the ministry's Home: owners and admins only, to read whether it is hidden and to hide it.
  row("/first-steps", "GET", { staff: managers, denied: 403 }, 200),
  row("/first-steps", "PUT", { staff: managers, denied: 403 }, 200, { hidden: true }, [ministryFirstSteps]),
  // Book a meeting: every member has their own settings and bookings (row security keeps them to their own); handing one on is for owners and admins.
  row("/booking", "GET", p("workspace:read", 403), 200),
  row("/booking/me", "PUT", p("workspace:read", 403), 400),
  row("/booking/days-off", "POST", p("workspace:read", 403), 400),
  row("/booking/days-off/[id]", "DELETE", p("workspace:read", 403), 404),
  row("/booking/kinds", "POST", p("workspace:read", 403), 400),
  row("/booking/kinds/[id]", "PATCH", p("workspace:read", 403), 400),
  row("/booking/kinds/[id]", "DELETE", p("workspace:read", 403), 404),
  row("/booking/bookings", "GET", p("workspace:read", 403), 200),
  row("/booking/bookings/[id]", "GET", p("workspace:read", 403), 404),
  row("/booking/bookings/[id]/slots", "GET", p("workspace:read", 403), 400),
  row("/booking/bookings/[id]/move", "POST", p("workspace:read", 403), 400),
  row("/booking/bookings/[id]/cancel", "POST", p("workspace:read", 403), 404),
  row("/booking/bookings/[id]/host", "POST", { staff: managers, denied: 403 }, 404),
  // "Tell me when it opens": the ministry's owner only.
  row("/plan-wish", "GET", p("plan:manage", 403), 200),
  row("/plan-wish", "PUT", p("plan:manage", 403), 200, { plan: "starter", interval: "year" }, [planWishes]),
  // Follow-up cases.
  row("/followup-cases", "GET", p("followup:work", 403), 200),
  row("/followup-cases/[caseId]", "GET", p("followup:manage", 403), 404),
  // Giving statements and fundraising covers.
  row("/giving/statements", "GET", p("giving:read_donors", 403), 200),
  row("/giving/statements", "POST", p("giving:read_donors", 403), 400, {}, [givingStatementRows]),
  row("/fundraising/[fundraisingId]/page/cover", "GET", p("fundraising:manage", 403), 404),
  row("/fundraising/[fundraisingId]/page/cover/uploads/[fileId]/confirm", "POST", p("fundraising:manage", 403), 404, {}, [files]),
  // Membership, jobs and delivery records.
  row("/invitations/[invitationId]", "DELETE", p("members:write", 403), 404, undefined, [workspaceInvitations]),
  row("/jobs", "GET", p("jobs:read", 403), 200),
  row("/jobs/[jobId]/replay", "POST", p("jobs:operate", 403), 404, {}, [jobs]),
  row("/webhook-events", "GET", p("jobs:read", 403), 200),
  row("/rights-requests/[requestId]/export", "POST", p("contacts:erase", 403), 404),
  // Link in bio.
  row("/link-in-bio", "GET", p("bio:manage", 403), 200),
  row("/link-in-bio/choices", "GET", p("bio:manage", 403), 200),
  row("/link-in-bio/articles", "GET", p("bio:manage", 403), 200),
  row("/link-in-bio/handle", "GET", p("bio:manage", 403), 200),
  row("/link-in-bio/messages", "GET", p("bio:manage", 403), 200),
  row("/link-in-bio/messages/[messageId]", "DELETE", p("bio:manage", 403), 404, undefined, [bioMessages, bioPages]),
  // Office.
  row("/office", "GET", p("office:mail", 404), 200),
  row("/office", "POST", p("office:mail", 404), 400),
  row("/office/bookmarks", "GET", p("office:browser", 404), 200),
  row("/office/browser-notice", "POST", p("office:browser", 404), 200, {}, [officeBrowserSettings]),
  // Volunteers.
  row("/volunteers/notifications", "GET", p("volunteers:participate", 404), 200),
  row("/volunteers/notifications", "POST", p("volunteers:participate", 404), 400),
  // Ministry plan and usage (Settings > Plan and usage): owners only, the plan read is plan:read.
  row("/plan", "GET", p("plan:read", 403), 200),
  // Assistant, church referrals, the Connect intake settings and ministry payments stay switched off.
  ...([["/assistant/conversations", "GET"], ["/assistant/conversations", "POST"], ["/assistant/conversations/[conversationId]", "GET"],
    ["/assistant/conversations/[conversationId]", "PATCH"], ["/assistant/conversations/[conversationId]", "DELETE"],
    ["/assistant/conversations/[conversationId]/messages", "POST"], ["/assistant/conversations/[conversationId]/runs/[runId]/cancel", "POST"],
    ["/assistant/conversations/[conversationId]/runs/[runId]/events", "GET"], ["/assistant/conversations/[conversationId]/runs/[runId]/start", "POST"],
    ["/assistant/usage", "GET"], ["/church-referrals", "GET"], ["/church-referrals", "POST"], ["/church-referrals/[referralId]", "GET"],
    ["/church-referrals/[referralId]", "PATCH"], ["/church-referrals/liaisons", "GET"], ["/church-referrals/liaisons", "PUT"],
    ["/church-referrals/notices", "GET"], ["/church-referrals/notices", "PATCH"], ["/connect/settings", "GET"], ["/connect/settings", "PUT"],
    ["/payments", "GET"], ["/payments", "POST"], ["/payments/ledger", "GET"]] as const).map(([path, method]) => off(path, method)),
  ]);

