"use client";
import { useEffect, useRef, useState } from "react";
import { MapBoundary } from "./map-boundary";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Church, List, LocateFixed, Search, SlidersHorizontal } from "lucide-react";
import { EarlyTap } from "@/components/early-tap";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DesktopListHeader } from "@/components/list-header";
import { DirectoryAdd, type DirectoryAdds } from "./directory-add";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { AppTile } from "@/components/phone-nav/app-dock";
import { ResponsivePanel } from "@/components/responsive-panel";
import { request } from "@/hooks/use-request";
import type { FollowedMinistry } from "@/server/follows";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useMyRequests } from "@/components/inquiries/my-requests";
import { RequestCard } from "@/components/inquiries/request-card";
import { EmptyState } from "@/components/empty-state";
import { streetsConfigured, useMapStyle } from "@/components/map/use-map-style";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SheetPanel, ToolRow, ToolRows, ToolScreen, sheetPrimary, sheetSecondary } from "@/components/personal/tool-screen";
import { hasStreets } from "@/lib/map-style";
import { languageName } from "@/lib/discover-ui";
import { languageCodes } from "@/lib/language-codes";
import { accessibilityOptions, denominations } from "@/lib/ministry-profile";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Box, Narrowed, Position } from "./churches-map";
import { searchIncludes } from "@/lib/search-fold";

// A new loader each time: "Try again" after a failed download asks for the map afresh.
const loadMap = () => dynamic(() => import("./churches-map"), { ssr: false });
const tile = { icon: Church, tone: "teal" as const };
const world: Box = { west: -180, south: -90, east: 180, north: 90 };
/** A ministry's own public picture (its page photo), the church tile while there is none or it does not load. */
function MinistryPicture({ handle, className }: { handle: string; className: string }) {
  return <Avatar className={`${className} after:hidden`}>
    <AvatarImage src={`/@${encodeURIComponent(handle)}/photo`} alt="" className="rounded-[inherit] object-cover" />
    <AvatarFallback className="rounded-[inherit] bg-transparent"><AppTile app={tile} className={className} /></AvatarFallback>
  </Avatar>;
}
/** Nearby pages read for distances: the closest 80 churches with a pin. */
const pages = 4;

/** What a row and the search need, and nothing else of the church's profile is sent to the page. */
export type ChurchRow = { ministryId: string; name: string; following: boolean; denomination: string; places: string[] };
type Nearby = { ministryId: string; name: string; distanceKm: number | null; fields: { tradition?: unknown }; locations: { city: string; region: string | null }[] };
/** A button that lies on the map: solid in light and dark, like the zoom buttons. */
const onMap = "border border-border bg-background shadow-soft hover:bg-accent dark:bg-background dark:hover:bg-accent";
/** About 100 m: distances are shown to 0.1, so nothing finer leaves the device. */
const coarse = (value: number) => Math.round(value * 1000) / 1000;

/** Miles for people in the US and the UK, kilometres for everyone else, by the language and region of their browser. */
const usesMiles = () => /-(US|GB)\b/.test(typeof navigator === "undefined" ? "" : navigator.language);
/** The "within" choices, in km: 5, 15 and 50 of the person's own unit. */
const radii = () => [5, 15, 50].map((value) => usesMiles() ? value * 1.609344 : value);

type Spot = { ministryId: string; latitude: number; longitude: number };
/**
 * Where the churches a search matches are. The directory's own points for the whole world (a town finds its church too); where there are too many
 * to give one by one, the points of the churches with that name.
 */
async function spots(name: string, narrowed: Narrowed) {
  for (const only of [null, name]) {
    const response = await fetch("/api/public/churches/map", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ area: world, name: only, ...narrowed }) }).catch(() => null);
    if (!response?.ok) return [];
    const { points } = await response.json() as { points: Spot[] };
    if (points.length) return points;
  }
  return [];
}

/** Kilometres from the straight line, in the unit of the person's region. */
function distance(km: number, locale: string) {
  const miles = usesMiles();
  return new Intl.NumberFormat(locale, { style: "unit", unit: miles ? "mile" : "kilometer", maximumFractionDigits: 1 }).format(miles ? km / 1.609344 : km);
}

type Ask = ({ point: Position; radiusKm: number } | { area: Box; point?: Position }) & Narrowed;
/** Churches the database answered with, and where to go on from when there are more. */
type Found = { ask: Ask; items: Nearby[]; next: unknown };

/**
 * The nearby churches, nearest first, `pages` pages at a time. The position goes in the request body for this one question and is stored nowhere.
 * Null when nothing could be read.
 */
async function nearby(ask: Ask, from: unknown = null): Promise<Found | null> {
  const items: Nearby[] = [];
  let after: unknown = from;
  for (let page = 0; page < pages; page += 1) {
    const response = await fetch("/api/public/churches/nearby", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ask, after }) }).catch(() => null);
    if (!response?.ok) return page === 0 ? null : { ask, items, next: after };
    const result = await response.json() as { items: Nearby[]; next: unknown };
    items.push(...result.items);
    after = result.next;
    if (!after) break;
  }
  return { ask, items, next: after };
}

/** A row's logo, asked for only as the row comes into view (the avatar's own picture part asks for every one at once). The icon stays under it. */
function ListLogo({ ministryId }: { ministryId: string }) {
  return <Avatar aria-hidden="true" className="size-10"><AvatarFallback><Church className="size-5" /></AvatarFallback>
    {/* eslint-disable-next-line @next/next/no-img-element -- a same-origin redirect to a signed picture */}
    <img src={`/api/public/ministries/${ministryId}/profile/images/logo`} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full bg-card object-cover" onError={(event) => { event.currentTarget.hidden = true; }} ref={(node) => { if (node?.complete && node.naturalWidth === 0) node.hidden = true; }} />
  </Avatar>;
}

/**
 * Churches: the street map with every listed church, and the list (a panel beside the map on a wide screen, the shared drawer on a phone). A row is
 * the church's picture, name, denomination and, once the person shares where they are, the distance; it opens the church's page. Without a street map
 * the list is the whole screen.
 */
export function ChurchesScreen({ initial, others = [], ministers = false, adds = {} }: { initial: ChurchRow[]; /** Followed ministries that are not directory churches: shown under Following. */ others?: FollowedMinistry[]; /** The Ministers directory is open too: Filters offers it. */ ministers?: boolean; /** What the Plus offers this person. */ adds?: DirectoryAdds }) {
  const asked = useMyRequests(), requests = useTranslations("Requests"), offers = useTranslations("Accessibility");
  const [ChurchesMap, setChurchesMap] = useState(() => loadMap());
  const directories = useTranslations("Directories"), t = useTranslations("MyChurches"), shell = useTranslations("ComponentsAppShell"), locale = useLocale(), router = useRouter();
  // What is shown is the address (`?show=`), so it can be linked to and survives a reload.
  const shownAs = useSearchParams().get("show"), filter = shownAs === "following" || shownAs === "requests" ? shownAs : "all";
  const [text, setText] = useState("");
  const [listOpen, setListOpen] = useState(false), [failed, setFailed] = useState(false);
  const [position, setPosition] = useState<Position | null>(null), [close, setClose] = useState<Nearby[]>([]);
  const [locating, setLocating] = useState(false), [problem, setProblem] = useState(false);
  const [radius, setRadius] = useState<number | null>(null);
  // Where the person moved the map to, and the churches found there once they ask.
  const [looked, setLooked] = useState<Box | null>(null), [inArea, setInArea] = useState<Found | null>(null), [searching, setSearching] = useState(false);
  // The filters are asked of the database: the list then holds what it answers, and the map's marks the same.
  const [narrowed, setNarrowed] = useState<Narrowed>({}), [matched, setMatched] = useState<Found | null>(null), [more, setMore] = useState(false);
  const [filtering, setFiltering] = useState(false), fromList = useRef(false), asking = useRef(0), chosen = useRef<Narrowed>({});
  // What the list last showed successfully: a question that fails leaves it standing.
  const good = useRef<{ next: Narrowed; within: number | null; matched: Found | null; area: Found | null }>({ next: {}, within: null, matched: null, area: null });
  const [placed, setPlaced] = useState<{ name: string; points: Spot[] } | null>(null);
  const style = useMapStyle();
  // The map's frame is drawn from the server on: a list that turned into a map once the scripts loaded moved the chips under a tap.
  // Keep the map visible even when no church is listed yet; fall back to list-only only when streets are unconfigured or failed to load.
  const map = streetsConfigured && !failed && (!style || hasStreets(style));

  const wanted = text.trim().toLocaleLowerCase();
  // Typing waits a moment; then the map moves to what was found. Searching an area takes that back, so the map stays where it was put.
  const [sought, setSought] = useState("");
  useEffect(() => { const timer = setTimeout(() => setSought(wanted), 600); return () => clearTimeout(timer); }, [wanted]);
  useEffect(() => {
    if (!sought) return;
    let stale = false;
    void spots(sought, narrowed).then((points) => { if (!stale) setPlaced({ name: sought, points }); });
    return () => { stale = true; };
  }, [sought, narrowed]);
  // The first list is at most 200 churches; a nearby one beyond it joins once the person shares where they are.
  const answered = [...close, ...(matched?.items ?? []), ...(inArea?.items ?? [])];
  const far = new Map(answered.flatMap((church) => church.distanceKm == null ? [] : [[church.ministryId, church.distanceKm] as const]));
  const listed = new Set(initial.map((church) => church.ministryId));
  const extra = new Map(answered.map((church) => [church.ministryId, church]));
  const all: ChurchRow[] = [...initial, ...[...extra.values()].filter((church) => !listed.has(church.ministryId)).map((church) => ({
    ministryId: church.ministryId, name: church.name, following: false, denomination: typeof church.fields.tradition === "string" ? church.fields.tradition : "",
    places: church.locations.flatMap((location) => [location.city, location.region ?? ""]),
  }))];
  // Every choice in Filters counts: a language and two kinds of access are three. Distance is counted beside them.
  const narrowedBy = Object.values(narrowed).reduce<number>((count, value) => count + (Array.isArray(value) ? value.length : 1), 0);
  const onList = narrowedBy + (radius === null ? 0 : 1), anyFilter = onList > 0;
  // With a filter on, or after an area search, the list holds what the database answered.
  const held = inArea ?? (anyFilter ? matched ?? { items: [], next: null } : null);
  const within = held && new Set(held.items.map((church) => church.ministryId));
  const shown = all.filter((church) => (filter !== "following" || church.following)
    && (!within || within.has(church.ministryId))
    && (!wanted || [church.name, ...church.places].some((value) => searchIncludes(value, wanted))))
    .sort((a, b) => (far.get(a.ministryId) ?? Infinity) - (far.get(b.ministryId) ?? Infinity));
  const inList = new Set(shown.map((church) => church.ministryId));
  const found = wanted && wanted === sought && placed?.name === sought
    ? placed.points.filter((point) => inList.has(point.ministryId)).map((point): [number, number] => [point.longitude, point.latitude]) : null;
  const open = (id: string) => router.push(`/account/churches/${id}`);
  const [ministries, setMinistries] = useState(others), [openMinistry, setOpenMinistry] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  // Followed ministries have no place or profile facts, so a filter, a distance or an area leaves them out.
  const followedShown = filter === "following" && !anyFilter && !inArea ? ministries.filter((ministry) => !wanted || searchIncludes(ministry.name ?? "", wanted)) : [];
  const ministry = ministries.find((item) => item.tenantId === openMinistry) ?? null;
  async function unfollow(tenantId: string) {
    setBusy(true); setError("");
    const result = await request("/api/account/churches", { method: "POST", body: { tenantId, follow: false } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setMinistries((list) => list.filter((item) => item.tenantId !== tenantId)); setOpenMinistry(null);
  }

  /** Asks the browser where the person is; null when it cannot say. */
  function locate(): Promise<Position | null> {
    setProblem(false);
    if (!("geolocation" in navigator)) { setProblem(true); return Promise.resolve(null); }
    setLocating(true);
    return new Promise((resolve) => navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { latitude: coarse(coords.latitude), longitude: coarse(coords.longitude) };
        setPosition(point);
        void nearby({ point, radiusKm: 20_000 }).then((found) => { setClose(found?.items ?? []); setLocating(false); });
        resolve(point);
      },
      () => { setLocating(false); setProblem(true); resolve(null); },
      { timeout: 15_000 },
    ));
  }

  // "Requests" is offered only once the person has sent one; withdrawing the last one goes back to all churches.
  const view = filter === "requests" && !asked.requests.length ? "all" : filter;
  async function searchArea() {
    if (!looked) return;
    setSearching(true); setProblem(false); setRadius(null);
    // Searching an area looks for what is there, not for the name typed before.
    setText(""); setSought("");
    const found = await nearby({ area: looked, ...narrowed, ...(position ? { point: position } : {}) });
    setSearching(false);
    if (!found) { notify.error(t("areaFailed")); return; }
    good.current = { ...good.current, within: null, area: found };
    setInArea(found); setLooked(null);
    if (filter !== "all") router.replace("/account/churches", { scroll: false });
    // The list is a drawer on a phone; beside the map it is already in view.
    setListOpen(window.matchMedia("(max-width: 1023px)").matches);
  }
  async function narrow(next: Narrowed, within: number | null, from: Position | null = position) {
    const turn = ++asking.current;
    chosen.current = next; setNarrowed(next); setRadius(within); setInArea(null); setMatched(null);
    if (!Object.keys(next).length && within === null) { good.current = { next, within, matched: null, area: null }; return; }
    const answer = await nearby(within !== null && from ? { point: from, radiusKm: within, ...next } : { area: world, ...next, ...(from ? { point: from } : {}) });
    if (turn !== asking.current) return;
    if (!answer) {
      notify.error(t("filterFailed"));
      const last = good.current;
      chosen.current = last.next; setNarrowed(last.next); setRadius(last.within); setMatched(last.matched); setInArea(last.area);
      return;
    }
    good.current = { next, within, matched: answer, area: null };
    setMatched(answer);
  }
  const pick = (next: Narrowed, within: number | null = radius) => void narrow(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)), within);
  // A distance needs to know where the person is: the same tap asks, and a refusal leaves the chip as it was.
  async function pickDistance(within: number | null) {
    const from = within === null || position ? position : await locate();
    if (within !== null && !from) return;
    void narrow(chosen.current, within, from);
  }
  async function showMore() {
    const from = inArea ?? matched;
    if (!from?.next) return;
    const turn = asking.current;
    setMore(true);
    const answer = await nearby(from.ask, from.next);
    setMore(false);
    if (turn !== asking.current) return;
    if (!answer) { notify.error(t("filterFailed")); return; }
    const joined = { ...answer, items: [...from.items, ...answer.items] };
    if (inArea) setInArea(joined); else setMatched(joined);
  }
  /** The way out of an empty list: no search, filter, distance or chip. */
  function everything() {
    setText(""); setSought(""); void narrow({}, null);
    if (filter !== "all") router.replace("/account/churches", { scroll: false });
  }
  function filtersOpen(open: boolean) {
    // One drawer at a time on a phone: the list gives way and comes back.
    if (open) { fromList.current = listOpen; setListOpen(false); }
    else if (fromList.current) setListOpen(true);
    setFiltering(open);
  }
  // On a phone "Following" and "Requests" are told by the list, not the map: "Show results" opens it.
  function showResults() {
    if (view !== "all" && window.matchMedia("(max-width: 1023.98px)").matches) fromList.current = true;
    filtersOpen(false);
  }
  // Everything that narrows or changes the list is in Filters: what is shown, how far, and the facts.
  const chosenCount = onList + (view === "all" ? 0 : 1);
  const filterButton = <EarlyTap><PhoneRoundButton label={chosenCount ? t("filtersActive", { count: chosenCount }) : t("filters")} data-active={chosenCount > 0} data-church-filter-button="" onClick={() => filtersOpen(true)}>
    <SlidersHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></EarlyTap>;
  // Only the address changes, so it answers at once, also with no connection.
  const show = (next: string) => window.history.replaceState(null, "", next === "all" ? "/account/churches" : `/account/churches?show=${next}`);
  const search = (className: string) => <InputGroup className={cn("h-11 rounded-[12px]", className)}>
    <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
    <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11" />
  </InputGroup>;
  const locateButton = <EarlyTap><button type="button" className="flex min-h-11 shrink-0 items-center gap-2 self-start rounded-md px-1 text-sm font-medium text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50" disabled={locating} onClick={() => void locate()}>
    {locating ? <Spinner /> : <LocateFixed aria-hidden="true" className="size-4" />}{t("useLocation")}</button></EarlyTap>;
  const choices = view === "all" && inArea && <Button type="button" variant="outline" className="min-h-11" onClick={() => void narrow(chosen.current, radius)}>{t("showAll")}</Button>;
  const searchHere = looked && <Button type="button" variant="ghost" className={cn("min-h-11 rounded-full", onMap)} disabled={searching} onClick={() => void searchArea()}>
    {searching ? <Spinner /> : <Search aria-hidden="true" />}{t("searchArea")}</Button>;
  const problemNote = problem && <Alert variant="destructive" role="alert"><AlertDescription>{t("locationFailed")}</AlertDescription></Alert>;
  const rows = view === "requests"
    ? <ul className="space-y-3" data-my-requests="">{asked.requests.map((item) => <li key={item.id}><RequestCard request={item} title={initial.find((church) => church.ministryId === item.ministryId)?.name ?? requests("aChurch")} onWithdraw={asked.withdraw} /></li>)}</ul>
    : anyFilter && !inArea && matched === null ? <div aria-busy="true" className="flex justify-center py-6"><Spinner /></div>
    : shown.length === 0 && followedShown.length === 0 && !held?.next
    ? <EmptyState illustration="emptyChurches" title={t(filter === "following" && !wanted && !inArea ? "emptyFollowing" : all.length === 0 && !wanted && !anyFilter && !inArea ? "empty" : "emptyFiltered")}
      description={all.length === 0 && filter !== "following" && !wanted && !anyFilter && !inArea ? t("emptyDescription") : undefined}
      action={!choices && (narrowedBy > 0 || radius !== null || filter === "following" || wanted) ? <Button type="button" variant="outline" size="responsive" onClick={() => void everything()}>{t("clearFilters")}</Button> : undefined} />
    : <ToolRows label={t("title")}>{shown.map((church) => {
      const km = far.get(church.ministryId);
      return <ToolRow key={church.ministryId} app={tile} title={church.name} subtitle={church.denomination} href={`/account/churches/${church.ministryId}`}
        picture={<ListLogo ministryId={church.ministryId} />}
        data={{ "data-testid": "church-row", "data-following": church.following }}
        end={km == null ? <span /> : <span className="tabular-nums" data-church-distance="">{distance(km, locale)}</span>} />;
    })}
      {followedShown.map((item) => <ToolRow key={item.tenantId} app={tile} picture={item.name !== null && item.handle ? <MinistryPicture handle={item.handle} className="size-10 rounded-full" /> : undefined}
        title={item.name ?? t("noLongerPublic")} subtitle={item.handle ? t("handle", { handle: item.handle }) : t("noDetails")}
        onOpen={() => { setError(""); setListOpen(false); setOpenMinistry(item.tenantId); }} data={{ "data-testid": "ministry-row", "data-following": true }} />)}
    </ToolRows>;
  // Never a list cut short without saying so.
  const further = view !== "requests" && !!held?.next && <Button type="button" variant="outline" className="min-h-11" disabled={more} onClick={() => void showMore()}>{more && <Spinner />}{t("showMore")}</Button>;
  // Names come from the browser; the list is only read once the panel is open.
  const languages = filtering ? languageCodes.map((code) => [code, languageName(code, locale)] as const).sort((a, b) => a[1].localeCompare(b[1], locale)) : [];
  const day = (value: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, value)));

  return <div>
    <ToolScreen search={{ value: text, onChange: setText, label: t("search"), placeholder: t("searchShort") }} moreTitle={t("title")} trailing={<>{filterButton}<DirectoryAdd {...adds} /></>}>
      <h1 className="sr-only lg:hidden">{directories("title")}</h1>
      {/* The computer list header: title, then Search, Filters and Add in one row; the list and the map stand under it. */}
      <DesktopListHeader className="max-lg:hidden" title={directories("title")} search={{ value: text, onChange: setText, name: t("search"), placeholder: t("searchPlaceholder") }}
        onFilters={() => filtersOpen(true)} filtersOn={chosenCount > 0} add={<DirectoryAdd {...adds} labelled />} />
      <div className={cn("flex min-w-0 flex-col gap-4", map && "lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-5")}>
        {/* The list: beside the map from lg, the whole screen when there is no map. */}
        <div className={cn("flex min-w-0 flex-col gap-3 [&>*]:shrink-0", map && "max-lg:hidden lg:max-h-[calc(100dvh-8.125rem)] lg:overflow-y-auto")} data-church-list="">
          {view === "all" && !position && locateButton}
          {choices}
          {problemNote}
          {rows}
          {further}
        </div>
        {map && <div className={"relative h-[calc(100dvh-15rem)] min-h-80 overflow-hidden rounded-2xl border lg:h-[calc(100dvh-8.125rem)]"} data-church-map-all="">
          {!style ? <Skeleton className="absolute inset-0" /> : <MapBoundary message={t("mapFailed")} retryLabel={t("mapRetry")} failed={failed} onRetry={() => { setFailed(false); setChurchesMap(() => loadMap()); }}><ChurchesMap style={style} position={position} only={wanted || filter === "following" || radius !== null ? new Set(shown.map((church) => church.ministryId)) : null} onOpen={open} onLook={setLooked} found={found} narrowed={narrowed} radiusKm={radius} onError={() => setFailed(true)} /></MapBoundary>}
          <div className="absolute inset-x-3 top-3 z-10 flex justify-between gap-2 lg:hidden">
            <Button type="button" variant="ghost" className={cn("min-h-11 rounded-full", onMap)} aria-label={onList ? t("openListFiltered", { count: onList }) : undefined} onClick={() => setListOpen(true)}><List aria-hidden="true" />{t("openList")}
              {onList > 0 && <Badge aria-hidden="true" data-church-filter-count="" className="min-w-5 justify-center rounded-full px-1.5">{onList}</Badge>}</Button>
            <EarlyTap><Button type="button" variant="ghost" size="icon" className={cn("size-11 rounded-full", onMap)} aria-label={t("useLocation")} disabled={locating} onClick={() => void locate()}>
              {locating ? <Spinner /> : <LocateFixed aria-hidden="true" />}</Button></EarlyTap>
          </div>
          {searchHere && <div className="absolute inset-x-3 top-16 z-10 flex justify-center lg:top-3">{searchHere}</div>}
          {/* When no church is listed yet, keep the map visible with a small status note on both phone and desktop. */}
          {all.length === 0 && !wanted && !anyFilter && !inArea && filter === "all" && !held?.next && <p role="status" data-church-none="" className="pointer-events-none absolute left-1/2 top-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-full border bg-background px-4 py-2 text-center text-sm text-foreground shadow-soft">{t("empty")}</p>}
          {/* A search that matches nothing empties the map: say so, since the list is closed on a phone. */}
          {(wanted !== "" || filter === "following" || matched !== null) && shown.length === 0 && followedShown.length === 0 && !held?.next && <p role="status" data-church-none="" className="absolute inset-x-6 top-1/2 z-10 -translate-y-1/2 rounded-xl border bg-background px-4 py-3 text-center text-sm shadow-soft lg:hidden">{t(filter === "following" && !wanted ? "emptyFollowing" : "emptyFiltered")}</p>}
        </div>}
      </div>
    </ToolScreen>

    <ResponsivePanel open={filtering} onOpenChange={filtersOpen} title={t("filters")} name="data-church-filters" footer={<div className="grid grid-cols-2 gap-3">
      <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={!chosenCount} onClick={() => everything()}>{t("clear")}</Button>
      <Button type="button" className="min-h-11 rounded-full" onClick={showResults}>{t("showResults")}</Button>
    </div>}>
      <div className="flex flex-col gap-4">
        {ministers && <Field><FieldLabel htmlFor="churches-directory">{directories("label")}</FieldLabel>
          <NativeSelect id="churches-directory" className="min-h-11" value="churches" onChange={(event) => router.push(`/account/${event.target.value}`)}>
            <NativeSelectOption value="churches">{directories("churches")}</NativeSelectOption><NativeSelectOption value="ministers">{directories("ministers")}</NativeSelectOption>
          </NativeSelect></Field>}
        <Field><FieldLabel htmlFor="churches-show">{t("show")}</FieldLabel>
          <NativeSelect id="churches-show" className="min-h-11" value={view} onChange={(event) => show(event.target.value)}>
            {(["all", "following", ...(asked.requests.length ? ["requests" as const] : [])] as const).map((id) => <NativeSelectOption key={id} value={id}>{id === "requests" ? requests("title") : t(`chips.${id}`)}</NativeSelectOption>)}
          </NativeSelect></Field>
        <Field><FieldLabel htmlFor="churches-distance">{t("radiusLabel")}</FieldLabel>
          <NativeSelect id="churches-distance" className="min-h-11" value={radius ?? ""} onChange={(event) => void pickDistance(event.target.value === "" ? null : Number(event.target.value))}>
            <NativeSelectOption value="">{t("anyDistance")}</NativeSelectOption>{(filtering ? radii() : []).map((km) => <NativeSelectOption key={km} value={km} suppressHydrationWarning>{distance(km, locale)}</NativeSelectOption>)}
          </NativeSelect></Field>
        {/* A refused location puts the choice back: say why where it was made. */}
        {problemNote}
        <Field><FieldLabel htmlFor="churches-denomination">{t("denomination")}</FieldLabel>
          <NativeSelect id="churches-denomination" className="min-h-11" value={narrowed.denomination ?? ""} onChange={(event) => pick({ ...narrowed, denomination: event.target.value || undefined })}>
            <NativeSelectOption value="">{t("any")}</NativeSelectOption>{denominations.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
          </NativeSelect></Field>
        <Field><FieldLabel htmlFor="churches-day">{t("serviceDay")}</FieldLabel>
          <NativeSelect id="churches-day" className="min-h-11" value={narrowed.serviceDay ?? ""} onChange={(event) => pick({ ...narrowed, serviceDay: Number(event.target.value) || undefined })}>
            <NativeSelectOption value="">{t("any")}</NativeSelectOption>{[7, 1, 2, 3, 4, 5, 6].map((value) => <NativeSelectOption key={value} value={value} suppressHydrationWarning>{day(value)}</NativeSelectOption>)}
          </NativeSelect></Field>
        <Field><FieldLabel htmlFor="churches-language">{t("language")}</FieldLabel>
          <NativeSelect id="churches-language" className="min-h-11" value={narrowed.language ?? ""} onChange={(event) => pick({ ...narrowed, language: event.target.value || undefined })}>
            <NativeSelectOption value="">{t("any")}</NativeSelectOption>{languages.map(([code, label]) => <NativeSelectOption key={code} value={code}>{label}</NativeSelectOption>)}
          </NativeSelect></Field>
        <div role="group" aria-label={t("accessibility")}>
          <p className="text-sm font-medium">{t("accessibility")}</p>
          {accessibilityOptions.map((value) => <label key={value} htmlFor={`churches-${value}`} className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox id={`churches-${value}`} className="relative max-lg:after:absolute max-lg:after:-inset-[14px]" checked={narrowed.accessibility?.includes(value) ?? false} onCheckedChange={(on) => {
              const next = accessibilityOptions.filter((item) => item === value ? on === true : narrowed.accessibility?.includes(item));
              pick({ ...narrowed, accessibility: next.length ? next : undefined });
            }} />{offers(value)}</label>)}
        </div>
      </div>
    </ResponsivePanel>

    <PhoneSheet open={map && listOpen} onOpenChange={setListOpen}>
      <PhoneSheetContent title={t("title")} closeLabel={shell("phoneBack")} className="h-[80dvh]">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2 [&>*]:shrink-0" data-church-drawer="">
          <div className="flex items-center gap-1">{search("min-w-0 flex-1")}{filterButton}</div>
          {view === "all" && !position && locateButton}
          {choices}
          {problemNote}
          {rows}
          {further}
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
    <ResponsivePanel open={!!ministry} onOpenChange={(next) => { if (!next) { setOpenMinistry(null); setError(""); } }} title={t("ministryTitle")} name="data-ministry-detail">
      {/* The panel's own bottom padding is enough in the dialog. */}
      {ministry && <div className="flex flex-col gap-3 lg:-mb-2">
        <SheetPanel className="flex items-center gap-3 space-y-0">
          {ministry.name !== null && ministry.handle ? <MinistryPicture handle={ministry.handle} className="size-10 shrink-0 rounded-[12px]" /> : <AppTile app={tile} className="size-10 shrink-0 rounded-[12px] [&_svg]:size-6" />}
          <h2 className="min-w-0 text-[17px] font-semibold break-words">{ministry.name ?? t("noLongerPublic")}</h2>
        </SheetPanel>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        {ministry.handle && ministry.name !== null && <Button asChild className={sheetPrimary}><a href={`/@${encodeURIComponent(ministry.handle)}/ministry`}>{t("viewPage")}</a></Button>}
        <Button type="button" variant="secondary" className={`${sheetSecondary} bg-foreground/10 hover:bg-foreground/15`} disabled={busy} onClick={() => void unfollow(ministry.tenantId)}>{t("unfollow")}</Button>
      </div>}
    </ResponsivePanel>
  </div>;
}
