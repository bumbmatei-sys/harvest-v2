/** Harvest-owned: "Add" from the approved drawing: six coloured tiles and More (the other parts). Event and Article come from the ministry's own, "New …" first. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, FileText, ImageIcon, LayoutGrid, Link2, Plus, Type } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { blockIcons } from "@/components/newsletter/block-canvas";
import { QuickEvent } from "@/components/quick-create/quick-event";
import { useRequest } from "@/hooks/use-request";
import { blockTypes, newBlock, type BlockType, type EmailBlock } from "@/lib/email/blocks";
import { blogPath } from "@/lib/blog";
import { cn } from "@/lib/utils";

const tiles = [
  { key: "text", icon: Type, tone: "blue" }, { key: "picture", icon: ImageIcon, tone: "green" }, { key: "button", icon: Link2, tone: "violet" },
  { key: "event", icon: CalendarDays, tone: "rose" }, { key: "article", icon: FileText, tone: "orange" }, { key: "more", icon: LayoutGrid, tone: "teal" },
] as const;
type View = "tiles" | "more" | "event" | "article";
const inMore: readonly BlockType[] = blockTypes.filter((type) => type !== "text" && type !== "image");

export function AddParts({ origin, tenantId, copy, onAdd }: { origin: string; tenantId: string; copy: () => Record<string, string>; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), types = useTranslations("NewsletterCampaigns.blocks");
  const [view, setView] = useState<View>("tiles");
  function tile(key: (typeof tiles)[number]["key"]) {
    if (key === "more" || key === "event" || key === "article") return setView(key);
    if (key === "button") return onAdd({ ...newBlock("hero", {}), buttonLabel: copy().button ?? "" } as EmailBlock);
    onAdd(newBlock(key === "picture" ? "image" : "text", copy()));
  }
  if (view === "more") return <ul className="flex flex-col" data-add-more="">{inMore.map((type) => { const Icon = blockIcons[type];
    return <li key={type}><button type="button" className={phoneSheetOption} onClick={() => onAdd(newBlock(type, copy()))}><Icon aria-hidden="true" />{types(type)}</button></li>; })}</ul>;
  if (view === "event") return <EventRows tenantId={tenantId} copy={copy} onAdd={onAdd} />;
  if (view === "article") return <ArticleRows origin={origin} tenantId={tenantId} onAdd={onAdd} />;
  return <ul className="grid grid-cols-3 gap-2" data-add-tiles="">{tiles.map((item) => <li key={item.key}>
    <button type="button" onClick={() => tile(item.key)} data-add={item.key} className="flex min-h-23 w-full flex-col items-center justify-center gap-2 rounded-[18px] bg-[var(--hv-field)] text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <AppTile app={{ icon: item.icon, tone: item.tone }} className="size-9" />{t(item.key)}</button></li>)}</ul>;
}

const row = cn(phoneSheetOption, "justify-between text-start");

function EventRows({ tenantId, copy, onAdd }: { tenantId: string; copy: () => Record<string, string>; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), request = useRequest();
  const [events, setEvents] = useState<{ id: string; title: string; startsAt: string; location?: string | null }[] | null>(null), [making, setMaking] = useState(false), [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    const now = new Date(), query = new URLSearchParams({ from: now.toISOString(), to: new Date(now.getTime() + 360 * 86_400_000).toISOString() });
    void request<{ id: string; title: string; startsAt: string; location?: string | null }[]>(`/api/workspaces/${tenantId}/events?${query}`, { method: "GET" })
      .then((result) => { if (live) setEvents(result.ok ? result.data : []); });
    return () => { live = false; };
  }, [request, tenantId, round]);
  const add = (event: { title: string; startsAt: string; location?: string | null }) => {
    const at = new Date(event.startsAt);
    onAdd({ ...newBlock("event", copy()), title: event.title.slice(0, 160), date: new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(at),
      time: new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(at), location: (event.location ?? "").slice(0, 160) } as EmailBlock);
  };
  return <div className="flex flex-col" data-add-events="">
    <button type="button" className={phoneSheetOption} data-create-new="" onClick={() => setMaking(true)}><Plus aria-hidden="true" />{t("newEvent")}</button>
    {events?.map((event) => <button key={event.id} type="button" className={row} onClick={() => add(event)}><span className="min-w-0 truncate">{event.title}</span><ChevronRight aria-hidden="true" /></button>)}
    {making && <QuickEvent tenantId={tenantId} canLinkProject={false} onClose={() => { setMaking(false); setRound((value) => value + 1); }} />}
  </div>;
}

function ArticleRows({ origin, tenantId, onAdd }: { origin: string; tenantId: string; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), request = useRequest();
  const [blog, setBlog] = useState<{ handle: string; posts: { id: string; title: string; slug: string; status: string }[] } | null>(null);
  useEffect(() => {
    let live = true;
    void request<{ settings: { handle: string }; posts: { id: string; title: string; slug: string; status: string }[] }>(`/api/workspaces/${tenantId}/blog`, { method: "GET" })
      .then((result) => { if (live && result.ok) setBlog({ handle: result.data.settings.handle, posts: result.data.posts.filter((post) => post.status === "published") }); });
    return () => { live = false; };
  }, [request, tenantId]);
  const add = (post: { title: string; slug: string }) => onAdd({ ...newBlock("hero", {}), heading: post.title.slice(0, 160), buttonLabel: t("readMore"),
    // Only a secure address may go into an email.
    buttonUrl: origin.startsWith("https:") && blog ? `${origin}${blogPath(blog.handle, post.slug)}` : "" } as EmailBlock);
  return <div className="flex flex-col" data-add-articles="">
    <Link className={phoneSheetOption} data-create-new="" href={`/workspaces/${tenantId}/blog`} target="_blank" rel="noopener"><Plus aria-hidden="true" />{t("newArticle")}</Link>
    {blog?.posts.map((post) => <button key={post.id} type="button" className={row} onClick={() => add(post)}><span className="min-w-0 truncate">{post.title}</span><ChevronRight aria-hidden="true" /></button>)}
  </div>;
}
