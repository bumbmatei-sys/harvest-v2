/** Harvest-owned: "Add" from the approved drawing: six coloured tiles and More (the other parts). Event and Article come from the ministry's own, "New …" first. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, FileText, ImageIcon, LayoutGrid, Link2, Plus, Type } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Button } from "@/components/ui/button";
import { phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { blockIcons } from "@/components/newsletter/block-canvas";
import { QuickEvent } from "@/components/quick-create/quick-event";
import { useRequest } from "@/hooks/use-request";
import { newBlock, newId, type BlockType, type EmailBlock } from "@/lib/email/blocks";
import { blogPath } from "@/lib/blog";
import { cn } from "@/lib/utils";

const tiles = [
  { key: "text", icon: Type, tone: "blue" }, { key: "picture", icon: ImageIcon, tone: "green" }, { key: "button", icon: Link2, tone: "violet" },
  { key: "event", icon: CalendarDays, tone: "rose" }, { key: "article", icon: FileText, tone: "orange" }, { key: "more", icon: LayoutGrid, tone: "teal" },
] as const;
export type AddView = "tiles" | "more" | "event" | "article";
// The drawn parts first. The older kinds stay readable in drafts that have them, but are not offered again; the header and the closing come with every email.
const inMore: readonly BlockType[] = ["hero", "signoff", "title", "events", "facts", "verse", "articles", "giving", "photos", "quote", "prayer", "social", "video"];

export function AddParts({ view, onView: setView, origin, tenantId, copy, onAdd }: { view: AddView; onView: (view: AddView) => void; origin: string; tenantId: string; copy: () => Record<string, string>; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), types = useTranslations("NewsletterCampaigns.blocks");
  function tile(key: (typeof tiles)[number]["key"]) {
    if (key === "more" || key === "event" || key === "article") return setView(key);
    if (key === "button") return onAdd(newBlock("button", {}));
    onAdd(newBlock(key === "picture" ? "image" : "text", copy()));
  }
  if (view === "more") return <ul className="flex flex-col" data-add-more="">{inMore.map((type) => { const Icon = blockIcons[type];
    return <li key={type}><button type="button" className={phoneSheetOption} onClick={() => onAdd(newBlock(type, copy()))}><Icon aria-hidden="true" />{types(type)}</button></li>; })}</ul>;
  if (view === "event") return <EventRows tenantId={tenantId} onAdd={onAdd} />;
  if (view === "article") return <ArticleRows origin={origin} tenantId={tenantId} onAdd={onAdd} />;
  return <ul className="grid grid-cols-3 gap-2" data-add-tiles="">{tiles.map((item) => <li key={item.key}>
    <button type="button" onClick={() => tile(item.key)} data-add={item.key} className="flex min-h-23 w-full flex-col items-center justify-center gap-2 rounded-[18px] bg-[var(--hv-field)] text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <AppTile app={{ icon: item.icon, tone: item.tone }} className="size-9" />{t(item.key)}</button></li>)}</ul>;
}

const row = cn(phoneSheetOption, "justify-between text-start");

type EventChoice = { id: string; title: string; startsAt: string; timeZone: string; location?: string | null };

/** A list that could not be read says so; it is never shown as empty. */
function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("NewsletterCampaigns.add");
  return <div className="flex min-h-14 items-center justify-between gap-3 text-sm" role="alert" data-load-failed=""><span>{t("loadFailed")}</span><Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>{t("retry")}</Button></div>;
}

function EventRows({ tenantId, onAdd }: { tenantId: string; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), request = useRequest();
  const [events, setEvents] = useState<EventChoice[] | "failed" | null>(null), [making, setMaking] = useState(false), [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    // The server reads at most this far ahead.
    const now = new Date(), query = new URLSearchParams({ from: now.toISOString(), to: new Date(now.getTime() + 90 * 86_400_000).toISOString() });
    void request<EventChoice[]>(`/api/workspaces/${tenantId}/events?${query}`, { method: "GET" })
      .then((result) => { if (live) setEvents(result.ok ? result.data : "failed"); });
    return () => { live = false; };
  }, [request, tenantId, round]);
  const add = (event: EventChoice) => {
    // The day and time of the event where it happens, not where the email is written.
    const at = new Date(event.startsAt), timeZone = event.timeZone;
    const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(at);
    onAdd({ id: newId(), type: "events", items: [{ front: "date", day: `${part({ weekday: "short" })} ${part({ day: "numeric" })}`, title: event.title.slice(0, 160),
      detail: [part({ hour: "numeric", minute: "2-digit" }), event.location ?? ""].filter(Boolean).join(", ").slice(0, 200), url: "" }] });
  };
  return <div className="flex flex-col" data-add-events="">
    <button type="button" className={phoneSheetOption} data-create-new="" onClick={() => setMaking(true)}><Plus aria-hidden="true" />{t("newEvent")}</button>
    {events === "failed" ? <LoadFailed onRetry={() => { setEvents(null); setRound((value) => value + 1); }} />
      : events?.map((event) => <button key={event.id} type="button" className={row} data-event-choice="" onClick={() => add(event)}><span className="min-w-0 truncate">{event.title}</span><ChevronRight aria-hidden="true" /></button>)}
    {making && <QuickEvent tenantId={tenantId} canLinkProject={false} onClose={() => { setMaking(false); setRound((value) => value + 1); }} />}
  </div>;
}

type Blog = { handle: string; posts: { id: string; title: string; slug: string; status: string }[] };

function ArticleRows({ origin, tenantId, onAdd }: { origin: string; tenantId: string; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), request = useRequest();
  const [blog, setBlog] = useState<Blog | "failed" | null>(null), [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    void request<{ settings: { handle: string }; posts: Blog["posts"] }>(`/api/workspaces/${tenantId}/blog`, { method: "GET" })
      .then((result) => { if (live) setBlog(result.ok ? { handle: result.data.settings.handle, posts: result.data.posts.filter((post) => post.status === "published") } : "failed"); });
    return () => { live = false; };
  }, [request, tenantId, round]);
  const add = (post: { title: string; slug: string }) => onAdd({ id: newId(), type: "articles", items: [{ front: "picture", title: post.title.slice(0, 160), detail: t("readMore"), art: "thumb-growth",
    // Only a secure address may go into an email.
    url: origin.startsWith("https:") && blog && blog !== "failed" ? `${origin}${blogPath(blog.handle, post.slug)}` : "" }] });
  return <div className="flex flex-col" data-add-articles="">
    <Link className={phoneSheetOption} data-create-new="" href={`/workspaces/${tenantId}/blog`} target="_blank" rel="noopener"><Plus aria-hidden="true" />{t("newArticle")}</Link>
    {blog === "failed" ? <LoadFailed onRetry={() => { setBlog(null); setRound((value) => value + 1); }} />
      : blog?.posts.map((post) => <button key={post.id} type="button" className={row} onClick={() => add(post)}><span className="min-w-0 truncate">{post.title}</span><ChevronRight aria-hidden="true" /></button>)}
  </div>;
}
