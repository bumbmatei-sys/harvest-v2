"use client";
import { LegalLinks } from "@/components/legal/legal-links";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays, ClipboardList, ExternalLink, Link2, Play } from "lucide-react";
import { CardRow, CardRows, RowIcon } from "@/components/cards/rows";
import { Button } from "@/components/ui/button";
import { useAppBase } from "@/components/public-ministry/app-base";
import { HostedSignup } from "@/components/newsletter/hosted-signup";
import { SwipeTabs } from "@/components/swipe-tabs";
import { bioIconComponents } from "@/components/link-in-bio/bio-icons";
import { ColumnFlow } from "@/components/link-in-bio/column-flow";
import { BioBooking } from "@/components/link-in-bio/blocks/bio-booking";
import { PageCover, PageHeader } from "@/components/link-in-bio/page-header";
import { BioMessageForm } from "@/components/link-in-bio/bio-message-form";
import { WaysToGive } from "@/components/giving/ways-to-give";
import { ReportGiving } from "@/components/giving/ways-to-give-report";
import { FeatureCard } from "@/components/cards/media-cards";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { BioArticles } from "@/components/link-in-bio/blocks/bio-articles";
import { BioEvents } from "@/components/link-in-bio/blocks/bio-events";
import { BioCatalog } from "@/components/link-in-bio/blocks/bio-catalog";
import { BioPdfs } from "@/components/link-in-bio/blocks/bio-pdfs";
import { BioStreamCard } from "@/components/link-in-bio/blocks/bio-stream";
import { BioCommunity } from "@/components/link-in-bio/blocks/bio-community";
import { BioAbout, BioText, BioServices } from "@/components/link-in-bio/blocks/bio-facts";
import { BioPlaces, BioReach } from "@/components/link-in-bio/blocks/bio-places";
import { BioContact } from "@/components/link-in-bio/blocks/bio-contact";
import { BioFileList } from "@/components/link-in-bio/blocks/bio-file-list";
import { BioLocation } from "@/components/link-in-bio/blocks/bio-location";
import { BioTestimonials } from "@/components/link-in-bio/blocks/bio-testimonials";
import { BioCountdown } from "@/components/link-in-bio/blocks/bio-countdown";
import { BioGallery } from "@/components/link-in-bio/blocks/bio-gallery";
import { BioShare } from "@/components/link-in-bio/blocks/bio-share";
import { isLegacyTabId, messageNotice, type BioView, type BioViewBlock } from "@/lib/link-in-bio";
import { cn } from "@/lib/utils";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
function beacon(handle: string, block: string) {
  try { void fetch(`/@${encodeURIComponent(handle)}/click`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ block }) }).catch(() => undefined); } catch { /* A click is never blocked by counting. */ }
}
const linkTypes = new Set<BioViewBlock["type"]>(["link", "event", "form"]);
const wideTypes = new Set<BioViewBlock["type"]>(["articles", "catalog", "events", "files", "gallery", "pdfs", "stream", "community"]);
const besideTypes = new Set<BioViewBlock["type"]>(["services", "locations", "location", "contacts", "contact"]);
/** Blocks in the owner's order, with neighbouring link rows grouped into one bordered list; `feature` is drawn as a card of its own. */
function runs(blocks: BioViewBlock[], feature?: string) {
  const out: (BioViewBlock | BioViewBlock[])[] = [];
  for (const block of blocks) {
    const last = out[out.length - 1];
    if (linkTypes.has(block.type) && block.id !== feature) { if (Array.isArray(last)) last.push(block); else out.push([block]); } else out.push(block);
  }
  return out;
}

/**
 * The public page and the editor's live preview: one renderer. Layout: a profile header (`BioHeader`: optional cover, round photo left or centre, name, subtitle,
 * one row of icons, main action), then the owner's tabs (swipeable on a phone, `SwipeTabs`) or a single page. Built from Harvest components and Tailwind; it sizes by its own container so the phone-framed preview and a real phone
 * stack the same way. `preview` makes every control inert (no navigation, no counting, no form posts) and takes the images from the editor.
 */
export function BioPageView({ view, handle, preview = false, photoUrl = null, coverUrl = null, galleryUrls, shareUrl = "", follow, givePage = false }: { view: BioView; handle: string; preview?: boolean; shareUrl?: string; photoUrl?: string | null; coverUrl?: string | null; /** The server's Follow button, on the live page. */ follow?: React.ReactNode; /** The ministry has a published give page. */ givePage?: boolean;
  /** The editor's signed previews of gallery pictures, by id (the public page uses its own redirect). */
  galleryUrls?: Record<string, string | null> }) {
  const report = useTranslations("WaysToGive.report");
  const t = useTranslations("LinkInBio.public"), tn = useTranslations("LinkInBio");
  const [tab, setTab] = useState(view.tabs[0]?.id ?? "home");
  const app = useAppBase();
  const tabName = (x: BioView["tabs"][number]) => x.label || (isLegacyTabId(x.id) ? tn(`tabs.${x.id}`) : "");
  const active = view.tabs.some((x) => x.id === tab) ? tab : (view.tabs[0]?.id ?? "home");
  const Body = preview ? "div" : "main", Title = preview ? "h2" : "h1";
  const inert = preview ? { tabIndex: -1, onClick: (event: React.MouseEvent) => event.preventDefault() } : {};
  const photo = photoUrl ?? (view.hasPhoto && !preview ? `/@${encodeURIComponent(handle)}/photo` : null);
  const cover = coverUrl ?? (view.hasCover && !preview ? `/@${encodeURIComponent(handle)}/banner` : null);
  const click = (id: string) => preview ? inert.onClick : () => beacon(handle, id);

  function row(item: BioViewBlock) {
    const counted = { ...inert, onClick: click(item.id), onAuxClick: preview ? undefined : () => beacon(handle, item.id) };
    const away = { target: "_blank", rel: "nofollow noopener noreferrer ugc" };
    const extra = { "data-bio-block": item.id };
    const opens = <span className="sr-only"> {t("openLink")}</span>;
    if (item.type === "link") {
      const video = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(host(item.url));
      return <CardRow key={item.id} extra={extra} level={2} lead={<RowIcon icon={item.icon ? bioIconComponents[item.icon] : video ? Play : Link2} tone={video ? "rose" : "blue"} />}
        title={<>{item.label}{opens}</>} line={host(item.url)} link={{ href: item.url, ...away, ...counted }} />;
    }
    if (item.type === "event") return <CardRow key={item.id} extra={extra} level={2} lead={<RowIcon icon={CalendarDays} tone="orange" />}
      title={<>{item.title}{opens}</>} line={<><span className="sr-only">{t("eventLabel")} </span>{item.when}</>} link={{ href: item.url, ...away, ...counted }} />;
    if (item.type === "form") return <CardRow key={item.id} extra={extra} level={2} lead={<RowIcon icon={ClipboardList} tone="green" />}
      title={item.title} link={{ href: `${app}/f/${item.slug}`, ...counted }} />;
    return null;
  }
  const open = (id: string) => preview ? inert.onClick : () => beacon(handle, id);
  function block(item: BioViewBlock) {
    switch (item.type) {
      case "event": return <FeatureCard seed={item.id} level={2} title={<>{item.title}<span className="sr-only"> {t("openLink")}</span></>} note={<><span className="sr-only">{t("eventLabel")} </span>{item.when}</>}
        link={{ href: item.url, target: "_blank", rel: "nofollow noopener noreferrer ugc", ...inert, onClick: open(item.id) }} />;
      case "newsletter": return preview ? <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{t("newsletterPlaceholder")}</div> : <HostedSignup slug={item.slug} endpoint={app ? `/@${encodeURIComponent(handle)}/signup/${encodeURIComponent(item.slug)}` : undefined} />;
      case "message": return <BioMessageForm handle={handle} title={item.title} notice={messageNotice(view.ministryName)} inert={preview} paused={item.paused} />;
      case "community": return <BioCommunity name={item.name} tagline={item.tagline} slug={item.slug} picture={item.picture} join={item.join} preview={preview} onOpen={open(item.id)} />;
      case "giving": return <div data-form-look="" data-accent-action="" data-bio-giving=""><WaysToGive methods={item.methods} look={item.look} title={item.title} ministryName={view.ministryName} inert={preview} /></div>;
      case "catalog": return <BioCatalog title={item.title} items={item.items} seeAll={item.seeAll} handle={handle} preview={preview} onOpen={open(item.id)} />;
      case "files": return <BioFileList title={item.title} items={item.items} onOpen={open(item.id)} inert={preview ? { tabIndex: -1 } : undefined} />;
      case "video": return <section aria-label={item.title || t("videoLabel")} className="overflow-hidden rounded-2xl bg-card shadow-soft" data-bio-video="" onClickCapture={preview ? (event) => event.preventDefault() : () => beacon(handle, item.id)}>
        {preview ? <div className="flex aspect-video items-center justify-center bg-muted text-sm text-muted-foreground">{t("videoLabel")}</div> : <LessonVideoPlayer video={item.video} title={item.title || view.name} caption={item.title ? <h2 className="px-4 pt-3 text-base font-semibold break-words">{item.title}</h2> : undefined} />}
        {preview && item.title && <h2 className="px-4 py-3 text-base font-semibold break-words">{item.title}</h2>}</section>;
      case "contact": return <BioContact email={item.email} phone={item.phone} whatsapp={item.whatsapp} onOpen={open(item.id)} inert={preview ? { tabIndex: -1 } : undefined} />;
      case "location": return <BioLocation label={item.label} address={item.address} onOpen={open(item.id)} inert={preview ? { tabIndex: -1 } : undefined} />;
      case "pdfs": return <BioPdfs title={item.title} handle={handle} files={item.files} seeAll={item.seeAll} preview={preview} onOpen={open(item.id)} />;
      case "stream": return <BioStreamCard title={item.title} handle={handle} stream={item.stream} preview={preview} onOpen={open(item.id)} />;
      case "live": return <a href={item.url} target="_blank" rel="nofollow noopener noreferrer ugc" {...inert} onClick={open(item.id)} data-bio-live
        className="flex min-h-12 items-center gap-3 rounded-xl border border-destructive/40 bg-card px-4 py-3 text-card-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--live-red)] px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-[var(--live-red-fg)]" data-bio-live-badge><span className="size-1.5 rounded-full bg-[var(--live-red-fg)] motion-safe:animate-pulse" aria-hidden="true" />{t("live")}</span>
        <span className="min-w-0 flex-1 break-words text-base font-medium">{item.title}</span><ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="sr-only">{t("openLink")}</span></a>;
      case "testimonials": return <BioTestimonials items={item.items} />;
      case "gallery": return <BioGallery title={item.title} fileIds={item.fileIds} preview={preview} src={(id) => preview ? galleryUrls?.[id] ?? null : `/@${encodeURIComponent(handle)}/gallery/${id}`} />;
      case "share": return <BioShare title={item.title} handle={handle} preview={preview} shareUrl={shareUrl} />;
      case "about": return <BioAbout title={item.title} text={item.text} denomination={item.denomination} />;
      case "text": return <BioText title={item.title} body={item.body} />;
      case "services": return <BioServices title={item.title} groups={item.groups} />;
      case "locations": return <BioPlaces title={item.title} times={!timesShown} places={item.places} onOpen={open(item.id)} inert={preview ? { tabIndex: -1 } : undefined} />;
      case "contacts": return <BioReach block={item} onOpen={open(item.id)} inert={preview ? { tabIndex: -1 } : undefined} />;
      case "articles": return <BioArticles title={item.title} blog={item.blog} posts={item.posts} seeAll={item.seeAll} preview={preview} onOpen={open(item.id)} />;
      case "booking": return <BioBooking handle={handle} ministry={view.ministryName} title={item.title} look={item.look} hosts={item.hosts} preview={preview} />;
      case "events": return <BioEvents title={item.title} handle={handle} events={item.events} seeAll={item.seeAll} preview={preview} onOpen={open(item.id)} />;
      case "countdown": return <BioCountdown title={item.title} at={item.at} url={item.url} inert={preview ? inert : undefined} />;
      default: return null;
    }
  }
  const panel = (blocks: BioViewBlock[]) => {
    const shown = runs(blocks.filter((item) => !moved.has(item.id)), feature);
    // A wide block spans the two columns only when there are two: alone, spanning would make a second column whose rows stretch it without end.
    return <ColumnFlow className={cn("grid gap-4", shown.length > 1 && "@5xl:grid-cols-2 @5xl:items-start")}>
      {shown.map((item) => Array.isArray(item) ? <div key={item[0].id} className="min-w-0"><CardRows>{item.map(row)}</CardRows></div>
        : <div key={item.id} className={cn("min-w-0", shown.length > 1 && wideTypes.has(item.type) && "@5xl:col-span-2")} data-bio-block={item.id} data-wide={wideTypes.has(item.type) ? "" : undefined}>{block(item)}</div>)}
    </ColumnFlow>;
  };

  // The page's first event is the one thing to notice: a picture card with its day and time.
  const feature = view.tabs.flatMap((x) => x.blocks).find((item) => item.type === "event")?.id;
  // Times are said once: where the page has a Service times block, an address leaves them to it.
  const timesShown = view.tabs.some((x) => x.blocks.some((item) => item.type === "services"));
  const tabbed = view.layout === "tabs" && view.tabs.length > 1;
  // On a wide page the home tab's times, places and ways to reach the ministry stand in its card (the drawings). Each block is drawn once, in one of the
  // two places, by the page's own width (the editor's phone preview stays narrow in a wide window).
  const root = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const node = root.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 768));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const beside = wide ? (view.tabs[0]?.blocks ?? []).filter((item) => besideTypes.has(item.type)) : [];
  const moved = new Set(beside.map((item) => item.id));

  // Give leads to the ministry's own giving page: shown when the page carries a giving block (only then are giving details public, bio_public_giving) or a
  // give page is published. Nothing here makes anything public; the server adds what needs a visitor (Follow).
  const gives = givePage || view.tabs.some((x) => x.blocks.some((item) => item.type === "giving"));
  const buttons = (gives || follow) && <>
    {gives && <Button asChild data-accent-action="" className="h-12 rounded-full text-base font-semibold"><a href={`/@${encodeURIComponent(handle)}/give`} {...inert}>{t("give")}</a></Button>}
    {follow}
  </>;

  return <div ref={root} className="@container w-full text-foreground" data-bio-page data-bio-layout={view.layout} data-accent-action="">
    {/* The cover runs from edge to edge; what is read stays in a column of its own. */}
    {view.showCover && <PageCover cover={cover} seed={handle} name={view.name} shareUrl={preview ? undefined : shareUrl} />}
    <div className="mx-auto w-full max-w-5xl">
      {/* One column on a phone, a round sheet over the cover; on a wide screen the ministry stands beside what it shares. */}
      <div className={cn("relative px-4 pb-10 @3xl:grid @3xl:grid-cols-[20rem_minmax(0,1fr)] @3xl:items-start @3xl:gap-8 @3xl:px-8", view.showCover ? "-mt-6 rounded-t-[22px] bg-background @3xl:mt-0 @3xl:bg-transparent"
        // Without a cover the card keeps the same space above it as at its sides.
        : "@3xl:pt-8")}>
        <div className={cn("@3xl:rounded-3xl @3xl:bg-card @3xl:p-6 @3xl:shadow-soft", view.showCover && "@3xl:relative @3xl:z-10 @3xl:-mt-20")}>
          <PageHeader view={view} photo={photo} preview={preview} Title={Title}>{buttons || undefined}</PageHeader>
          {beside.length > 0 && <div className="mt-5 divide-y border-t [&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:shadow-none [&_[data-slot=card]]:ring-0 [&_[data-slot=card]>ul]:px-0 [&_h2]:sr-only [&_section]:space-y-0 [&_section]:rounded-none [&_section]:p-0 [&_section]:shadow-none" data-bio-beside="">
            {beside.map((item) => <div key={item.id} data-bio-block={item.id}>{block(item)}</div>)}
          </div>}
        </div>
        <Body {...(preview ? {} : { id: "main-content" })} className="mt-4 min-w-0 space-y-4 @3xl:mt-6">
          {tabbed
            ? <SwipeTabs value={active} onValueChange={setTab} label={t("tabs")} swipe={!preview} tabs={view.tabs.map((x) => ({ id: x.id, label: tabName(x), content: <div data-bio-tab={x.id}>{panel(x.blocks)}</div> }))} />
            : view.tabs.map((x) => <div key={x.id} data-bio-tab={x.id}>{panel(x.blocks)}</div>)}
        </Body>
      </div>
      <footer className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 px-5 pb-6 text-[13px] text-muted-foreground @3xl:px-8" data-bio-footer="">
        <span>{t("madeWith")}</span>
        {!preview && <LegalLinks />}
        {view.reports && (preview ? <span className="inline-flex min-h-11 items-center">{report("button")}</span> : <ReportGiving plain url={`/@${encodeURIComponent(handle)}/report`} />)}
      </footer>
    </div>
  </div>;
}
