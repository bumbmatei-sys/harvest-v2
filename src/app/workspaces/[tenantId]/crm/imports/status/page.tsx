import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Moment } from "@/components/reader-zone";
import { FileUp } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { getCrmImportDiagnostics } from "@/server/crm-diagnostics";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { defineStatusTones } from "@/lib/status-tone";
import { AccessState } from "@/components/access-state";
import { fullScreen } from "@/components/builder/full-screen";
import { ScreenBar } from "@/components/builder/screen-bar";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";

const statusTone = defineStatusTones({ draft: "pending", preview: "pending", running: "info", completed: "success", failed: "warning", rolled_back: "neutral" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ImportStatus");
  return { title: t("pageTitle") };
}

/** Read-only import support screen for owners and admins, on `GET /crm/diagnostics`: lifecycle metadata only, no file names or rows. */
export default async function ImportStatusPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("ImportStatus"), imports = await getTranslations("Imports");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  if (!can(workspace.role, "crm:read_diagnostics")) return <Alert><AlertDescription>{t("viewOnly")}</AlertDescription></Alert>;
  const result = await getCrmImportDiagnostics(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const when = (value: string | null) => value ? <Moment at={value} options={{ dateStyle: "medium", timeStyle: "short" }} /> : t("none");
  const columns: DataTableColumn[] = [
    { id: "type", header: t("columns.type"), card: "title" }, { id: "status", header: t("columns.status") },
    { id: "started", header: t("columns.started"), showFrom: "@md" }, { id: "updated", header: t("columns.updated"), showFrom: "@lg" }, { id: "finished", header: t("columns.finished"), showFrom: "@lg" },
  ];
  const rows: DataTableRow[] = (result?.imports ?? []).map((item) => ({
    id: item.id, label: item.entity === "person" ? imports("people") : imports("companies"),
    cells: {
      type: item.entity === "person" ? imports("people") : imports("companies"),
      status: <StatusBadge tone={statusTone(item.status)} label={imports(`statuses.${item.status}`)} />,
      started: when(item.createdAt as string), updated: when(item.updatedAt as string), finished: when((item.rolledBackAt ?? item.completedAt) as string | null),
    },
  }));
  return <div className="flex min-w-0 flex-col gap-4" {...fullScreen}>
    {/* One header with Back: no second "Imports" link under the app's own. */}
    <ScreenBar title={t("title")} backHref={`/workspaces/${tenantId}/crm/imports`} />
    <DataTable label={t("title")} note={result ? t("note", { count: rows.length }) : undefined} columns={columns} rows={rows} state={result ? "ready" : "error"}
      empty={<EmptyState icon={FileUp} title={t("emptyTitle")} size="compact" />} error={<Alert variant="destructive"><AlertDescription>{t("error")}</AlertDescription></Alert>} />
  </div>;
}
