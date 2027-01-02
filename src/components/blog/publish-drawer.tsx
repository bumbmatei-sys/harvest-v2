/**
 * The article's Publish drawer (docs/design/reference/social/articles-*.html): one place to decide when an article goes out and where. Built from the
 * shared drawer (ResponsivePanel), Item rows, Switch, the date field, NativeSelect and PlatformLogo; no new kit item. Notes: docs/ui-sources/publish-drawer.md.
 */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarX, ChevronRight, Clock, ExternalLink, Globe, Mail, Share, Undo2, type LucideIcon, Heart } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DatePicker } from "@/components/date-field";
import { NamesQuestion } from "@/components/names-question";
import { ResponsivePanel } from "@/components/responsive-panel";
import { ArticleByline } from "@/components/blog/article-byline";
import { useBlogConnect } from "@/components/blog/use-blog-connect";
import { PlatformLogo } from "@/components/social/platform-logo";
import { useRequest } from "@/hooks/use-request";
import { blogPath } from "@/lib/blog";
import type { DraftTarget, MadeDraft } from "@/lib/linked-drafts";
import { formatScheduled, scheduleInputValue, zonedSchedule } from "@/lib/newsletter-schedule";
import { platformLabels } from "@/lib/social/labels";
import { utcOffsetLabel } from "@/lib/time-zone-label";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { BlogOwnerPost } from "@/server/blog";
import type { ExternalBlogOptions, ExternalDeliveryView } from "@/server/external-blog";

type Destination = ExternalBlogOptions["destinations"][number];
type Mode = "draft" | "same_time" | "own_time";
type Choice = { on: boolean; mode: Mode; slot: string };
type Extra = "social" | "newsletter";
type Made = { targets: DraftTarget[]; drafts: MadeDraft[] };

/** Tomorrow at 9:00 in the ministry's zone, as a datetime-local value. */
const defaultSlot = (zone: string) => `${scheduleInputValue(new Date(Date.now() + 86_400_000), zone).slice(0, 10)}T09:00`;
const readyFor = (destination: Destination) => destination.authorization === "authorized" && destination.health !== "failing";
/** A copy that no longer says what the article says (or was changed on the website). */
const outdated = (delivery: ExternalDeliveryView, version: number) => delivery.pushedVersion !== version || delivery.scheduleUpdateAvailable || delivery.status === "changed_on_blog";

export type PublishDrawerProps = {
  open: boolean; onOpenChange: (open: boolean) => void; tenantId: string; post: BlogOwnerPost; timeZone: string; handle: string;
  /** The editor holds changes that are not saved yet. */ dirty: boolean;
  /** What still keeps the article from going out, as sentences. */ missing: string[]; blocked: boolean;
  /** Photos in the article's album, said with the names question. */ photos?: number;
  /** Saves pending editor changes and the "On your blog" choice; null when it failed (the editor shows why). */
  save: (goesOut: boolean, patch?: { harvestPage: boolean; reactions: boolean }) => Promise<BlogOwnerPost | null>;
  onPost: (post: BlogOwnerPost) => void; error: string; onFail: (result: { error: string; details?: Record<string, string | number> }) => void;
};

export function PublishDrawer(props: PublishDrawerProps) {
  const t = useTranslations("Blog");
  const [busy, setBusy] = useState(false), [footer, setFooter] = useState<{ label: string; disabled: boolean; run: () => void } | null>(null);
  return <ResponsivePanel open={props.open} onOpenChange={props.onOpenChange} title={t("publish")} name="data-publish-drawer" busy={busy} plainFooter
    footer={footer && <div className="px-1 pb-1"><Button type="button" className="h-12 w-full rounded-full text-base" disabled={busy || footer.disabled} onClick={footer.run} data-publish-main="" data-accent-action="">{footer.label}</Button></div>}>
    {props.open && <Body {...props} busy={busy} setBusy={setBusy} setFooter={setFooter} />}
  </ResponsivePanel>;
}

function Body({ photos = 0, tenantId, post, timeZone, handle, dirty, missing, blocked, save, onPost, onOpenChange, error, onFail, busy, setBusy, setFooter }: PublishDrawerProps & {
  busy: boolean; setBusy: (busy: boolean) => void; setFooter: (footer: { label: string; disabled: boolean; run: () => void } | null) => void;
}) {
  const t = useTranslations("Blog"), p = useTranslations("Blog.drawer"), e = useTranslations("Blog.external"), names = useTranslations("NamesQuestion"), album = useTranslations("Blog.album"), request = useRequest();
  const base = `/api/workspaces/${tenantId}`, api = `${base}/blog/posts/${post.id}`;
  const published = post.status === "published";
  const [when, setWhen] = useState<"now" | "later">(post.status === "scheduled" ? "later" : "now"), [picking, setPicking] = useState(false);
  const [slot, setSlot] = useState(() => post.publishAt ? scheduleInputValue(post.publishAt, timeZone) : defaultSlot(timeZone));
  const [onBlog, setOnBlog] = useState(post.harvestPage), [hearts, setHearts] = useState(post.reactions);
  const [extras, setExtras] = useState<Record<Extra, boolean>>({ social: post.status === "draft", newsletter: false });
  const [choices, setChoices] = useState<Record<string, Partial<Choice>>>({});
  const [data, setData] = useState<ExternalBlogOptions | null | "off">(null), [made, setMade] = useState<Made | null>(null), [round, setRound] = useState(0);
  const [asking, setAsking] = useState(false), [unpublish, setUnpublish] = useState(false);
  const requestIds = useRef<Record<string, string>>({});

  // Warnings and the state of each copy follow the saved version.
  useEffect(() => {
    let live = true;
    void request<ExternalBlogOptions>(`${api}/destinations`, { method: "GET" }).then((result) => { if (live) setData(result.ok ? result.data : "off"); });
    void request<Made>(`${base}/linked-drafts?source=article&sourceId=${post.id}`, { method: "GET" }).then((result) => { if (live) setMade(result.ok ? result.data : { targets: [], drafts: [] }); });
    return () => { live = false; };
  }, [api, base, post.id, post.version, request, round]);
  const reload = useCallback(() => setRound((value) => value + 1), []);
  const connect = useBlogConnect(tenantId, reload);

  /** Where the article will stand once the main button has run: it decides which timings a website can take. */
  const goesAt: "published" | "scheduled" = published || when === "now" ? "published" : "scheduled";
  function choice(destination: Destination): Choice {
    const delivery = destination.delivery, native = destination.capabilities.nativeSchedule;
    const sent = Boolean(delivery?.remote);
    const fallback: Mode = goesAt === "published" || native ? "same_time" : "draft";
    const picked = choices[destination.id] ?? {};
    let mode = picked.mode ?? delivery?.mode ?? fallback;
    if ((mode === "same_time" && goesAt === "scheduled" && !native) || (mode === "own_time" && !native)) mode = "draft";
    // A new website is switched on for an article that is going out; a changed copy is brought up to date; anything that failed waits to be asked.
    const on = picked.on ?? (sent ? true : !published && delivery?.status !== "failed");
    return { on, mode, slot: picked.slot ?? (delivery?.mode === "own_time" && delivery.requestedAt ? scheduleInputValue(delivery.requestedAt, timeZone) : defaultSlot(timeZone)) };
  }
  const change = (id: string, patch: Partial<Choice>) => setChoices((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  const destinations = data && data !== "off" ? data.destinations : [];
  // Judged on what the drawer shows, before it saves: a copy is only updated when the drawer said so.
  // A copy that goes out "at the same time" follows the article: moving the article's time, or publishing now, moves it too.
  const moved = (delivery: ExternalDeliveryView) => !published && delivery.mode === "same_time"
    && (when === "now" || Date.parse(zonedSchedule(slot, timeZone)?.at ?? "") !== Date.parse(String(delivery.requestedAt ?? "")));
  const changedCopy = (delivery: ExternalDeliveryView) => dirty || outdated(delivery, post.version) || moved(delivery);
  const pushOf = (destination: Destination): "push" | "update" | null => {
    const delivery = destination.delivery;
    if (!readyFor(destination) || !choice(destination).on || delivery?.status === "queued" || delivery?.reason === "outcome_unknown") return null;
    if (!delivery?.remote) return "push";
    return changedCopy(delivery) ? "update" : null;
  };

  const timing = (destination: Destination): { mode: Mode; at?: string } | null => {
    const { mode, slot: own } = choice(destination);
    if (mode !== "own_time") return { mode };
    const at = zonedSchedule(own, timeZone);
    return at ? { mode, at: at.at } : null;
  };

  /** Save, publish or schedule, then send the copies and make the drafts. Nothing is sent to anyone: a post and a newsletter are only drafts. */
  async function run(namesChecked = false) {
    const goingOut = published ? null : when === "now" ? "publish" as const : "schedule" as const;
    const at = goingOut === "schedule" ? zonedSchedule(slot, timeZone) : null;
    if (goingOut === "schedule" && !at) { notify.error(t("scheduleAt")); return; }
    if (destinations.some((destination) => pushOf(destination) && !timing(destination))) { notify.error(e("pickTime")); return; }
    // Decided now: saving changes the version the copies are compared with.
    const sends = destinations.map((destination) => ({ destination, operation: pushOf(destination), timing: timing(destination) })).filter((send) => send.operation);
    setBusy(true);
    let current = await save(!published, { harvestPage: onBlog, reactions: hearts });
    if (!current) { setBusy(false); return; }
    const unchanged = current.status === "scheduled" && goingOut === "schedule" && current.publishAt !== null && scheduleInputValue(current.publishAt, timeZone) === slot;
    if (goingOut && !unchanged) {
      const result = await request<BlogOwnerPost>(`${api}/state`, { method: "POST", body: { action: goingOut, version: current.version, ...(at ? { at: at.at } : {}), ...(namesChecked ? { namesChecked: true } : {}) } });
      if (!result.ok) {
        setBusy(false);
        if (result.details?.reason === "names_question") setAsking(true); else onFail(result);
        return;
      }
      current = result.data;
      onPost(current);
    }
    for (const { destination, operation, timing: when_ } of sends) {
      const result = await request(`${api}/destinations`, { method: "POST", body: { version: current.version, destinationId: destination.id, operation, timing: when_ } });
      if (result.ok) notify.success(e("queued", { blog: destination.title })); else notify.error(result.error);
    }
    for (const target of ["social", "newsletter"] as const) {
      if (!extras[target] || !made?.targets.includes(target) || made.drafts.some((draft) => draft.target === target)) continue;
      // A second tap asks for the same draft again, not for another one.
      const requestId = requestIds.current[target] ??= crypto.randomUUID();
      const result = await request(`${base}/linked-drafts`, { method: "POST", body: { source: "article", sourceId: post.id, target, requestId } });
      if (result.ok) notify.success(p(`made.${target}`)); else notify.error(result.error);
    }
    setBusy(false);
    if (goingOut === "publish") notify.success(t("published"));
    else if (goingOut === "schedule") notify.success(t("scheduled", { date: formatScheduled(current.publishAt!, timeZone) }));
    else notify.success(t("saved"));
    onOpenChange(false);
  }

  /** Unschedule and unpublish: their own rows, each takes the article back to a draft. */
  async function takeBack(action: "unschedule" | "unpublish") {
    setBusy(true);
    const current = await save(false);
    if (current) {
      const result = await request<BlogOwnerPost>(`${api}/state`, { method: "POST", body: { action, version: current.version } });
      if (result.ok) { onPost(result.data); setWhen("now"); notify.success(t(action === "unschedule" ? "unscheduled" : "unpublished")); }
      else onFail(result);
    }
    setBusy(false);
  }

  /** Check one copy whose outcome is unknown: it changes nothing on the website. */
  async function check(destination: Destination) {
    setBusy(true);
    const result = await request(`${api}/destinations`, { method: "POST", body: { version: post.version, destinationId: destination.id, operation: "check" } });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return; }
    notify.success(e("checking", { blog: destination.title }));
    reload();
  }

  const label = published || (post.status === "scheduled" && when === "later") ? p("saveChanges") : when === "now" ? t("publishNow") : t("schedule");
  const runner = useRef(run);
  useEffect(() => { runner.current = run; });
  const loading = data === null || made === null;
  useEffect(() => {
    setFooter({ label, disabled: loading || (!published && blocked), run: () => void runner.current() });
    return () => setFooter(null);
  }, [label, loading, published, blocked, setFooter]);

  const platforms = data && data !== "off" ? data.connect.platforms : [], unread = data && data !== "off" ? data.connect.unread : [];
  // WordPress and Wix always have their row; where connecting is not offered it says so.
  const offered = [...new Set([...(["wordpress", "wix"] as const), ...platforms])].filter((platform) => !destinations.some((item) => item.platform === platform) && !unread.some((item) => item.platform === platform));
  /** Leaving for the website's sign-in page: the article is saved first. */
  async function start(platform: (typeof offered)[number]) {
    if (await save(false)) await connect.start(platform as (typeof platforms)[number], window.location.pathname);
  }
  const whenText = published && post.publishedAt ? t("publishedOn", { date: formatScheduled(post.publishedAt, timeZone) })
    : when === "now" ? p("now") : zonedSchedule(slot, timeZone) ? t("scheduleFor", { date: formatScheduled(zonedSchedule(slot, timeZone)!.at, timeZone) }) : t("scheduleAt");

  // One list to the eye, however many groups hold it: a thin line between rows, as drawn.
  return <div className="px-1 [&_li[data-row]]:border-b [&>ul:last-of-type>li:last-child]:border-b-0" aria-busy={loading || undefined}>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {!published && missing.length > 0 && <Alert role="status"><AlertDescription>{missing.join(" ")}</AlertDescription></Alert>}
    <Rows>
      <Row icon={Clock} tone="violet" title={p("when")} detail={<span data-blog-state="">{whenText}</span>}
        onSelect={published ? undefined : () => setPicking((value) => !value)} expanded={published ? undefined : picking}>
        {picking && !published && <div className="grid gap-2 pt-2 [&_[data-slot=native-select-wrapper]]:w-full">
          <NativeSelect aria-label={p("when")} value={when} onChange={(event) => setWhen(event.target.value as "now" | "later")} className="min-h-11 w-full">
            <NativeSelectOption value="now">{p("now")}</NativeSelectOption><NativeSelectOption value="later">{p("later")}</NativeSelectOption>
          </NativeSelect>
          {when === "later" && <>
            <Moment value={slot} onChange={setSlot} timeZone={timeZone} timeLabel={p("time")} />
            <p className="text-xs text-muted-foreground">{t("timeZone", { zone: `${timeZone} (${utcOffsetLabel(timeZone, new Date())})` })}</p>
          </>}
        </div>}
      </Row>
      <Row icon={Globe} tone="blue" title={p("onBlog")} end={<Switch checked={onBlog} disabled={busy} onCheckedChange={setOnBlog} aria-label={p("onBlog")} className={tap} />} />
      <Row icon={Heart} tone="violet" title={p("reactions")} detail={p("reactionsHint")} end={<Switch checked={hearts} disabled={busy} onCheckedChange={setHearts} aria-label={p("reactions")} className={tap} />} />
    </Rows>

    {data !== null && <Rows data-blog-external="">
      {destinations.map((destination) => {
        const delivery = destination.delivery, picked = choice(destination), ready = readyFor(destination), name = destination.title;
        const queued = delivery?.status === "queued", unknown = delivery?.reason === "outcome_unknown", sent = Boolean(delivery?.remote);
        const changed = sent && changedCopy(delivery!);
        const switchable = ready && !queued && !unknown && (!sent || changed);
        return <Row key={destination.id} data-blog-destination={destination.platform} data-status={delivery?.status ?? "none"} logo={destination.platform}
          title={platformLabels[destination.platform]} detail={<>
            <span className="block">{name}</span>
            {!ready ? <span className="block text-destructive">{e("reconnect")}</span> : delivery && <span className={cn("block", delivery.status === "failed" && "text-destructive")}>{e(`status.${delivery.status}`)}</span>}
            {changed && switchable && <span className="block">{p(picked.on ? "willUpdate" : "leftAsIs")}</span>}
          </>}
          end={switchable ? <Switch checked={picked.on} disabled={busy} onCheckedChange={(on) => change(destination.id, { on })} aria-label={e("on", { blog: name })} className={tap} />
            : unknown && ready ? <Button type="button" variant="link" className="min-h-11" disabled={busy || queued} onClick={() => void check(destination)}>{e("check")}<span className="sr-only"> {e("on", { blog: name })}</span></Button> : null}>
          {delivery?.remoteUrl && <Button asChild variant="link" className="h-auto min-h-11 justify-start px-0">
            <a href={delivery.remoteUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{e("open")}<span className="sr-only"> {e("on", { blog: name })}</span></a></Button>}
          {switchable && picked.on && <div className="grid gap-2 pt-2 [&_[data-slot=native-select-wrapper]]:w-full">
            <NativeSelect aria-label={`${e("timing")} ${e("on", { blog: name })}`} value={picked.mode} disabled={busy} onChange={(event) => change(destination.id, { mode: event.target.value as Mode })} className="min-h-11 w-full">
              {(["same_time", "draft", "own_time"] as const).map((value) => <NativeSelectOption key={value} value={value}
                disabled={value !== "draft" && !destination.capabilities.nativeSchedule && (value === "own_time" || goesAt === "scheduled")}>{e(`modes.${value}`)}</NativeSelectOption>)}
            </NativeSelect>
            {picked.mode === "own_time" && <Moment value={picked.slot} disabled={busy} onChange={(value) => change(destination.id, { slot: value })} timeZone={timeZone} timeLabel={`${p("time")} ${e("on", { blog: name })}`} />}
          </div>}
          {switchable && picked.on && destination.warnings.length > 0 && <ul className="m-0 list-none space-y-1 p-0 pt-2 text-xs text-muted-foreground" aria-label={e("warnings", { blog: name })} data-blog-warnings="">
            {destination.warnings.map((warning) => <li key={warning}>{e(`warning.${warning}`)}</li>)}
          </ul>}
        </Row>;
      })}
      {unread.map((connection) => <Row key={connection.connectionId} data-blog-connect={connection.platform} logo={connection.platform} title={platformLabels[connection.platform]} detail={e("noBlog")}
        end={<Button type="button" variant="link" className="min-h-11" disabled={busy || connect.working} onClick={() => void connect.readBlogs(connection.connectionId).then(reload)}>
          {e("again")}<span className="sr-only"> {platformLabels[connection.platform]}</span></Button>} />)}
      {offered.map((platform) => <Row key={platform} data-blog-connect={platform} logo={platform} title={platformLabels[platform]} detail={e("notConnected")}
        end={!platforms.some((value) => value === platform) ? <span className="text-sm text-muted-foreground">{p("comingSoon")}</span> : <span className="flex flex-wrap justify-end">
          {/* A refused or closed sign-in never confirms: starting over is always there too. */}
          {connect.pending === platform && <Button type="button" variant="link" className="min-h-11" disabled={busy || connect.working} onClick={() => void connect.finish()}>
            {e("finish")}<span className="sr-only"> {platformLabels[platform]}</span></Button>}
          <Button type="button" variant="link" className="min-h-11" disabled={busy || connect.working} onClick={() => void start(platform)}>
            {e(connect.pending === platform ? "startAgain" : "connectOne")}<span className="sr-only"> {platformLabels[platform]}</span></Button>
        </span>} />)}
    </Rows>}

    {made && made.targets.some((target) => target === "social" || target === "newsletter") && <Rows>
      {(["social", "newsletter"] as const).filter((target) => made.targets.includes(target)).map((target) => {
        const draft = made.drafts.find((item) => item.target === target);
        return <Row key={target} data-publish-extra={target} icon={target === "social" ? Share : Mail} tone={target === "social" ? "orange" : "green"} title={p(target)}
          detail={draft ? p("draftMade") : target === "social" ? p("socialNote") : undefined}
          end={draft ? <Button asChild variant="link" className="min-h-11"><Link href={draft.href} prefetch={false}>{p("open")}<span className="sr-only"> {p(target)}</span></Link></Button>
            : <Switch checked={extras[target]} disabled={busy} onCheckedChange={(on) => setExtras((current) => ({ ...current, [target]: on }))} aria-label={p(target)} className={tap} />} />;
      })}
    </Rows>}

    {/* The writer's own choice, laid out like the rows above: words first, switch at the end. */}
    <div className="px-2 empty:hidden [&_label]:min-h-14 [&_label]:w-full [&_label]:flex-row-reverse [&_label]:justify-between [&_label]:text-sm [&_label]:font-medium"><ArticleByline tenantId={tenantId} postId={post.id} /></div>
    {post.status !== "draft" && <Rows>
      {published && post.harvestPage && <Row icon={ExternalLink} tone="slate" title={t("openArticle")} href={blogPath(handle, post.slug)} />}
      {post.status === "scheduled" && <Row icon={CalendarX} danger title={t("unschedule")} onSelect={() => void takeBack("unschedule")} />}
      {published && <Row icon={Undo2} danger title={t("unpublish")} onSelect={() => setUnpublish(true)} />}
    </Rows>}

    <ConfirmDialog open={unpublish} onOpenChange={setUnpublish} tone="destructive" title={t("unpublishTitle")} description={t("unpublishBody")}
      confirmLabel={t("unpublishConfirm")} cancelLabel={t("cancel")} busyLabel={t("saving")} onConfirm={async () => { await takeBack("unpublish"); }} />
    {/* U07-03: asked before a story made from another record goes out; "not yet" leaves it a draft. */}
    <NamesQuestion description={photos ? album("asks", { count: photos }) : undefined} open={asking} onOpenChange={setAsking} confirm={names(when === "later" ? "schedule" : "publish")} notYet={names("keep")}
      onConfirm={async () => { setAsking(false); await run(true); }} />
  </div>;
}

/** A date and a time on two lines, from "yyyy-mm-ddThh:mm" and back. */
function Moment({ value, onChange, timeZone, timeLabel, disabled }: { value: string; onChange: (value: string) => void; timeZone: string; timeLabel: string; disabled?: boolean }) {
  return <div className="grid gap-2">
    <DatePicker required disabled={disabled} value={value.slice(0, 10)} min={scheduleInputValue(new Date(), timeZone).slice(0, 10)} onChange={(day) => onChange(`${day}T${value.slice(11)}`)} className="min-h-11 w-full" />
    <Input type="time" aria-label={timeLabel} disabled={disabled} value={value.slice(11)} onChange={(event) => onChange(`${value.slice(0, 10)}T${event.target.value}`)} className="min-h-11 w-full" />
  </div>;
}

/** The switch's tap area reaches 44px. */
const tap = "relative after:absolute after:-inset-3 after:content-['']";

function Rows({ children, ...rest }: { children: React.ReactNode } & { [key: `data-${string}`]: string }) {
  return <ul className="m-0 list-none p-0 empty:hidden" {...rest}>{children}</ul>;
}

/** One row: a coloured tile or a network's own logo, a name with a quiet line under it, one control at the end, and anything it opens below. */
function Row({ icon: Icon, tone, logo, title, detail, end, children, onSelect, expanded, href, danger, ...rest }: {
  icon?: LucideIcon; tone?: "violet" | "blue" | "green" | "orange" | "slate"; logo?: keyof typeof platformLabels; title: string; detail?: React.ReactNode; end?: React.ReactNode; children?: React.ReactNode;
  onSelect?: () => void; expanded?: boolean; href?: string; danger?: boolean;
} & { [key: `data-${string}`]: string }) {
  const inner = <>
    <ItemMedia className={cn("size-10 !translate-y-0 !self-center rounded-xl", logo ? "border bg-card shadow-soft" : danger ? "text-destructive" : "text-[var(--hv-tile-fg)]", !logo && !danger && tones[tone ?? "slate"])}>
      {logo ? <PlatformLogo colored platform={logo} className="size-5" /> : Icon && <Icon aria-hidden="true" className="size-[19px]" />}</ItemMedia>
    <ItemContent className="min-w-0 gap-0.5 text-start"><ItemTitle className={cn(danger && "text-destructive")}>{title}</ItemTitle>
      {detail && <span className="text-xs text-muted-foreground">{detail}</span>}</ItemContent>
    {end && <ItemActions className="shrink-0">{end}</ItemActions>}
    {(onSelect || href) && !danger && <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />}
  </>;
  const item = "min-h-16 w-full flex-nowrap gap-3 rounded-none border-0 px-2 py-2";
  return <li data-row="" {...rest}>
    {href ? <Item size="sm" asChild className={item}><Link href={href} target="_blank" rel="noopener">{inner}</Link></Item>
      : onSelect ? <Item size="sm" asChild className={cn(item, "hover:bg-muted/60")}><button type="button" onClick={onSelect} aria-expanded={expanded}>{inner}</button></Item>
        : <Item size="sm" className={item}>{inner}</Item>}
    {children && <div className="px-2 pb-2 ps-[3.75rem] empty:hidden">{children}</div>}
  </li>;
}
const tones = { violet: "bg-[var(--hv-tile-violet)]", blue: "bg-[var(--hv-tile-blue)]", green: "bg-[var(--hv-tile-green)]", orange: "bg-[var(--hv-tile-orange)]", slate: "bg-[var(--hv-tile-slate)]" } as const;
