import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { WaitingList } from "@/components/waiting/waiting-list";
import { uuidInput } from "@/lib/contact-input";
import { canOpenFollowUp } from "@/lib/follow-up-ui";
import { parseWaitingKind } from "@/lib/waiting";
import { syntheticReferralsEnabled } from "@/server/church-referral-mode";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { listWaiting } from "@/server/waiting";
import { getWorkspace } from "@/server/workspaces";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Waiting");
  return { title: t("title") };
}

/** Everything this ministry asked that has no answer yet. Each row shows only what the reader may already see where the thing lives. */
export default async function WaitingPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ kind?: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !canOpenFollowUp(workspace.role)) return <AccessState />;
  const kind = parseWaitingKind((await searchParams).kind), rows = await listWaiting(db, session.user.id, tenantId), format = await getFormatter();
  // The other tabs of Connections this reader has, as each page's own permission.
  const tabs = ["followUp" as const, ...(can(workspace.role, "campaigns:read") ? ["links" as const] : []), ...(can(workspace.role, "connect:privacy") ? ["responses" as const] : []),
    "waiting" as const, ...(syntheticReferralsEnabled() ? ["referrals" as const] : [])];
  return <WaitingList tenantId={tenantId} kind={kind} tabs={tabs} rows={rows.filter((row) => !kind || row.kind === kind)
    .map(({ since, ...row }) => ({ ...row, when: format.dateTime(new Date(since), { month: "short", day: "numeric", timeZone: workspace.timeZone }) }))} />;
}
