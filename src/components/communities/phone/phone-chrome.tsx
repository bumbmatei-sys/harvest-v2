"use client";
/**
 * The community's phone chrome, from the founder's mockup (docs/design/communities-phone/community-reference.html): the header (back, logo and name with a
 * menu, search, more; underline tabs Overview / Products / About on Home) and the bottom bar (Home, Chat, Forum, Events, Messages). The sheets (menu,
 * members, member profile, rules, invite, notifications, search) open from here and from the Overview and About screens through `useCommunityPhone`.
 */
import { useFailure, worked } from "@/hooks/use-failure";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { Switch } from "@/components/ui/switch";
import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { UpLink } from "@/components/shared/up-link";
import { Ava, Ic, PhoneSheet, Row, Section, type IconName } from "./ui";
import { ManageSheet, ProductSheet } from "./products";
import { EmailFrequencyDialog } from "@/components/communities/email-frequency-dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { copyFetchedText, copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";
import { CommunityPhoneDock, type CommunityDockTab } from "./community-dock";
import { cn } from "@/lib/utils";
import { rememberCommunityReturn } from "@/components/communities/community-return";
import { notificationHref, summaryKey, type NotificationPrefs, type NotificationView } from "@/lib/notifications";
import type { CommunityPhone } from "@/server/community-phone";
import { searchIncludes } from "@/lib/search-fold";

export type SheetName = "menu" | "members" | "rules" | "invite" | "notifications" | "activity" | "search" | "manage" | `profile:${string}` | `product:${string}`;
export type PhoneConfig = CommunityPhone & {
  slug: string; name: string; base: string; chat: boolean; events: boolean; link?: string; invite: boolean; canLeave: boolean; canManage: boolean; canSetUp: boolean;
  back: { href: string; label: string }; chatBadge: number; messagesBadge: number; /** Hosts: open reports and held items (null for everyone else). */ moderation: number | null; classroom: boolean; live: boolean; points: boolean; notifications?: { unread: number; prefs: NotificationPrefs };
};
type Context = PhoneConfig & { open: (sheet: SheetName) => void; trip: SearchTrip | null; openedFromSearch: (post: string, query: string) => void; returnToSearch: () => void };
const PhoneContext = React.createContext<Context | null>(null);
export const useCommunityPhone = () => React.useContext(PhoneContext);

/** Opens one of the community's sheets from a server-rendered screen. */
export function SheetButton({ sheet, className, children, ...rest }: { sheet: SheetName; className?: string; children: React.ReactNode } & Omit<React.ComponentProps<"button">, "onClick">) {
  const phone = useCommunityPhone();
  return <button type="button" className={className} onClick={() => phone?.open(sheet)} {...rest}>{children}</button>;
}

/** A post opened from the search: the page the search was on, and the words, so that the post's Back returns to them. */
type SearchTrip = { post: string; under: string; query: string; at: "going" | "there" | "returning" | "returned" };

export function CommunityPhoneProvider({ config, children }: { config: PhoneConfig | null; children: React.ReactNode }) {
  const [sheet, setSheet] = React.useState<SheetName | null>(null);
  const pathname = usePathname(), [seen, setSeen] = React.useState(pathname), [trip, setTrip] = React.useState<SearchTrip | null>(null);
  if (seen !== pathname) {
    setSeen(pathname);
    if (trip?.at === "going") setTrip(pathname === trip.post ? { ...trip, at: "there" } : null);
    else if (trip?.at === "returning") setTrip({ ...trip, at: "returned" });
    // Left the post some other way (the dock, the phone's own Back): the search is forgotten.
    else if (trip) setTrip(null);
  }
  // One tick later: opened while the history step is still being handled, the sheet's own Back layer would close it again.
  React.useEffect(() => {
    if (trip?.at !== "returned") return;
    const timer = setTimeout(() => setSheet("search"));
    return () => clearTimeout(timer);
  }, [trip]);
  const value = React.useMemo(() => config ? {
    ...config, open: setSheet, trip,
    openedFromSearch: (post: string, query: string) => setTrip(post === window.location.pathname ? null : { post, under: `${window.location.pathname}${window.location.search}`, query, at: "going" }),
    returnToSearch: () => setTrip((now) => now && { ...now, at: "returning" }),
  } : null, [config, trip]);
  return <PhoneContext.Provider value={value}>{children}{value && <Sheets phone={value} sheet={sheet} setSheet={setSheet} />}</PhoneContext.Provider>;
}

const homePaths = ["home", "products", "about", "classroom"];
export const logoSrc = (slug: string) => `/communities/${encodeURIComponent(slug)}/picture`;

/** The community's picture, or the mockup's leaf when it has none (the picture route answers 404 for it). */
export function Logo({ slug, className, hero, picture }: { slug: string; className?: string; hero?: boolean; /** Whether the community has a picture (the list passes it; inside a community the bundle knows). */ picture?: boolean }) {
  const phone = useCommunityPhone(), [failed, setFailed] = React.useState(false), has = picture ?? phone?.hasPicture, missing = failed || has === false, setMissing = () => setFailed(true);
  // A picture that failed before hydration never fires onError, so a settled, empty image counts as missing too.
  const check = (img: HTMLImageElement | null) => { if (img?.complete && img.naturalWidth === 0) setFailed(true); };
  return <span className={cn(hero ? "cp-heroLogo" : "cp-logo", className)} data-community-logo="">
    {missing ? <Ic name="leaf" /> : <Image ref={check} unoptimized src={logoSrc(slug)} alt="" width={hero ? 55 : 38} height={hero ? 55 : 38} className="size-full object-cover" onError={setMissing} />}
  </span>;
}

export function PhoneHeader({ section }: { section: string | null }) {
  const t = useTranslations("CommunityPhone"), forum = useTranslations("CommunityForum"), phone = useCommunityPhone(), pathname = usePathname();
  if (!phone) return null;
  // On a post the one Back goes back to the search it was opened from, else up to the forum; elsewhere it leaves the community.
  const searched = section === "posts" && phone.trip?.post === pathname ? phone.trip.under : null;
  const tabs = [["home", t("tabs.overview")], ["products", t("tabs.products")], ["about", t("tabs.about")]] as const;
  const onHome = homePaths.includes(section ?? "");
  // Moderation and Points (drawn): one title beside Back, with search or the bell.
  if (section === "moderation" || section === "points") return <header data-community-phone-header="" className="cp cp-header phone-header-curve lg:hidden">
    <div className="cp-head">
      <Link href={`${phone.base}/home`} prefetch={false} className="cp-btn cp-icon" aria-label={t("menuPage")}><Ic name="back" /></Link>
      <h1 className="cp-grow cp-h2">{t(section === "points" ? "sheet.points" : "sheet.moderation")}</h1>
      <PhoneHeaderActions>
        {section === "moderation" ? <button type="button" className="cp-btn cp-icon" aria-label={t("search")} onClick={() => phone.open("search")}><Ic name="search" /></button>
          : phone.notifications && <button type="button" className="cp-btn cp-icon" aria-label={t("sheet.activity")} onClick={() => phone.open("activity")}><Ic name="bell" /></button>}
      </PhoneHeaderActions>
    </div>
  </header>;
  return <header data-community-phone-header="" className="cp cp-header phone-header-curve lg:hidden">
    <div className="cp-head">
      {section === "posts"
        // Up: history goes back where that page is underneath, so the list keeps its place (src/lib/go-up.ts).
        ? <UpLink href={searched ?? `${phone.base}/forum`} prefetch={false} className="cp-btn cp-icon" aria-label={searched ? forum("pickerBack") : forum("backToForum")} onClick={searched ? () => phone.returnToSearch() : undefined}><Ic name="back" /></UpLink>
        : <Link href={phone.back.href} prefetch={false} className="cp-btn cp-icon" aria-label={phone.back.label}><Ic name="back" /></Link>}
      <button type="button" className="cp-btn cp-left cp-grow" onClick={() => phone.open("menu")} data-community-menu="" aria-label={t("openMenu", { name: phone.name })}>
        <Logo slug={phone.slug} />
        <span className="cp-grow"><span className="cp-title"><span className="truncate">{phone.name}</span><Ic name="down" /></span><small className="cp-small">{t("members", { count: phone.memberCount })}</small></span>
      </button>
      <PhoneHeaderActions>
        <button type="button" className="cp-btn cp-icon" aria-label={t("search")} onClick={() => phone.open("search")}><Ic name="search" /></button>
        <button type="button" className="cp-btn cp-icon relative" aria-label={phone.moderation ? t("menuToReview") : t("menu")} onClick={() => phone.open("menu")}><Ic name="more" />{!!phone.moderation && <span className="cp-dot" aria-hidden="true" data-moderation-dot="" />}</button>
      </PhoneHeaderActions>
    </div>
    {onHome && <nav className="cp-topTabs" aria-label={t("tabsLabel")}>
      {tabs.map(([id, label]) => <Link key={id} href={`${phone.base}/${id}`} prefetch={false} className={cn("cp-btn", section === id && "cp-active")} aria-current={section === id ? "page" : undefined}>
        {label}{id === "products" && <span className="cp-count">{phone.products.length}</span>}</Link>)}
    </nav>}
  </header>;
}

export function PhoneBar({ section }: { section: string | null }) {
  const phone = useCommunityPhone();
  if (!phone) return null;
  const own = `/communities/${phone.slug}`;
  const tabs: CommunityDockTab[] = ([
    { id: "home", href: `${phone.base}/home`, match: homePaths, unread: false },
    ...(phone.chat ? [{ id: "chat" as const, href: `${own}/chat`, match: ["chat"], unread: phone.chatBadge > 0 }] : []),
    { id: "forum", href: `${phone.base}/forum`, match: ["forum", "posts"], unread: false },
    ...(phone.events ? [{ id: "events" as const, href: `${phone.base}/events`, match: ["events"], unread: false }] : []),
    ...(phone.chat ? [{ id: "messages" as const, href: `${own}/messages`, match: ["messages"], unread: phone.messagesBadge > 0 }] : []),
  ] satisfies (Omit<CommunityDockTab, "active"> & { match: string[] })[]).map(({ match, ...tab }) => ({ ...tab, active: match.includes(section ?? "") }));
  return <CommunityPhoneDock tabs={tabs} />;
}

type SearchResult = { products: { id: string; title: string; href: string; icon: IconName }[]; channels: { id: string; name: string }[]; posts: { id: string; title: string }[]; events: { id: string; title: string }[]; members: { id: string; name: string }[] };

function Sheets({ phone, sheet, setSheet: setSheetRaw }: { phone: Context; sheet: SheetName | null; setSheet: (sheet: SheetName | null) => void }) {
  const t = useTranslations("CommunityPhone"), o = useTranslations("CommunityPhone.overview"), n = useTranslations("CommunityNotifications.email"), x = useTranslations("CommunityExtras"), roles = useTranslations("CommunityEditor.roles"), router = useRouter();
  const [filter, setFilter] = React.useState(""), [query, setQuery] = React.useState(""), [found, setResults] = React.useState<SearchResult | null>(null);
  // Leaving a sheet clears its filter or search, so the next opening starts empty.
  const setSheet = (next: SheetName | null) => { if (next !== "members") setFilter(""); if (next !== "search") { setQuery(""); setResults(null); } setSheetRaw(next); };
  const close = () => setSheet(null);
  const [restored, setRestored] = React.useState(phone.trip);
  if (phone.trip?.at === "returned" && phone.trip !== restored) { setRestored(phone.trip); setQuery(phone.trip.query); }
  const results = sheet === "search" && query.trim().length >= 2 ? found : null;
  const [invites, setInvites] = React.useState<{ on: boolean; count: number | null }>({ on: phone.invite, count: null });
  const [prefs, setPrefs] = React.useState(phone.notifications?.prefs ?? null);
  const [leaving, setLeaving] = React.useState(false), [resetting, setResetting] = React.useState(false);
  const endpoint = `/api/communities/${encodeURIComponent(phone.slug)}/member-invite`;
  const go = (href: string) => { close(); router.push(href); };
  // The Forum's sort and the Events views live in this menu (founder decision, 18 Dec), so the chip rows stay as drawn.
  const pathname = usePathname(), params = useSearchParams(), here = pathname.split("/").pop();
  const sortHref = (sort: "new" | "best") => { const next = new URLSearchParams(params.toString()); next.delete("page"); next.delete("new"); if (sort === "best") next.set("sort", "best"); else next.delete("sort"); return next.size ? `${phone.base}/forum?${next}` : `${phone.base}/forum`; };
  const monthHref = () => { const now = new Date(); return `${phone.base}/events?view=calendar&month=${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`; };
  React.useEffect(() => {
    if (sheet !== "search" || query.trim().length < 2) return;
    const controller = new AbortController(), timer = setTimeout(() => {
      fetch(`/api/communities/${encodeURIComponent(phone.slug)}/search?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => response.ok ? response.json() : null).then((data: SearchResult | null) => { if (!controller.signal.aborted) setResults(data); }).catch(() => {});
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [sheet, query, phone.slug]);

  async function inviteLink(method: "POST" | "PUT") {
    const response = await fetch(endpoint, { method });
    if (response.status === 409) setInvites({ on: false, count: null });
    if (!response.ok) throw new Error(response.status === 409 ? "off" : response.status === 429 ? "slow" : "failed");
    const result = await response.json() as { url: string; count: number };
    setInvites({ on: true, count: result.count });
    return result.url;
  }
  const inviteError = (error: unknown) => x(error instanceof Error && error.message === "off" ? "inviteOff" : error instanceof Error && error.message === "slow" ? "inviteSlow" : "copyFailed");
  async function copyInvite() {
    try {
      if (invites.on) { const result = await copyFetchedText(inviteLink("POST")); if (result === "failed") notify.error(x("copyFailed")); else notify.success(x("inviteCopied")); }
      else if (phone.link) { const result = await copyText(phone.link); if (result === "failed") notify.error(x("copyFailed")); else notify.success(x("copied")); }
    } catch (error) { notify.error(inviteError(error)); }
  }
  async function resetInvite() {
    try { const url = await inviteLink("PUT"); notify.success(x((await copyText(url)) === "copied" ? "inviteResetCopied" : "inviteReset")); } catch (error) { return inviteError(error); }
  }
  async function leave() {
    const response = await fetch(`/api/communities/${encodeURIComponent(phone.slug)}/leave`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (!response?.ok) return x("leaveFailed");
    rememberCommunityReturn(phone.slug, null);
    router.replace(phone.back.href); router.refresh();
  }
  async function savePref(next: Partial<NotificationPrefs>) {
    if (!prefs) return;
    const merged = { ...prefs, ...next }, before = prefs;
    setPrefs(merged);
    const response = await fetch(`/api/communities/${encodeURIComponent(phone.slug)}/notifications/preferences`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ replies: merged.replies, likes: merged.likes, announcements: merged.announcements, muted: merged.muted }) }).catch(() => null);
    if (!response?.ok) { setPrefs(before); notify.error(t("saveFailed")); } else router.refresh();
  }

  const productId = sheet?.startsWith("product:") ? sheet.slice(8) : null, product = productId ? phone.products.find((item) => item.id === productId) : null;
  const profileId = sheet?.startsWith("profile:") ? sheet.slice(8) : null, person = profileId ? phone.members.find((member) => member.userId === profileId) : null;
  const rows = phone.members.filter((member) => searchIncludes(member.name, filter));
  const roleLabel = (role: string) => roles(role as "owner");
  const notificationsOn = prefs ? prefs.announcements && !prefs.muted : false;
  const link = phone.link && !invites.on ? phone.link : null;

  return <>
    <PhoneSheet open={sheet === "menu"} onOpenChange={(open) => !open && close()} title={phone.name} closeLabel={t("close")}>
      {here === "forum" && <>
        <Row icon="forum" title={t("sheet.sortNew")} desc={params.get("sort") === "best" ? undefined : t("sheet.current")} onClick={() => go(sortHref("new"))} />
        <Row icon="announce" title={t("sheet.sortBest")} desc={params.get("sort") === "best" ? t("sheet.current") : undefined} onClick={() => go(sortHref("best"))} />
      </>}
      {here === "events" && <>
        <Row icon="calendar" title={t("sheet.upcomingEvents")} onClick={() => go(`${phone.base}/events`)} />
        <Row icon="clock" title={t("sheet.pastEvents")} onClick={() => go(`${phone.base}/events?filter=past`)} />
        <Row icon="calendar" title={t("sheet.monthCalendar")} onClick={() => go(monthHref())} />
        <Row icon="link" title={t("sheet.calendarSync")} onClick={() => go(`/account/preferences/calendar?from=${encodeURIComponent(phone.slug)}`)} />
      </>}
      {/* Every section of the computer's rail has its way in here (founder, 24 Dec 2026). */}
      {phone.classroom && <Row icon="course" title={t("sheet.classroom")} onClick={() => go(`${phone.base}/classroom`)} />}
      {phone.live && <Row icon="video" title={t("sheet.live")} onClick={() => go(`/communities/${encodeURIComponent(phone.slug)}/live`)} />}
      {phone.points && <Row icon="trophy" title={t("sheet.points")} onClick={() => go(`${phone.base}/points`)} />}
      <Row icon="people" title={t("sheet.members")} onClick={() => setSheet("members")} />
      <Row icon="box" title={t("tabs.products")} desc={t("attached", { count: phone.products.length })} onClick={() => go(`${phone.base}/products`)} />
      <Row icon="home" title={t("menuPage")} onClick={() => go(`${phone.base}/home`)} />
      <Row icon="shield" title={t("sheet.rules")} onClick={() => setSheet("rules")} />
      {(invites.on || phone.link) && <Row icon="link" title={t("sheet.invite")} onClick={() => setSheet("invite")} />}
      {prefs && <Row icon="forum" title={t("sheet.activity")} desc={phone.notifications?.unread ? t("sheet.activityUnread", { count: phone.notifications.unread }) : undefined} onClick={() => setSheet("activity")} />}
      {prefs && <Row icon="bell" title={t("sheet.notifications")} desc={notificationsOn ? t("notifyOn") : t("notifyOff")} onClick={() => setSheet("notifications")} />}
      <Row icon="forum" title={x("answers")} onClick={() => go(`/communities/${encodeURIComponent(phone.slug)}/answers`)} />
      {phone.canManage && <Row icon="edit" title={t("manageProducts")} desc={t("hostControls")} onClick={() => setSheet("manage")} />}
      {phone.canSetUp && <Row icon="edit" title={t("manageCommunity")} onClick={() => go(`/account/communities/manage/${encodeURIComponent(phone.slug)}`)} />}
      {phone.moderation !== null && <Row icon="shield" title={t("sheet.moderation")} desc={phone.moderation ? t("sheet.toReview", { count: phone.moderation }) : undefined} onClick={() => go(`${phone.base}/moderation`)} />}
      {phone.canLeave && <Row icon="close" title={x("leave")} onClick={() => { close(); setLeaving(true); }} trailing={<span />} />}
      <Row icon="back" title={phone.back.label} onClick={() => go(phone.back.href)} />
    </PhoneSheet>

    <PhoneSheet open={Boolean(productId)} onOpenChange={(open) => !open && close()} title={product ? o(product.kind) : ""} closeLabel={t("close")}>
      {productId && <ProductSheet key={productId} id={productId} setSheet={setSheet} />}
    </PhoneSheet>

    <PhoneSheet open={sheet === "manage"} onOpenChange={(open) => !open && close()} title={t("manageProducts")} closeLabel={t("close")}>
      {sheet === "manage" && <ManageSheet setSheet={setSheet} />}
    </PhoneSheet>

    <PhoneSheet open={sheet === "members"} onOpenChange={(open) => !open && close()} title={t("sheet.members")} closeLabel={t("close")}>
      <div className="cp-search"><Ic name="search" /><input className="cp-field" type="search" aria-label={t("searchMembers")} placeholder={t("searchMembers")} value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
      {rows.length ? rows.map((member) => <button key={member.userId} type="button" className="cp-item cp-btn" onClick={() => setSheet(`profile:${member.userId}`)}>
        <Ava id={member.userId} name={member.name} /><span className="cp-grow"><strong>{member.name}</strong></span><span className="cp-tag">{roleLabel(member.role)}</span><Ic name="right" /></button>)
        : <p className="cp-p">{t("noMembers")}</p>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(profileId)} onOpenChange={(open) => !open && close()} title={t("sheet.profile")} closeLabel={t("close")}>
      {person && <>
        <div className="cp-row" style={{ margin: "22px 0" }}><Ava id={person.userId} name={person.name} /><div><h3 className="cp-h2">{person.name}</h3><small className="cp-small">{t("profileLine", { role: roleLabel(person.role), name: phone.name })}</small></div></div>
        {person.userId === phone.me ? <p className="cp-p">{t("yourProfile")}</p>
          : phone.chat && <Link href={`/communities/${encodeURIComponent(phone.slug)}/messages?to=${person.userId}`} prefetch={false} className="cp-btn cp-primary cp-full" onClick={close}><Ic name="mail" />{t("sendMessage")}</Link>}
        <button type="button" className="cp-btn cp-secondary cp-full" onClick={() => setSheet("members")}>{t("viewMembers")}</button>
      </>}
    </PhoneSheet>

    <PhoneSheet open={sheet === "rules"} onOpenChange={(open) => !open && close()} title={t("rulesTitle")} closeLabel={t("close")}>
      {phone.rules.length ? phone.rules.map((rule, index) => <div key={index} className="cp-rule"><p className="cp-p" style={{ color: "var(--cp-ink)" }}>{rule}</p></div>) : <p className="cp-p">{t("noRules")}</p>}
      <button type="button" className="cp-btn cp-primary cp-full" onClick={close}>{t("done")}</button>
    </PhoneSheet>

    <PhoneSheet open={sheet === "invite"} onOpenChange={(open) => !open && close()} title={t("inviteTitle")} closeLabel={t("close")}>
      {link ? <input readOnly className="cp-field" aria-label={t("invitePath")} value={link} onClick={(event) => event.currentTarget.select()} /> : <p className="cp-p">{t("inviteOwn")}</p>}
      <button type="button" className="cp-btn cp-primary cp-full" onClick={() => void copyInvite()}><Ic name="copy" />{invites.on ? x("copyInvite") : t("copyPath")}</button>
      {invites.on && <button type="button" className="cp-btn cp-secondary cp-full" onClick={() => { close(); setResetting(true); }}>{x("resetInvite")}</button>}
      {invites.count !== null && <small className="cp-small" style={{ marginTop: 15 }}>{x("inviteCount", { count: invites.count })}</small>}
    </PhoneSheet>

    <PhoneSheet open={sheet === "activity"} onOpenChange={(open) => !open && close()} title={t("sheet.activity")} closeLabel={t("close")} full>
      <ActivityList slug={phone.slug} active={sheet === "activity"} go={go} />
    </PhoneSheet>

    <PhoneSheet open={sheet === "notifications"} onOpenChange={(open) => !open && close()} title={t("sheet.notifications")} closeLabel={t("close")}>
      {prefs && <>
        {([["announcements", t("notifyAnnouncements")], ["replies", t("notifyReplies")], ["likes", t("notifyLikes")]] as const).map(([key, label]) => <div key={key} className="cp-between" style={{ marginBottom: 14 }}>
          <div className="cp-grow"><h3 className="cp-h3">{label}</h3><small className="cp-small">{prefs[key] ? t("notifyEnabled") : t("notifyMuted")}</small></div>
          <Switch checked={prefs[key]} aria-label={label} onCheckedChange={(on) => void savePref({ [key]: on })} />
        </div>)}
        <div className="cp-between" style={{ marginBottom: 14 }}>
          <div className="cp-grow"><h3 className="cp-h3">{n("title")}</h3><small className="cp-small">{n(prefs.email)}</small></div>
          <EmailFrequencyDialog slug={phone.slug} value={prefs.email} />
        </div>
        <button type="button" className="cp-btn cp-secondary cp-full" onClick={() => setSheet("menu")}>{t("backToMenu")}</button>
      </>}
    </PhoneSheet>

    <PhoneSheet open={sheet === "search"} onOpenChange={(open) => !open && close()} title={t("searchTitle")} closeLabel={t("close")}>
      <div className="cp-search"><Ic name="search" /><input className="cp-field" type="search" autoFocus aria-label={t("searchTitle")} placeholder={t("searchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <div aria-live="polite">
        {results && (() => {
          const groups = [
            [t("groups.products"), results.products.map((item) => <Row key={item.id} icon={item.icon} title={item.title} onClick={() => setSheet(`product:${item.id}`)} />)],
            [t("groups.channels"), results.channels.map((item) => <Row key={item.id} icon="chat" title={item.name} onClick={() => go(`/communities/${encodeURIComponent(phone.slug)}/chat?channel=${item.id}`)} />)],
            [t("groups.forum"), results.posts.map((item) => <Row key={item.id} icon="forum" title={item.title} onClick={() => { const href = `/communities/${encodeURIComponent(phone.slug)}/posts/${item.id}`; phone.openedFromSearch(href, query); go(href); }} />)],
            [t("groups.events"), results.events.map((item) => <Row key={item.id} icon="calendar" title={item.title} onClick={() => go(`${phone.base}/events/${item.id}`)} />)],
            [t("groups.members"), results.members.map((item) => <Row key={item.id} icon="people" title={item.name} onClick={() => setSheet(`profile:${item.id}`)} />)],
          ] as const;
          const shown = groups.filter(([, items]) => items.length);
          return shown.length ? shown.map(([title, items]) => <React.Fragment key={title}><Section title={title} />{items}</React.Fragment>) : <p className="cp-p">{t("noResults")}</p>;
        })()}
      </div>
    </PhoneSheet>

    {invites.on && <ConfirmDialog open={resetting} onOpenChange={setResetting} tone="neutral" title={x("resetInviteTitle")} description={x("resetInviteBody")} cancelLabel={x("cancel")} confirmLabel={x("resetInviteConfirm")} onConfirm={resetInvite} />}
    {phone.canLeave && <ConfirmDialog open={leaving} onOpenChange={setLeaving} tone="destructive" title={x("leaveTitle", { name: phone.name })} description={x("leaveBody")} cancelLabel={x("cancel")} confirmLabel={x("leave")} onConfirm={leave} />}
  </>;
}


/** The community's own activity (replies, likes, the host queue): the notification list of the desktop bell, loaded when the sheet opens. Opening a row marks it read. */
function ActivityList({ slug, active, go }: { slug: string; active: boolean; go: (href: string) => void }) {
  const t = useTranslations("CommunityNotifications"), format = useFormatter(), router = useRouter(), failure = useFailure();
  const [items, setItems] = React.useState<NotificationView[] | null>(null), [failed, setFailed] = React.useState(false);
  const base = `/api/communities/${encodeURIComponent(slug)}/notifications`;
  React.useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void fetch(base, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) { setFailed(true); setItems([]); return; }
      const data = await response.json() as { items: NotificationView[] };
      setItems(data.items); setFailed(false);
      void fetch(`${base}/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [] }) });
    }).catch(() => { if (!controller.signal.aborted) { setFailed(true); setItems([]); } });
    return () => controller.abort();
  }, [active, base]);
  const name = (item: NotificationView) => item.actorName?.trim() || t("someone");
  const line = (item: NotificationView) => t(`summary.${summaryKey(item)}` as "summary.reply", { name: name(item), others: Math.max(0, item.count - 1), count: item.count });
  async function open(item: NotificationView) {
    if (item.kind !== "announcement" && !item.read) await fetch(`${base}/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [item.id] }) }).catch(() => null);
    go(notificationHref(slug, item)); router.refresh();
  }
  async function markAll() {
    const response = await fetch(`${base}/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: null }) }).catch(() => null);
    if (!response?.ok) { failure("allRead", () => void markAll()); return; }
    worked("allRead");
    setItems((list) => list?.map((item) => ({ ...item, read: true })) ?? list); router.refresh();
  }
  if (items === null) return <p className="cp-p" role="status">{t("loading")}</p>;
  if (failed) return <p className="cp-p" role="alert">{t("empty")}</p>;
  if (items.length === 0) return <p className="cp-p">{t("empty")}</p>;
  return <>
    <button type="button" className="cp-btn cp-secondary cp-full" disabled={items.every((item) => item.read)} onClick={() => void markAll()}>{t("markAllRead")}</button>
    {items.map((item) => <button key={item.id} type="button" className="cp-item" onClick={() => void open(item)}>
      <Ava id={item.actorUserId ?? item.id} name={name(item)} />
      <span className="cp-grow"><strong>{line(item)}</strong><small className="cp-small">{format.relativeTime(new Date(item.createdAt), new Date())}</small></span>
      {!item.read && <span className="cp-dot" aria-label={t("unread")} />}
    </button>)}
  </>;
}
