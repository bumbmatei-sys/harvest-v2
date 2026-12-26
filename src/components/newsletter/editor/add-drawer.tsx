/** Harvest-owned: "Add a block" from the approved drawing: search and four groups, each block shown as the renderer draws it. Events and Articles come from the ministry's own, "New …" first. */
"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, List, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { QuickEvent } from "@/components/quick-create/quick-event";
import { useRequest } from "@/hooks/use-request";
import { emailColors } from "@/lib/email/email-theme-registry";
import { newBlock, newId, type BlockType, type EmailBlock } from "@/lib/email/blocks";
import { renderEmail } from "@/lib/email/render";
import { templateDocument, type TemplateId } from "@/lib/email/templates";
import { blogPath } from "@/lib/blog";
import { cn } from "@/lib/utils";
import { useAppDark } from "@/hooks/use-app-dark";

/** The blocks as the drawing groups them. `key` is what the block is called here; most are a block's own type, a few are one of its layouts. */
const groups = [
  { id: "start", keys: ["hero", "big", "verse", "video"] },
  { id: "words", keys: ["text", "title", "quote", "signoff", "notice"] },
  { id: "lists", keys: ["events", "facts", "articles", "prayer", "numbers", "steps", "team"] },
  { id: "more", keys: ["photos", "sideBySide", "beforeAfter", "giving", "button", "social", "picture"] },
] as const;
type Key = (typeof groups)[number]["keys"][number];
export type AddView = "tiles" | "event" | "article";

type Written = "sideBySide" | "beforeAfter" | "numbers" | "steps" | "notice" | "team";
const written: readonly string[] = ["sideBySide", "beforeAfter", "numbers", "steps", "notice", "team"] satisfies Written[];
/** The words of the drawn examples ("more-blocks"), for the small previews only. */
function example(kind: Written, s: (key: string) => string): EmailBlock {
  const id = "preview";
  switch (kind) {
    case "sideBySide": return { id, type: kind, title: s("garden"), text: s("gardenText"), buttonLabel: s("read"), buttonUrl: "https://example.org", imageUrl: "", alt: "", art: "wheat" };
    case "beforeAfter": return { id, type: kind, items: [{ imageUrl: "", alt: "", art: "dunes", label: s("before") }, { imageUrl: "", alt: "", art: "seedling", label: s("after") }] };
    case "numbers": return { id, type: kind, heading: s("month"), items: [{ number: s("meals"), meaning: s("mealsMeaning") }, { number: s("baptisms"), meaning: s("baptismsMeaning") }, { number: s("faces"), meaning: s("facesMeaning") }] };
    case "steps": return { id, type: kind, heading: s("kitchen"), items: [{ title: s("floor"), detail: s("floorDetail"), state: "done" }, { title: s("stove"), detail: s("stoveDetail"), state: "now" }, { title: s("supper"), detail: s("supperDetail"), state: "next" }] };
    case "notice": return { id, type: kind, icon: "clock", title: s("later"), text: s("laterText") };
    case "team": return { id, type: kind, heading: s("hello"), items: [{ name: "Daniel", role: s("pastor") }, { name: "Ana", role: s("welcome") }, { name: "Tom", role: s("cook") }] };
  }
}

/** The example each small preview shows: the words of the drawn emails. */
function sample(key: Exclude<Key, Written>): { id: TemplateId; find: (block: EmailBlock) => boolean } {
  const of = (id: TemplateId, type: BlockType) => ({ id, find: (block: EmailBlock) => block.type === type });
  switch (key) {
    case "hero": return of("weekly-update", "hero");
    case "big": return of("mission-report", "hero");
    case "video": return of("sermon-recap", "hero");
    case "picture": return { id: "welcome", find: (block) => block.type === "hero" };
    case "quote": return of("fundraising-appeal", "quote");
    case "facts": return of("event-invite", "facts");
    case "prayer": return of("mission-report", "prayer");
    case "photos": return of("mission-report", "photos");
    case "button": return of("event-invite", "hero");
    case "title": return of("weekly-update", "title");
    case "verse": return of("weekly-update", "verse");
    case "text": return of("weekly-update", "text");
    case "signoff": return of("weekly-update", "signoff");
    case "events": return of("weekly-update", "events");
    case "articles": return of("weekly-update", "articles");
    case "giving": return of("weekly-update", "giving");
    case "social": return of("weekly-update", "social");
  }
}

/** A small card shows the whole block: pictures are drawn lower, so the title under them is in view. */
const previewCss = ".em-pic,.em-pic-tall,.em-big{height:150px!important}.em-play{height:70px!important}.em-verse-box,.em-verse-box-tall{height:210px!important}.em-verse-top,.em-verse-tall{height:130px!important}.em-h1,.em-title{font-size:30px!important;line-height:34px!important}.em-in{padding:16px 18px 18px!important}.em-bleed{margin:0!important}.em-bleed img{border-radius:22px!important}";

/** One block drawn alone, as the renderer draws it, made small. */
function BlockPreview({ kind, ministryName }: { kind: Key; ministryName: string }) {
  const dark = useAppDark(), words = useTranslations("NewsletterCampaigns.add.examples");
  const html = useMemo(() => {
    const own = written.includes(kind) ? example(kind as Written, words) : null;
    const { id, find } = sample(own ? "text" : kind as Exclude<Key, Written>), doc = templateDocument(id);
    const found = doc.blocks.find(find)!;
    const block: EmailBlock = own ?? (kind === "button" ? { id: "preview", type: "button", label: (found as { buttonLabel: string }).buttonLabel, url: "https://example.org" }
      : found.type === "hero" && kind === "picture" ? { ...found, heading: "", text: "", kicker: "", buttonLabel: "" }
      : found.type === "hero" && kind !== "video" ? { ...found, buttonLabel: "", text: "" }
      : found.type === "social" ? { ...found, links: found.links.map((link) => ({ ...link, url: `https://${link.label.toLowerCase()}.com` })) }
      : found.type === "hero" ? { ...found, buttonLabel: "", text: "", kicker: "" }
      : found.type === "giving" ? { ...found, buttonUrl: "https://example.org" } : found);
    const drawn = renderEmail({ ...doc, brand: kind === "button" ? { ...doc.brand, primary: emailColors.defaultPrimary } : doc.brand, blocks: [block] }, { unsubscribe: "https://preview.example.test/unsubscribe", preview: true, ministryName });
    return `<!doctype html><meta charset="utf-8"><style>${drawn.css}body{margin:0;background:${drawn.canvas};padding:12px;box-sizing:border-box;min-height:334px;display:flex;flex-direction:column;justify-content:safe center}${previewCss}${dark ? `${drawn.night}body{background:${emailColors.darkCanvas}}` : ""}</style><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate">${drawn.parts[1]}</table>`;
  }, [kind, dark, words, ministryName]);
  return <Thumbnail html={html} />;
}

function Thumbnail({ html }: { html: string }) {
  const frame = useRef<HTMLSpanElement>(null), [scale, setScale] = useState(0.4);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new ResizeObserver(() => { if (node.clientWidth) setScale(node.clientWidth / 390); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <span ref={frame} aria-hidden="true" className="relative block aspect-[7/6] w-full overflow-hidden rounded-[14px]">
    <iframe title="" sandbox="" srcDoc={html} tabIndex={-1} loading="lazy" className="pointer-events-none absolute top-0 left-0 h-[600px] w-[390px] max-w-none origin-top-left border-0" style={{ transform: `scale(${scale})` }} />
  </span>;
}

export function AddParts({ view, onView: setView, origin, tenantId, copy, ministryName, onAdd }: { ministryName: string; view: AddView; onView: (view: AddView) => void; origin: string; tenantId: string; copy: () => Record<string, string>; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add"), [search, setSearch] = useState("");
  function choose(key: Key) {
    if (key === "events") return setView("event");
    if (key === "articles") return setView("article");
    const type: BlockType = key === "big" ? "hero" : key === "picture" ? "image" : key;
    const block = newBlock(type, copy());
    onAdd(block.type === "hero" && key === "big" ? { ...block, style: "open" } : block);
  }
  if (view === "event") return <EventRows tenantId={tenantId} copy={copy} onAdd={onAdd} />;
  if (view === "article") return <ArticleRows origin={origin} tenantId={tenantId} copy={copy} onAdd={onAdd} />;
  const wanted = search.trim().toLowerCase();
  return <div className="flex flex-col gap-3" data-add-tiles="">
    <InputGroup className="h-11 rounded-full"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon><InputGroupInput type="search" aria-label={t("search")} placeholder={t("search")} value={search} onChange={(event) => setSearch(event.target.value)} /></InputGroup>
    {groups.map((group) => {
      const keys = group.keys.filter((key) => t(key).toLowerCase().includes(wanted));
      return keys.length ? <section key={group.id} aria-label={t(`groups.${group.id}`)}><h3 className="mb-2 px-1 text-[15px] font-semibold">{t(`groups.${group.id}`)}</h3>
        <ul className="grid grid-cols-2 gap-3">{keys.map((key) => <li key={key}>
          <button type="button" onClick={() => choose(key)} data-add={key} className="flex w-full flex-col items-center gap-1.5 rounded-[18px] text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span className="block w-full rounded-[18px] bg-[var(--hv-field)] p-2"><BlockPreview kind={key} ministryName={ministryName} /></span>{t(key)}</button></li>)}</ul></section> : null;
    })}
    {!groups.some((group) => group.keys.some((key) => t(key).toLowerCase().includes(wanted))) && <p className="py-6 text-center text-sm text-muted-foreground" role="status">{t("nothing")}</p>}
  </div>;
}

const row = cn(phoneSheetOption, "justify-between text-start");

export type EventChoice = { id: string; title: string; startsAt: string; timeZone: string; location?: string | null };

/** A list that could not be read says so; it is never shown as empty. */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("NewsletterCampaigns.add");
  return <div className="flex min-h-14 items-center justify-between gap-3 text-sm" role="alert" data-load-failed=""><span>{t("loadFailed")}</span><Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>{t("retry")}</Button></div>;
}

/** The ministry's coming events, and a way to read them again. */
export function useComingEvents(tenantId: string) {
  const request = useRequest();
  const [events, setEvents] = useState<EventChoice[] | "failed" | null>(null), [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    // The server reads at most this far ahead.
    const now = new Date(), query = new URLSearchParams({ from: now.toISOString(), to: new Date(now.getTime() + 90 * 86_400_000).toISOString() });
    void request<EventChoice[]>(`/api/workspaces/${tenantId}/events?${query}`, { method: "GET" })
      .then((result) => { if (live) setEvents(result.ok ? result.data : "failed"); });
    return () => { live = false; };
  }, [request, tenantId, round]);
  return { events, again: () => setRound((value) => value + 1), retry: () => { setEvents(null); setRound((value) => value + 1); } };
}

/** An event as a row of a list: the day and time where it happens, not where the email is written. */
export function eventRow(event: EventChoice) {
  const at = new Date(event.startsAt), timeZone = event.timeZone;
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(at);
  return { front: "date" as const, day: `${part({ weekday: "short" })} ${part({ day: "numeric" })}`, title: event.title.slice(0, 160),
    detail: [part({ hour: "numeric", minute: "2-digit" }), event.location ?? ""].filter(Boolean).join(", ").slice(0, 200), url: "" };
}

function EventRows({ tenantId, copy, onAdd }: { tenantId: string; copy: () => Record<string, string>; onAdd: (block: EmailBlock) => void }) {
  const t = useTranslations("NewsletterCampaigns.add");
  const { events, again, retry } = useComingEvents(tenantId), [making, setMaking] = useState(false);
  const add = (event: EventChoice) => onAdd({ id: newId(), type: "events", items: [eventRow(event)] });
  return <div className="flex flex-col" data-add-events="">
    <button type="button" className={phoneSheetOption} data-create-new="" onClick={() => setMaking(true)}><Plus aria-hidden="true" />{t("newEvent")}</button>
    <button type="button" className={phoneSheetOption} data-add-empty="" onClick={() => onAdd(newBlock("events", copy()))}><List aria-hidden="true" />{t("emptyList")}</button>
    {events === "failed" ? <LoadFailed onRetry={retry} />
      : events?.map((event) => <button key={event.id} type="button" className={row} data-event-choice="" onClick={() => add(event)}><span className="min-w-0 truncate">{event.title}</span><ChevronRight aria-hidden="true" /></button>)}
    {making && <QuickEvent tenantId={tenantId} canLinkProject={false} onClose={() => { setMaking(false); again(); }} />}
  </div>;
}

type Blog = { handle: string; posts: { id: string; title: string; slug: string; status: string }[] };

function ArticleRows({ origin, tenantId, copy, onAdd }: { origin: string; tenantId: string; copy: () => Record<string, string>; onAdd: (block: EmailBlock) => void }) {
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
    <button type="button" className={phoneSheetOption} data-add-empty="" onClick={() => onAdd(newBlock("articles", copy()))}><List aria-hidden="true" />{t("emptyList")}</button>
    {blog === "failed" ? <LoadFailed onRetry={() => { setBlog(null); setRound((value) => value + 1); }} />
      : blog?.posts.map((post) => <button key={post.id} type="button" className={row} onClick={() => add(post)}><span className="min-w-0 truncate">{post.title}</span><ChevronRight aria-hidden="true" /></button>)}
  </div>;
}
