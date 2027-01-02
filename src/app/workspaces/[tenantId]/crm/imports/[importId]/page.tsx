import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { getImport, rowOutcomes, type RowOutcome } from "@/server/crm-imports";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { ImportScreen } from "@/components/crm/imports/import-screen";
import { RecordPagination } from "@/components/crm/record-pagination";
import { IMPORT_PREVIEW_PAGE } from "@/lib/crm-import";
import { Alert, AlertDescription } from "@/components/ui/alert";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Imports");
  return { title: t("pageTitle", { page: t("imports") }) };
}

export default async function ImportPage({ params, searchParams }: { params: Promise<{ tenantId: string; importId: string }>; searchParams: Promise<{ outcome?: string; page?: string; step?: string }> }) {
  const t = await getTranslations("Imports");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId, importId } = await params, query = await searchParams;
  const back = `/workspaces/${tenantId}/crm/imports`;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(importId).success) return <AccessState missing kind="import" href={back} />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  if (!can(workspace.role, "crm:import")) return <Alert><AlertDescription>{t("viewOnly")}</AlertDescription></Alert>;
  const outcome: RowOutcome = (rowOutcomes as readonly string[]).includes(query.outcome ?? "") ? query.outcome as RowOutcome : "all";
  const item = await getImport(getDb(), session.user.id, tenantId, importId, { outcome, page: Number(query.page) || 1 })
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!item) return <AccessState missing kind="import" href={back} />;
  const s = await getTranslations("Imports.screen");
  const finished = item.status === "completed" || item.status === "failed" || item.status === "rolled_back";
  const stats = item.stats, problems = (stats.error ?? 0) + (stats.conflict ?? 0);
  const canRollBack = (item.status === "completed" || item.status === "failed") && (workspace.role === "owner" || workspace.role === "admin" || item.createdBy === session.user.id);
  const editable = item.status === "draft" || item.status === "preview";
  const samples = editable ? (await getImport(getDb(), session.user.id, tenantId, importId, { page: 1 })).rows.slice(0, 3).map((row) => row.raw) : [];
  const cell = (raw: string[], target: string) => { const index = item.mapping.indexOf(target); return index < 0 ? "" : (raw[index] ?? "").trim(); };
  const records = `/workspaces/${tenantId}/crm/${item.entity === "person" ? "people" : "companies"}`;
  // One line per row: what it is, who it is, and what importing does (or did) to it.
  const rows = item.rows.map((row) => {
    const badge = row.status === "error" || row.action === "error" || row.action === "conflict" ? "problem" as const
      : row.action === "update" ? "changed" as const : row.action === "create" ? "new" as const : "skipped" as const;
    const contact = item.entity === "person" ? cell(row.raw, "email") || cell(row.raw, "phone") || cell(row.raw, "social") : cell(row.raw, "domain");
    const detail = row.raw.length === 0 ? t("erasedRow")
      : badge === "problem" ? t(`rowErrors.${(row.error ?? "changed_since_preview") as "missing_name"}`)
        : badge === "changed" && row.adds.length ? s("adds", { items: format.list(row.adds.map((key) => s(`addsItems.${key}`))) })
          : badge === "skipped" && row.warning === "imported_before" ? t("rowWarnings.imported_before")
          : badge === "skipped" && row.recordName ? t("matchedWith", { name: row.recordName })
            : row.warning ? t(`rowWarnings.${row.warning as "company_not_found"}`) : contact || s(item.entity === "person" ? "noContact" : "noDomain");
    return { key: row.rowNumber, name: cell(row.raw, "name") || row.recordName || t("noName"), detail, badge,
      // After the import the badges say the same words as the counts.
      label: finished ? s(badge === "new" ? "created" : badge === "changed" ? "updated" : badge === "problem" ? "notImportedCount" : "skipped")
        : s(badge === "new" ? "badgeNew" : badge === "changed" ? "badgeChanged" : badge === "problem" ? "badgeProblem" : "badgeSkipped"),
      href: row.recordId && row.recordName && (row.action !== "create" || row.created) ? `${records}/${row.recordId}` : undefined };
  });
  const counts = finished
    ? [{ key: "created", label: s("created"), value: stats.created ?? 0 }, { key: "updated", label: s("updated"), value: stats.updated ?? 0 },
      { key: "skipped", label: s("skipped"), value: stats.skipped ?? 0 }, { key: "failed", label: s("notImportedCount"), value: stats.failed ?? 0 }]
    : [{ key: "create", label: s("new"), value: stats.create ?? 0, outcome: "create" }, { key: "update", label: s("changed"), value: stats.update ?? 0, outcome: "update" },
      { key: "skip", label: s("skipped"), value: stats.skip ?? 0, outcome: "skip" }, { key: "problem", label: s("problems"), value: problems, outcome: "problem" }];
  const note = item.status === "rolled_back" ? t("rolledBackDescription", { removed: stats.removed ?? 0, reverted: stats.reverted ?? 0, kept: stats.kept ?? 0 })
    : item.status === "failed" ? t("failedDescription") : item.status === "running" ? t("resumeHelp") : undefined;
  return <ImportScreen key={item.id} tenantId={tenantId} outcome={outcome} diagnostics={can(workspace.role, "crm:read_diagnostics")} canRollBack={canRollBack} note={note} openColumns={query.step === "map"}
    data={{ id: item.id, entity: item.entity, fileName: item.fileName, rowCount: item.rowCount, status: item.status, version: item.version, headers: item.headers, mapping: item.mapping, onMatch: item.onMatch, addAgain: item.addAgain, importedBefore: stats.importedBefore ?? 0,
      samples, counts, ready: (stats.create ?? 0) + (stats.update ?? 0), remaining: item.remaining, failed: stats.failed ?? 0 }}
    rows={rows}
    pagination={<RecordPagination base={`${back}/${item.id}`} params={outcome === "all" ? {} : { outcome }} page={item.page} total={item.total} pageSize={IMPORT_PREVIEW_PAGE} label={t("rowsLabel", { file: item.fileName })} />} />;
}
