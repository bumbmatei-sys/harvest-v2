/** Harvest-owned composition, no kit code of its own: the shared Card, Item rows, PhoneDrawer (Dialog from 1024px), RecordPicker, NativeSelect, DropdownMenu and EmptyState. */
"use client";
import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, Ellipsis, FileText, FolderKanban, HeartHandshake, Link2, Newspaper, Paperclip, Plus, TextCursorInput, Unlink, UserRound } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { DraftOrigin } from "@/components/linked-drafts/draft-origin";
import { SourceDrafts } from "@/components/linked-drafts/source-drafts";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { PhoneDrawer } from "@/components/phone-drawer";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { CampaignLinkKind, CampaignLinkRow } from "@/server/campaign-links";

type Kind = CampaignLinkKind | "project";
type Row = { kind: Kind; id: string; label: string; partner?: true; deleted?: true };
const icons = { course: BookOpen, file: Paperclip, doc: FileText, article: Newspaper, form: TextCursorInput, person: UserRound, project: FolderKanban } as const;
const paths: Record<Kind, (id: string) => string> = {
  course: (id) => `products/${id}`, file: (id) => `files?file=${id}`, doc: (id) => `docs/${id}`, article: (id) => `blog/${id}`, form: (id) => `crm/forms/${id}`, person: (id) => `crm/people/${id}`, project: (id) => `campaigns/${id}`,
};

/**
 * The "Linked" section of a project (courses, files, documents, articles, forms, people) and, from the other side, of a person, form, course or article (its projects). It shows only what the
 * server lets this person see, offers Add only to who may link, and Remove can be undone. Removing never touches the record itself.
 */
export function LinkedRecords({ tenantId, campaignId, record, drafts = true, bare = false, holdSpace = false }: { tenantId: string; /** False where the drafts have their own place. */ drafts?: boolean; /** Inside a drawer titled "Linked": no card and no second title. */ bare?: boolean; /** Where its space is already open (a drawer): show that it is loading. */ holdSpace?: boolean } & ({ campaignId: string; record?: undefined } | { record: { kind: CampaignLinkKind | "event"; id: string }; campaignId?: undefined })) {
  const t = useTranslations("LinkedRecords"), request = useRequest(), base = `/api/workspaces/${tenantId}`;
  const phone = useMediaQuery("(max-width: 1023.98px)"), kindId = useId();
  const [adding, setAdding] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null), [kinds, setKinds] = useState<Kind[]>([]), [kind, setKind] = useState<Kind | null>(null), [failed, setFailed] = useState(false), [refused, setRefused] = useState(false), [version, setVersion] = useState(0);
  const recordKind = record?.kind, recordId = record?.id;
  const read = campaignId ? `${base}/campaigns/${campaignId}/links` : `${base}/linked-projects/${recordKind}/${recordId}`;
  useEffect(() => {
    let current = true;
    void request<{ links?: CampaignLinkRow[]; kinds?: CampaignLinkKind[]; projects?: PickerItem[]; manage: boolean }>(read, { method: "GET" }).then((result) => {
      if (!current) return;
      // Someone who may not read projects or this record gets no card on a person, form, course or article.
      setFailed(!result.ok && !(recordKind && (result.status === 403 || result.status === 404)));
      if (!result.ok) { setRefused(true); return; }
      const data = result.data;
      setRows(data.links ? data.links.map((link) => ({ kind: link.kind, id: link.targetId, label: link.label, ...(link.deleted ? { deleted: true as const } : {}), ...(link.partner ? { partner: link.partner } : {}) })) : (data.projects ?? []).map((project) => ({ kind: "project" as const, id: project.id, label: project.label })));
      setKinds(data.manage ? data.kinds ?? ["project"] : []);
    });
    return () => { current = false; };
  }, [request, read, version, recordKind]);

  /** Linking is always a change to the project's links, from either side. */
  const change = useCallback(async (row: Row, linked: boolean) => {
    const project = campaignId ?? row.id, target = campaignId ? { kind: row.kind, targetId: row.id } : { kind: recordKind, targetId: recordId };
    const result = recordKind === "event" ? await request(`${base}/campaigns/${project}/events`, { method: "PUT", body: { eventId: recordId, linked } })
      : await request(`${base}/campaigns/${project}/links`, { method: "PUT", body: { ...target, linked, ...(linked && row.partner && campaignId ? { partner: true } : {}) } });
    setVersion((current) => current + 1);
    return result.ok ? null : result.error;
  }, [base, campaignId, recordKind, recordId, request]);
  async function remove(row: Row) {
    const error = await change(row, false);
    if (error) notify.error(error);
    else notify.success(t("removed"), { duration: 8000, action: { label: t("undo"), onClick: () => void change(row, true).then((failure) => { if (failure) notify.error(failure); }) } });
  }

  /** A partner is a label on a person of this project, set from the project's own side. */
  async function markPartner(row: Row) {
    const result = await request(`${base}/campaigns/${campaignId}/links`, { method: "PUT", body: { kind: "person", targetId: row.id, linked: true, partner: !row.partner } });
    if (!result.ok) notify.error(result.error);
    setVersion((current) => current + 1);
  }

  if (failed) return <p className="text-sm text-muted-foreground" role="alert">{t("loadFailed")}</p>;
  if (!rows) return holdSpace && !refused ? <div aria-busy="true" data-linked-loading="" className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div> : null;
  const chosen = kind && kinds.includes(kind) ? kind : kinds[0] ?? null;
  const picker = chosen && <div className="flex flex-col gap-3">
    {kinds.length > 1 && <div className="flex flex-col gap-1.5">
      <label htmlFor={kindId} className="text-sm font-medium">{t("choose")}</label>
      <NativeSelect id={kindId} value={chosen} onChange={(event) => setKind(event.target.value as Kind)} className="min-h-11 w-full">
        {kinds.map((value) => <NativeSelectOption key={value} value={value}>{t(`kinds.${value}`)}</NativeSelectOption>)}
      </NativeSelect>
    </div>}
    <RecordPicker key={chosen} inline onDone={() => setAdding(false)} title={t("searchTitle")} placeholder={t("search")} emptyLabel={t("noMatches")} noneLabel={rows.some((row) => row.kind === chosen) ? t("noneLeft") : t(`none.${chosen}`)}
      endpoint={campaignId ? `${read}?kind=${chosen}` : `${read}?candidates=1`} toItem={(row) => ({ id: String(row.id), label: String(row.label) })}
      exclude={rows.filter((row) => row.kind === chosen).map((row) => row.id)} onSelect={(item) => change({ kind: chosen, id: item.id, label: item.label }, true)} />
  </div>;
  // Records that words can be taken from offer drafts; a course says where its lessons came from.
  const source = campaignId ? { source: "project" as const, sourceId: campaignId }
    : record && (record.kind === "article" || record.kind === "event" || record.kind === "doc") ? { source: record.kind, sourceId: record.id } : null;
  const Frame = bare ? "div" : Card, Head = bare ? "div" : CardHeader, Body = bare ? "div" : CardContent;
  return <><Frame className={bare ? "grid gap-3" : "gap-3"} data-linked-records="">
    <Head className={cn("flex flex-row flex-wrap items-center gap-2", bare ? "justify-end" : "justify-between")}>
      {!bare && <CardTitle className="flex items-center gap-2 text-sm"><Link2 className="size-4 text-muted-foreground" aria-hidden="true" />{t("title")}</CardTitle>}
      {chosen && <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" aria-label={t("addTitle")} onClick={() => setAdding(true)}><Plus aria-hidden="true" />{t("add")}</Button>}
      {chosen && (phone ? <PhoneDrawer open={adding} onOpenChange={setAdding} title={t("addTitle")} data-linked-add="">
        <div className="px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{picker}</div>
      </PhoneDrawer> : <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent data-linked-add="" aria-describedby={undefined} className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>{t("addTitle")}</DialogTitle></DialogHeader>{picker}
        </DialogContent>
      </Dialog>)}
    </Head>
    <Body>
      {rows.length === 0 ? (recordKind === "course"
        ? <EmptyState icon={FolderKanban} title={t("noProjects")} size="compact" action={<Button asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/new`}><Plus aria-hidden="true" />{t("newProject")}</Link></Button>} />
        : <EmptyState icon={Link2} title={t("empty")} size="compact" />) : <ul className="divide-y">{rows.map((row) => { const Icon = icons[row.kind]; return <li key={`${row.kind}:${row.id}`} data-linked-row={row.kind}>
        <Item size="sm" className="min-h-14 flex-nowrap rounded-none border-0 px-0">
          <ItemMedia className="bg-muted text-accent-sage size-10 !translate-y-0 !self-center rounded-xl [[data-unified-phone]_&]:max-lg:size-9 [[data-unified-phone]_&]:max-lg:bg-[color-mix(in_srgb,var(--accent-blue)_16%,transparent)] [[data-unified-phone]_&]:max-lg:text-accent-blue"><Icon aria-hidden="true" className="size-[19px]" /></ItemMedia>
          <ItemContent className="min-w-0 gap-0.5">
            <ItemTitle className="w-full">{row.deleted ? <span className="truncate text-muted-foreground" data-file-deleted="">{t("fileDeleted")}</span>
              : <Link href={`/workspaces/${tenantId}/${paths[row.kind](row.id)}`} prefetch={false} className="-my-2 flex min-h-11 min-w-0 items-center underline-offset-4 hover:underline"><span className="truncate">{row.label}</span></Link>}</ItemTitle>
            <ItemDescription className="text-xs">{row.partner ? t("partner") : t(`kinds.${row.kind}`)}</ItemDescription>
          </ItemContent>
          {kinds.includes(row.kind) && <ItemActions className="shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("actions", { name: row.deleted ? t("fileDeleted") : row.label })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44" sheetTitle={row.deleted ? t("fileDeleted") : row.label}>{campaignId && row.kind === "person" && <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void markPartner(row)}><HeartHandshake aria-hidden="true" />{t(row.partner ? "unmarkPartner" : "markPartner")}</DropdownMenuItem>}<DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void remove(row)}><Unlink aria-hidden="true" />{t("remove")}</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </ItemActions>}
        </Item>
      </li>; })}</ul>}
    </Body>
  </Frame>
    {drafts && source && <SourceDrafts tenantId={tenantId} {...source} card={!!campaignId} />}
    {recordKind === "course" && recordId && <DraftOrigin tenantId={tenantId} target="lesson" targetId={recordId} />}
  </>;
}
