"use client";
/** Products on the community phone screens (founder mockup): art, cards, rows, the Products tab and the product and manage sheets. Courses and downloads only. */
import { MemberFileViewer } from "@/components/files/member-file-viewer";
import { SaveOffline, useSavedCopy } from "@/components/files/saved-copy";
import { plainName } from "@/lib/my-resources";
import { Switch } from "@/components/ui/switch";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ic, Section, type IconName } from "./ui";
import { SheetButton, useCommunityPhone, type SheetName } from "./phone-chrome";
import { EmptyState } from "@/components/empty-state";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { publicCoverSrc, publicPath } from "@/lib/catalog";
import { communityPhone } from "@/lib/theme-registry";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ShelfItem } from "@/server/community-shelf";

export const kindIcon: Record<ShelfItem["kind"], IconName> = { course: "course", download: "download" };
const pick = (id: string) => [...id].reduce((sum, char) => (sum + char.charCodeAt(0)) % 6, 0);

/** The product's cover picture, or one of the mockup's soft tones with its type icon. */
export function ProductArt({ item, size }: { item: Pick<ShelfItem, "id" | "slug" | "kind" | "hasCover">; size?: "big" | "mini" }) {
  const tone = pick(item.id);
  return <div className={cn("cp-art", size && `cp-${size}`)} style={{ "--t-bg": communityPhone.tones[tone], "--t-dbg": communityPhone.tonesNight[tone] } as React.CSSProperties} data-art-tone={tone}>
    <CatalogCover src={item.hasCover ? publicCoverSrc(item.slug) : null} kind={item.kind} seed={item.slug} className="size-full" />
    <span className="cp-artIcon"><Ic name={kindIcon[item.kind]} /></span>
  </div>;
}

/** The meta line: the lesson counts are shared only with enrolled members (the shelf's own rule); everyone else sees the item's summary. */
export function useProductText() {
  const t = useTranslations("CommunityPhone.overview"), price = useTranslations("CardPrice");
  return {
    kind: (item: ShelfItem) => t(item.kind),
    meta: (item: ShelfItem) => item.kind === "course"
      ? (item.enrolled && (item.lessonCount ?? 0) > 0 ? ((item.completedCount ?? 0) > 0 ? t("lessonsDone", { done: item.completedCount ?? 0, total: item.lessonCount ?? 0 }) : t("lessons", { count: item.lessonCount ?? 0 })) : item.summary)
      : item.summary || t("fileGuide"),
    included: t("included"),
    closed: price("closed"),
    progress: (item: ShelfItem) => t("progressLabel", { title: item.title }),
  };
}
export function Price({ item }: { item: ShelfItem }) {
  const text = useProductText();
  // Someone who already has a priced item is told nothing about its price: "Not open yet" is about getting it.
  if (item.paid && item.enrolled) return null;
  return item.paid ? <span className="cp-price">{text.closed}</span> : <span className="cp-included">{text.included}</span>;
}
const progressOf = (item: ShelfItem) => item.kind === "course" && item.lessonCount ? Math.round(((item.completedCount ?? 0) / item.lessonCount) * 100) : null;

export function ProductCard({ item }: { item: ShelfItem }) {
  const text = useProductText(), progress = progressOf(item);
  return <SheetButton sheet={`product:${item.id}`} className="cp-btn cp-productCard" data-product-card="" aria-label={item.title}>
    <ProductArt item={item} />
    <span className="cp-inner" style={{ display: "block" }}>
      <span className="cp-between"><span className="cp-eyebrow">{text.kind(item)}</span><Price item={item} /></span>
      <span className="cp-h3" style={{ display: "block" }}>{item.title}</span>
      <small className="cp-small">{text.meta(item)}</small>
      {progress !== null && <span className="cp-progress" style={{ display: "block" }} role="progressbar" aria-label={text.progress(item)} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ display: "block", width: `${progress}%`, height: "100%", background: "var(--cp-fill)", borderRadius: 5 }} /></span>}
    </span>
  </SheetButton>;
}

/** The Products tab: heading with Manage for hosts, search, type chips, the rows and Attach products. */
export function ProductsScreen({ name }: { name: string }) {
  const t = useTranslations("CommunityPhone.products"), text = useProductText(), phone = useCommunityPhone();
  const [query, setQuery] = React.useState(""), [kind, setKind] = React.useState<"all" | ShelfItem["kind"]>("all");
  if (!phone) return null;
  const rows = phone.products.filter((item) => (kind === "all" || item.kind === kind) && item.title.toLowerCase().includes(query.toLowerCase()));
  // With nothing attached at all there is nothing to search or filter: the drawing, and the way to attach for those who may.
  const none = phone.products.length === 0;
  return <div className="cp cp-main" data-community-products="">
    <div className="cp-between"><h1 className="cp-h1">{t("title")}</h1>{phone.manage && <SheetButton sheet="manage" className="cp-btn cp-secondary"><Ic name="edit" />{t("manage")}</SheetButton>}</div>
    <p className="cp-p cp-sub">{t("subtitle", { name })}</p>
    {none ? <EmptyState illustration="emptyProducts" title={t("empty")} action={phone.manage ? <SheetButton sheet="manage" className="cp-btn cp-primary cp-full" style={{ borderRadius: 999 }}><Ic name="plus" />{t("attach")}</SheetButton> : undefined} /> : <>
    <div className="cp-search"><Ic name="search" /><input className="cp-field" type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    <div className="cp-scroll" role="group" aria-label={t("types")}>{(["all", "course", "download"] as const).map((value) =>
      <button key={value} type="button" className={cn("cp-btn cp-chip", kind === value && "cp-active")} aria-pressed={kind === value} onClick={() => setKind(value)}>{t(`kinds.${value}`)}</button>)}</div>
    {rows.length ? <div className="cp-card">{rows.map((item) => <SheetButton key={item.id} sheet={`product:${item.id}`} className="cp-btn cp-productRow" aria-label={item.title}>
      <ProductArt item={item} size="mini" />
      <span className="cp-grow" style={{ display: "block" }}><span className="cp-eyebrow">{text.kind(item)}</span><span className="cp-h3" style={{ display: "block" }}>{item.title}</span>
        <small className="cp-small">{text.meta(item)}</small><Price item={item} /></span><Ic name="right" /></SheetButton>)}</div>
      : <div className="cp-card cp-empty"><Ic name="box" /><h3 className="cp-h3">{t("noMatch")}</h3><p className="cp-p">{t("noMatchBody")}</p></div>}
    {phone.manage && <SheetButton sheet="manage" className="cp-btn cp-secondary cp-full"><Ic name="plus" />{t("attach")}</SheetButton>}
    </>}
  </div>;
}

type Content = { lessons?: { id: string; title: string; durationMinutes?: number | null }[]; files?: { id: string; name: string }[]; completed?: string[] };

/** A product's file: its row opens the shared reader, and the icon beside it keeps a copy inside Harvest. */
function ProductFile({ slug, file, onOpen }: { slug: string; file: { id: string; name: string }; onOpen: () => void }) {
  const t = useTranslations("CommunityPhone.product"), state = useSavedCopy({ source: "product", slug, fileId: file.id, lessonId: null });
  return <div className="flex items-center gap-1">
    <button type="button" className="cp-item cp-btn min-w-0 flex-1" aria-label={t("openNamed", { name: file.name })} onClick={onOpen}><Ic name="right" /><span className="cp-grow"><strong>{plainName(file.name)}</strong></span></button>
    <SaveOffline state={state} name={file.name} variant="row" />
  </div>;
}

/** The product sheet: art, price, summary, the access step, and for an enrolled member the curriculum or the files. No checkout: paid items open their detail page. */
export function ProductSheet({ id, setSheet }: { id: string; setSheet: (sheet: SheetName | null) => void }) {
  const t = useTranslations("CommunityPhone.product"), text = useProductText(), phone = useCommunityPhone(), router = useRouter();
  const item = phone?.products.find((product) => product.id === id);
  const [content, setContent] = React.useState<Content | null>(null), [busy, setBusy] = React.useState(false), [error, setError] = React.useState(false);
  const [viewing, setViewing] = React.useState<{ id: string; name: string } | null>(null);
  const enrolled = Boolean(item?.enrolled), slug = item?.slug;
  React.useEffect(() => {
    if (!enrolled || !slug) return;
    const controller = new AbortController();
    fetch(`/api/catalog/${slug}/content`, { signal: controller.signal, cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((data: Content | null) => { if (!controller.signal.aborted) setContent(data); }).catch(() => {});
    return () => controller.abort();
  }, [enrolled, slug]);
  if (!item) return null;
  const page = publicPath(item.kind, item.slug), course = item.kind === "course", progress = progressOf(item), done = new Set(content?.completed ?? []);
  async function enrol() {
    setBusy(true); setError(false);
    const response = await fetch(`/api/catalog/${item!.slug}/enrolment`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { setError(true); return; }
    if (course) router.push(`${page}/learn`); else { router.refresh(); notify.success(t("added")); }
  }
  return <>
    <ProductArt item={item} size="big" />
    <div className="cp-between" style={{ marginTop: 17 }}><h3 className="cp-h2">{item.title}</h3><Price item={item} /></div>
    <small className="cp-small">{text.meta(item)}</small>
    {item.summary && <p className="cp-p">{item.summary}</p>}
    {error && <p className="cp-p" role="alert">{t("failed")}</p>}
    {item.enrolled ? (course ? <Link href={`${page}/learn`} prefetch={false} className="cp-btn cp-primary cp-full">{(item.completedCount ?? 0) > 0 ? t("continue") : t("start")}</Link> : null)
      : item.paid ? <Link href={page} prefetch={false} className="cp-btn cp-primary cp-full">{t("details")}</Link>
        : <button type="button" className="cp-btn cp-primary cp-full" disabled={busy} onClick={() => void enrol()}>{course ? t("start") : t("get")}</button>}
    {item.enrolled && course && content?.lessons && <>
      <Section title={t("curriculum")} right={<span className="cp-muted">{t("complete", { done: item.completedCount ?? 0, total: content.lessons.length })}</span>} />
      {progress !== null && <div className="cp-progress" role="progressbar" aria-label={text.progress(item)} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${progress}%` }} /></div>}
      {content.lessons.map((lesson, index) => <Link key={lesson.id} href={`${page}/learn`} prefetch={false} className="cp-item cp-btn">
        <span className={cn("cp-tick", done.has(lesson.id) && "cp-on")}>{done.has(lesson.id) ? <Ic name="check" /> : index + 1}</span>
        <span className="cp-grow"><strong>{lesson.title}</strong>{lesson.durationMinutes ? <small className="cp-small">{t("minutes", { count: lesson.durationMinutes })}</small> : null}</span><Ic name="right" /></Link>)}
    </>}
    {item.enrolled && !course && content?.files && <>
      <Section title={t("files")} />
      {content.files.map((file) => <ProductFile key={file.id} slug={item.slug} file={file} onOpen={() => setViewing(file)} />)}
      {viewing && <MemberFileViewer file={{ source: "product", slug: item.slug, fileId: viewing.id, lessonId: null, name: viewing.name, mime: null }} onClose={() => setViewing(null)} />}
    </>}
    <button type="button" className="cp-btn cp-secondary cp-full" onClick={() => setSheet(null)}>{t("done")}</button>
  </>;
}

/** The Manage sheet: a switch per published product of the ministry; Save applies the changes through the same shelf routes the editor uses. */
export function ManageSheet({ setSheet }: { setSheet: (sheet: SheetName | null) => void }) {
  const t = useTranslations("CommunityPhone.manage"), phone = useCommunityPhone(), router = useRouter();
  const options = phone?.manage ?? [];
  const [pending, setPending] = React.useState<string[]>(() => options.filter((option) => option.linked).map((option) => option.id)), [busy, setBusy] = React.useState(false);
  if (!phone?.manage) return null;
  const endpoint = `/api/workspaces/${phone.tenantId}/communities/${phone.communityId}/catalog`;
  async function save() {
    setBusy(true);
    let failed = false;
    for (const option of options) {
      const was = option.linked, now = pending.includes(option.id);
      if (was === now) continue;
      const response = await fetch(`${endpoint}/${option.id}`, now ? { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: 1000 }) } : { method: "DELETE" }).catch(() => null);
      if (!response?.ok) failed = true;
    }
    setBusy(false);
    if (failed) { notify.error(t("failed")); return; }
    notify.success(t("saved")); setSheet(null); router.refresh();
  }
  return <>
    <p className="cp-p">{t("intro", { name: phone.name })}</p>
    {options.length ? options.map((option) => {
      const on = pending.includes(option.id);
      // A label, so a tap anywhere on the row turns the switch.
      return <label key={option.id} className="cp-item cp-btn">
        <span className="cp-tile"><Ic name={kindIcon[option.kind]} /></span>
        <span className="cp-grow"><strong>{option.title}</strong><small className="cp-small">{t(`kind.${option.kind}`)}</small></span>
        <Switch checked={on} aria-label={option.title} onCheckedChange={(next) => setPending(next ? [...pending, option.id] : pending.filter((id) => id !== option.id))} /></label>;
    }) : <p className="cp-p">{t("none")}</p>}
    <button type="button" className="cp-btn cp-primary cp-full" disabled={busy} onClick={() => void save()}>{t("save", { count: pending.length })}</button>
    <button type="button" className="cp-btn cp-secondary cp-full" onClick={() => setSheet(null)}>{t("cancel")}</button>
  </>;
}

