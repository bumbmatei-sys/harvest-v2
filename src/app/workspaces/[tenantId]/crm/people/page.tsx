import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listContacts } from "@/server/contacts";
import { resolveListView } from "@/server/crm-list-view";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { ContactForm } from "@/components/contact-form";
import { listParts } from "@/components/crm/list-parts";
import { personRows } from "@/components/crm/person-rows";
import { ListPage } from "@/components/crm/list-page";
import { ExportDialog } from "@/components/crm/export-dialog";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Lock, Upload } from "lucide-react";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Crm");
  return { title: t("pageTitle", { page: t("people") }) };
}

export default async function PeoplePage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("Crm");
  const imports = await getTranslations("Imports");
  const format = await getFormatter();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const raw = await searchParams, db = getDb();
  // The role lookup and the saved views load together (Phase 8 speed); every loader still checks access on its own.
  const pending = getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const [workspace, resolved] = await Promise.all([pending,
    resolveListView(db, session.user.id, tenantId, "person", raw, pending.then((found) => Boolean(found && can(found.role, "contacts:write"))), (query) => listContacts(db, session.user.id, tenantId, query))
      .catch((error: unknown) => { if (error instanceof AccessError && error.status !== 400) return null; throw error; })]);
  if (!workspace) return <AccessState />;
  const writable = can(workspace.role, "contacts:write");
  if (!resolved) return <AccessState />;
  const { list, views, current, viewId, notice, modified, query } = resolved;
  const parts = listParts(t, "person", list.definitions, list.state, views, can(workspace.role, "contacts:sources_read"));
  const rows = personRows({ t, format, tenantId, list, sourceAccess: can(workspace.role, "contacts:sources_read") });
  return <ListPage tenantId={tenantId} objectType="person" title={t("people")} total={list.total} page={list.page}
    actions={<>{can(workspace.role, "crm:import") && <Button size="responsive" variant="outline" asChild><Link href={`/workspaces/${tenantId}/crm/imports?entity=person`}><Upload aria-hidden="true" />{imports("importAction")}</Link></Button>}
      {can(workspace.role, "connect:privacy") && <Button size="responsive" variant="outline" asChild><Link href={`/workspaces/${tenantId}/crm/privacy-requests`} data-privacy-requests-link=""><Lock aria-hidden="true" />{(await getTranslations("Privacy"))("title")}</Link></Button>}
      {can(workspace.role, "crm:export") && <ExportDialog tenantId={tenantId} entity="person" query={query} listName={t("people")} disabled={Boolean(list.locked)} />}</>}
    emptyImport={can(workspace.role, "crm:import") ? <Button size="responsive" variant="outline" asChild><Link href={`/workspaces/${tenantId}/crm/imports?entity=person`}><Upload aria-hidden="true" />{t("importSpreadsheet")}</Link></Button> : undefined}
    create={<ContactForm tenantId={tenantId} />} viewOnly={writable ? null : t("viewOnlyPeople")} notice={notice} state={list.state} viewId={viewId} query={query}
    parts={parts} related={list.related} views={parts.summaries} current={parts.summaries.find((view) => view.id === current.id)!} modified={modified} writable={writable} rows={rows}
    sourceAccess={can(workspace.role, "contacts:sources_read")} peopleTags={list.tags} peopleKinds={list.kindsPresent} followUps={can(workspace.role, "followup:work")}
    copy={{ searchLabel: t("searchPeople"), searchPlaceholder: t("searchPeoplePlaceholder", { organizations: workspace.peopleOrganizations ? "on" : "off" }), noMatch: t("noMatchingPeople"), pageEmpty: t("noPeopleOnThisPage"), emptyTitle: t("everyConnectionStartsSomewhere"), emptyDescription: t("addYourFirstPerson"), pages: t("peoplePages"), privacy: t("privacyNote") }} />;
}
