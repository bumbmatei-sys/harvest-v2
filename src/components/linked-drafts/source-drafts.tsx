/** Drafts made from a record (U07). Harvest composition of the shared Card, Item rows, DropdownMenu, PhoneDrawer (Dialog from 1024px) and NativeSelect. */
"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, ClipboardList, FilePenLine, Mail, Newspaper, NotebookPen, Plus, Share2 } from "lucide-react";
import { ForumIcon } from "@/lib/phone-icons";
import { SourceChanged } from "@/components/linked-drafts/source-changed";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { discussionQuery, type DraftSource, type DraftTarget, type MadeDraft } from "@/lib/linked-drafts";
import { notify } from "@/lib/toast";

type Data = { placeHidden: boolean; drafts: MadeDraft[]; targets: DraftTarget[]; courses: { id: string; title: string }[]; communities: { slug: string; name: string }[] };
const icons = { social: Share2, newsletter: Mail, lesson: BookOpen, article: Newspaper, workbook: NotebookPen, report: ClipboardList } as const;

/** Make a social, newsletter or lesson draft from this record, and see which drafts came from it. Nothing is sent or published. */
export function SourceDrafts({ tenantId, source, sourceId, card = false }: { tenantId: string; source: DraftSource; sourceId: string; /** On a page of cards; inside an editor's card it is a flat section. */ card?: boolean }) {
  const t = useTranslations("LinkedDrafts"), locale = useLocale(), request = useRequest(), router = useRouter(), courseField = useId();
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const [data, setData] = useState<Data | null>(null), ids = useRef<Record<string, string>>({}), [round, setRound] = useState(0), [busy, setBusy] = useState(false), [lesson, setLesson] = useState(false), [course, setCourse] = useState("");
  const endpoint = `/api/workspaces/${tenantId}/linked-drafts`;
  useEffect(() => {
    let live = true;
    // Someone who may make nothing here, or may not read the record, gets no card.
    void request<Data>(`${endpoint}?source=${source}&sourceId=${sourceId}`, { method: "GET" }).then((result) => { if (live && result.ok) setData(result.data); });
    return () => { live = false; };
  }, [request, endpoint, source, sourceId, round]);
  if (!data) return null;
  async function make(target: DraftTarget) {
    setBusy(true);
    // A second tap asks for the same draft again, not for another one.
    const key = `${target}:${target === "lesson" ? course : ""}`, requestId = ids.current[key] ??= crypto.randomUUID();
    const result = await request<{ href: string }>(endpoint, { method: "POST", body: { source, sourceId, target, requestId, ...(target === "lesson" && course ? { courseId: course } : {}) } });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return; }
    delete ids.current[key];
    setLesson(false);
    router.push(result.data.href);
  }
  const pick = <div className="grid gap-4">
    <Field><FieldLabel htmlFor={courseField}>{t("course")}</FieldLabel>
      <NativeSelect id={courseField} value={course} onChange={(event) => setCourse(event.target.value)} className="min-h-11 w-full">
        <NativeSelectOption value="">{t("newCourse")}</NativeSelectOption>
        {data.courses.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.title}</NativeSelectOption>)}
      </NativeSelect></Field>
    <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void make("lesson")}>{t("create")}</Button>
  </div>;
  const Frame = card ? Card : "section", Head = card ? CardHeader : "div", Body = card ? CardContent : "div";
  return <Frame className={card ? "gap-3" : "grid gap-3 border-t pt-4"} data-source-drafts="">
    <Head className="flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle className="flex items-center gap-2 text-sm"><FilePenLine className="size-4 text-muted-foreground" aria-hidden="true" />{t("title")}</CardTitle>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" variant="outline" className="min-h-11 lg:min-h-9" disabled={busy}><Plus aria-hidden="true" />{t("make")}</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52 lg:w-72" sheetTitle={t("make")}>
          {data.targets.map((target) => { const Icon = icons[target]; return <DropdownMenuItem key={target} className="min-h-11 lg:min-h-8"
            onSelect={() => { if (target === "lesson") setLesson(true); else void make(target); }}><Icon aria-hidden="true" />{t(`targets.${target}`)}</DropdownMenuItem>; })}
          {data.communities.map((community) => <DropdownMenuItem key={community.slug} asChild className="min-h-11 lg:min-h-8">
            <Link href={`/communities/${community.slug}/forum?from=${discussionQuery(source, sourceId)}`} prefetch={false}><ForumIcon aria-hidden="true" />
              <span className="min-w-0 break-words">{data.communities.length > 1 ? t("discussionIn", { community: community.name }) : t("targets.discussion")}</span></Link></DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
      {phone ? <PhoneDrawer fit open={lesson} onOpenChange={setLesson} title={t("targets.lesson")}>
        <div className="px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{pick}</div>
      </PhoneDrawer> : <Dialog open={lesson} onOpenChange={setLesson}>
        <DialogContent aria-describedby={undefined} className="max-w-sm"><DialogHeader><DialogTitle>{t("targets.lesson")}</DialogTitle></DialogHeader>{pick}</DialogContent>
      </Dialog>}
    </Head>
    {data.placeHidden && <Body><p className="text-sm text-muted-foreground" data-place-hidden="">{t("placeHidden")}</p></Body>}
    {data.drafts.length > 0 && <Body><ul className="divide-y">{data.drafts.map((draft) => { const Icon = icons[draft.target]; return <li key={draft.id} data-draft-row={draft.target}>
      <Item size="sm" className="min-h-14 flex-nowrap rounded-none border-0 px-0">
        <Link href={draft.href} prefetch={false} className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
          <ItemMedia className="size-10 !translate-y-0 !self-center rounded-xl bg-muted"><Icon aria-hidden="true" className="size-[19px]" /></ItemMedia>
          <ItemContent className="min-w-0 gap-0.5"><ItemTitle>{t(`targets.${draft.target}`)}</ItemTitle>
            <ItemDescription className="text-xs">{new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(draft.createdAt))}</ItemDescription></ItemContent>
        </Link>
        {draft.changed && <ItemActions className="shrink-0"><SourceChanged tenantId={tenantId} linkId={draft.id} onClose={() => setRound((value) => value + 1)} /></ItemActions>}
      </Item></li>; })}</ul></Body>}
  </Frame>;
}
