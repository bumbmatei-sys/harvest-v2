import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { PrivacyRequests, type PrivacyRequest } from "@/components/crm/privacy-requests";
import { uuidInput } from "@/lib/contact-input";
import { daysToDeadline } from "@/lib/privacy-days";
import { ministryTimeZone } from "@/server/ministry-time-zone";
import { withTenant } from "@/server/tenancy";
import { listRightsRequests } from "@/server/crm-rights-requests";
import { serverNow } from "@/server/event-page";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { getWorkspace } from "@/server/workspaces";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Privacy");
  return { title: t("title") };
}

/** People's privacy requests (GDPR register). Owners and admins only, as the server enforces; everyone else gets the plain "no access". */
export default async function PrivacyRequestsPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ page?: string }> }) {
  const session = await pageSession(), { tenantId } = await params, { page: asked } = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb();
  const refused = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(refused);
  if (!workspace || !can(workspace.role, "connect:privacy")) return <AccessState />;
  const page = Math.min(10_000, Math.max(1, Number.parseInt(asked ?? "1", 10) || 1));
  const list = await listRightsRequests(db, session.user.id, tenantId, String(page)).catch(refused);
  if (!list) return <AccessState />;
  const format = await getFormatter(), now = serverNow();
  const timeZone = await withTenant(db, session.user.id, tenantId, "connect:privacy", (tx, tenant) => ministryTimeZone(tx, tenant));
  // Days are calendar days where the ministry is.
  const day = (date: Date) => format.dateTime(date, { month: "long", day: "numeric", timeZone });
  const requests: PrivacyRequest[] = list.requests.map((row) => ({
    id: row.id, kind: row.kind as PrivacyRequest["kind"], version: row.version, verification: row.verification as PrivacyRequest["verification"], outcome: row.outcome as PrivacyRequest["outcome"],
    contactId: row.contactName === null ? null : row.contactId, name: row.contactName ?? (row.personName || row.personEmail),
    from: row.wrong !== null && row.shouldBe !== null && row.personEmail !== null ? { email: row.personEmail, wrong: row.wrong, shouldBe: row.shouldBe } : null, asked: day(row.receivedAt), deadline: day(row.deadline),
    daysLeft: daysToDeadline(row.deadline, now, timeZone), closed: row.closedAt ? format.dateTime(row.closedAt, { month: "short", day: "numeric", timeZone }) : null,
  }));
  return <PrivacyRequests tenantId={tenantId} requests={requests} page={page} hasMore={list.hasMore} />;
}
