/** Harvest-owned composition, no kit code of its own: the shared Card, Item rows, RecordPicker, NativeSelect, DropdownMenu and EmptyState. */
"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, Ellipsis, FileText, FolderKanban, Link2, Newspaper, Paperclip, Plus, TextCursorInput, Unlink, UserRound } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { CampaignLinkKind, CampaignLinkRow } from "@/server/campaign-links";

type Kind = CampaignLinkKind | "project";
type Row = { kind: Kind; id: string; label: string };
const icons = { course: BookOpen, file: Paperclip, doc: FileText, article: Newspaper, form: TextCursorInput, person: UserRound, project: FolderKanban } as const;
const paths: Record<Kind, (id: string) => string> = {
  course: () => "courses", file: () => "files", doc: (id) => `docs/${id}`, article: (id) => `blog/${id}`, form: (id) => `crm/forms/${id}`, person: (id) => `crm/people/${id}`, project: (id) => `campaigns/${id}`,
};

/**
 * The "Linked" section of a project (courses, files, documents, articles, forms, people) and of a person (their projects). It shows only what the
 * server lets this person see, offers Add only to who may link, and Remove can be undone. Removing never touches the record itself.
 */
export function LinkedRecords({ tenantId, campaignId, contactId }: { tenantId: string } & ({ campaignId: string; contactId?: undefined } | { contactId: string; campaignId?: undefined })) {
  const t = useTranslations("LinkedRecords"), request = useRequest(), base = `/api/workspaces/${tenantId}`;
  const [rows, setRows] = useState<Row[] | null>(null), [kinds, setKinds] = useState<Kind[]>([]), [kind, setKind] = useState<Kind | null>(null), [failed, setFailed] = useState(false), [version, setVersion] = useState(0);
  const read = campaignId ? `${base}/campaigns/${campaignId}/links` : `${base}/contacts/${contactId}/projects`;
  useEffect(() => {
    let current = true;
    void request<{ links?: CampaignLinkRow[]; kinds?: CampaignLinkKind[]; projects?: PickerItem[]; manage: boolean }>(read, { method: "GET" }).then((result) => {
      if (!current) return;
      setFailed(!result.ok);
      if (!result.ok) return;
      const data = result.data;
      setRows(data.links ? data.links.map((link) => ({ kind: link.kind, id: link.targetId, label: link.label })) : (data.projects ?? []).map((project) => ({ kind: "project" as const, id: project.id, label: project.label })));
      setKinds(data.manage ? data.kinds ?? ["project"] : []);
    });
    return () => { current = false; };
  }, [request, read, version]);

  /** Linking is always a change to the project's links, from either side. */
  const change = useCallback(async (row: Row, linked: boolean) => {
    const project = campaignId ?? row.id, target = campaignId ? { kind: row.kind, targetId: row.id } : { kind: "person" as const, targetId: contactId };
    const result = await request(`${base}/campaigns/${project}/links`, { method: "PUT", body: { ...target, linked } });
    setVersion((current) => current + 1);
    return result.ok ? null : result.error;
  }, [base, campaignId, contactId, request]);
  async function remove(row: Row) {
    const error = await change(row, false);
    if (error) notify.error(error);
    else notify.success(t("removed"), { duration: 8000, action: { label: t("undo"), onClick: () => void change(row, true).then((failure) => { if (failure) notify.error(failure); }) } });
  }

  if (failed) return <p className="text-sm text-muted-foreground" role="alert">{t("loadFailed")}</p>;
  if (!rows) return null;
  const chosen = kind && kinds.includes(kind) ? kind : kinds[0] ?? null;
  return <Card className="gap-3" data-linked-records="">
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle className="flex items-center gap-2 text-sm"><Link2 className="size-4 text-muted-foreground" aria-hidden="true" />{t("title")}</CardTitle>
      {chosen && <div className="flex items-center gap-2">
        {kinds.length > 1 && <NativeSelect aria-label={t("choose")} value={chosen} onChange={(event) => setKind(event.target.value as Kind)} className="min-h-11 lg:min-h-9">
          {kinds.map((value) => <NativeSelectOption key={value} value={value}>{t(`kinds.${value}`)}</NativeSelectOption>)}
        </NativeSelect>}
        <RecordPicker key={chosen} align="end" title={t("searchTitle")} placeholder={t("search")} emptyLabel={t("noMatches")}
          endpoint={campaignId ? `${read}?kind=${chosen}` : `${read}?candidates=1`} toItem={(row) => ({ id: String(row.id), label: String(row.label) })}
          exclude={rows.filter((row) => row.kind === chosen).map((row) => row.id)} onSelect={(item) => change({ kind: chosen, id: item.id, label: item.label }, true)}
          trigger={<Button type="button" variant="outline" className="min-h-11 lg:min-h-9"><Plus aria-hidden="true" />{t("add")}</Button>} />
      </div>}
    </CardHeader>
    <CardContent>
      {rows.length === 0 ? <EmptyState icon={Link2} title={t("empty")} size="compact" /> : <ul className="divide-y">{rows.map((row) => { const Icon = icons[row.kind]; return <li key={`${row.kind}:${row.id}`} data-linked-row={row.kind}>
        <Item size="sm" className="min-h-14 flex-nowrap rounded-none border-0 px-0">
          <ItemMedia><Icon aria-hidden="true" className="size-4 text-muted-foreground" /></ItemMedia>
          <ItemContent className="min-w-0 gap-0.5">
            <ItemTitle className="w-full"><Link href={`/workspaces/${tenantId}/${paths[row.kind](row.id)}`} prefetch={false} className="-my-2 flex min-h-11 min-w-0 items-center truncate underline-offset-4 hover:underline">{row.label}</Link></ItemTitle>
            <ItemDescription className="text-xs">{t(`kinds.${row.kind}`)}</ItemDescription>
          </ItemContent>
          {kinds.includes(row.kind) && <ItemActions className="shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("actions", { name: row.label })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44"><DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void remove(row)}><Unlink aria-hidden="true" />{t("remove")}</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </ItemActions>}
        </Item>
      </li>; })}</ul>}
    </CardContent>
  </Card>;
}
