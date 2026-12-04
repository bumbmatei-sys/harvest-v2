import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCatalog } from "@/server/free-catalog";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import Link from "next/link";
import { Plus } from "lucide-react";
import { CatalogList } from "@/components/catalog/catalog-list";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import type { CatalogKind, CatalogRow } from "@/lib/catalog";

/** Server shell of the owner list, shared by Courses (courses only) and Products (everything). Off in production with the server. */
export async function CatalogListPage({ params, kind }: { params: Promise<{ tenantId: string }>; kind: "all" | CatalogKind }) {
  if (!freeCatalogEnabled()) notFound();
  const t = await getTranslations("Catalog"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(denied);
  const items = workspace ? await listCatalog(db, session.user.id, tenantId, null).catch(denied) : null;
  if (!workspace || !items) return <AccessState />;
  const initial = items.map((item) => ({ ...item, updatedAt: item.updatedAt.toISOString() })) as CatalogRow[];
  // Phone list (founder, 5 Dec 2026): PhoneListHead puts the search with the round add button first, then the type chips, then the count line.
  return <PhoneListHead className="min-w-0 space-y-6">
    <div {...phoneListFlat} className="flex items-center justify-between gap-3"><div {...phoneListFlat} className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{t(kind === "course" ? "coursesTitle" : "productsTitle")}</h1>
      <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden">{t(kind === "course" ? "phoneCountCourses" : "phoneCountProducts", { count: kind === "all" ? items.length : items.filter((item) => item.kind === kind).length })}</p></div>
      {can(workspace.role, "catalog:manage") && <PhoneRoundButton asChild label={t(kind === "course" ? "newCourse" : "newProduct")} data-list-add {...phoneListSlot("actions")} className="hidden phone-list:inline-flex">
        <Link href={`/workspaces/${tenantId}/products/new${kind === "all" ? "" : `/${kind}`}`}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}</div>
    <CatalogList tenantId={tenantId} kind={kind} initial={initial} canManage={can(workspace.role, "catalog:manage")} />
  </PhoneListHead>;
}
