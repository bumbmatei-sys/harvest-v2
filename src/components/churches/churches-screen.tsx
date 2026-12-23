"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Church, List, LocateFixed, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { ChipRow } from "@/components/discover/discover-chips";
import { useMyRequests } from "@/components/inquiries/my-requests";
import { RequestCard } from "@/components/inquiries/request-card";
import { EmptyState } from "@/components/empty-state";
import { useMapStyle } from "@/components/map/use-map-style";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useApplicationSettings } from "@/components/personal/application-settings";
import { ToolRow, ToolRows, ToolScreen } from "@/components/personal/tool-screen";
import { hasStreets } from "@/lib/map-style";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Box, Position } from "./churches-map";

const ChurchesMap = dynamic(() => import("./churches-map"), { ssr: false });
const tile = { icon: Church, tone: "teal" as const };
/** Nearby pages read for distances: the closest 80 churches with a pin. */
const pages = 4;

/** What a row and the search need, and nothing else of the church's profile is sent to the page. */
export type ChurchRow = { ministryId: string; name: string; following: boolean; denomination: string; places: string[] };
type Nearby = { ministryId: string; name: string; distanceKm: number | null; fields: { tradition?: unknown }; locations: { city: string; region: string | null }[] };
/** A button that lies on the map: solid in light and dark, like the zoom buttons. */
const onMap = "border border-border bg-background shadow-soft hover:bg-accent dark:bg-background dark:hover:bg-accent";
/** About 100 m: distances are shown to 0.1, so nothing finer leaves the device. */
const coarse = (value: number) => Math.round(value * 1000) / 1000;

/** The "within" choices, in the person's own unit. */
const radii = (miles: boolean) => (miles ? [5, 15, 50].map((value) => value * 1.609344) : [10, 25, 100]);
const usesMiles = () => /-(US|GB|LR|MM)\b/.test(typeof navigator === "undefined" ? "" : navigator.language);

/** Kilometres from the straight line, in the unit of the person's region. */
function distance(km: number, locale: string) {
  const miles = usesMiles();
  return new Intl.NumberFormat(locale, { style: "unit", unit: miles ? "mile" : "kilometer", maximumFractionDigits: 1 }).format(miles ? km / 1.609344 : km);
}

/** The nearby churches, nearest first. The position goes in the request body for this one question and is stored nowhere. */
async function nearby(ask: { point: Position; radiusKm: number } | { area: Box; point?: Position }) {
  const found: Nearby[] = [];
  let after: unknown = null;
  for (let page = 0; page < pages; page += 1) {
    const response = await fetch("/api/public/churches/nearby", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ask, after }) }).catch(() => null);
    if (!response?.ok) return page === 0 ? null : found;
    const result = await response.json() as { items: Nearby[]; next: unknown };
    found.push(...result.items);
    after = result.next;
    if (!after) break;
  }
  return found;
}

/**
 * Churches: the street map with every listed church, and the list (a panel beside the map on a wide screen, the shared drawer on a phone). A row is
 * the church's picture, name, denomination and, once the person shares where they are, the distance; it opens the church's page. Without a street map
 * the list is the whole screen.
 */
export function ChurchesScreen({ initial, switcher }: { initial: ChurchRow[]; /** The Churches / Ministers chips, when both directories are open. */ switcher?: React.ReactNode }) {
  const asked = useMyRequests(), requests = useTranslations("Requests");
  const t = useTranslations("MyChurches"), shell = useTranslations("ComponentsAppShell"), settings = useApplicationSettings("churches"), locale = useLocale(), router = useRouter();
  const [filter, setFilter] = useState<"all" | "following" | "requests">("all"), [text, setText] = useState("");
  const [listOpen, setListOpen] = useState(false), [failed, setFailed] = useState(false);
  const [position, setPosition] = useState<Position | null>(null), [close, setClose] = useState<Nearby[]>([]);
  const [locating, setLocating] = useState(false), [problem, setProblem] = useState(false);
  const [radius, setRadius] = useState<number | null>(null);
  // Where the person moved the map to, and the churches found there once they ask.
  const [looked, setLooked] = useState<Box | null>(null), [inArea, setInArea] = useState<Nearby[] | null>(null), [searching, setSearching] = useState(false);
  const style = useMapStyle();
  const map = !!style && hasStreets(style) && !failed;

  const wanted = text.trim().toLocaleLowerCase();
  // The first list is at most 200 churches; a nearby one beyond it joins once the person shares where they are.
  const far = new Map(close.map((church) => [church.ministryId, church.distanceKm]));
  const listed = new Set(initial.map((church) => church.ministryId));
  const extra = new Map([...close, ...(inArea ?? [])].map((church) => [church.ministryId, church]));
  const all: ChurchRow[] = [...initial, ...[...extra.values()].filter((church) => !listed.has(church.ministryId)).map((church) => ({
    ministryId: church.ministryId, name: church.name, following: false, denomination: typeof church.fields.tradition === "string" ? church.fields.tradition : "",
    places: church.locations.flatMap((location) => [location.city, location.region ?? ""]),
  }))];
  const within = inArea && new Set(inArea.map((church) => church.ministryId));
  const shown = all.filter((church) => (filter !== "following" || church.following)
    && (!within || within.has(church.ministryId))
    && (radius === null || (far.get(church.ministryId) ?? Infinity) <= radius)
    && (!wanted || [church.name, ...church.places].some((value) => value.toLocaleLowerCase().includes(wanted))))
    .sort((a, b) => (far.get(a.ministryId) ?? Infinity) - (far.get(b.ministryId) ?? Infinity));
  const open = (id: string) => router.push(`/account/churches/${id}`);

  function locate() {
    setProblem(false);
    if (!("geolocation" in navigator)) { setProblem(true); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { latitude: coarse(coords.latitude), longitude: coarse(coords.longitude) };
        setPosition(point);
        void nearby({ point, radiusKm: 20_000 }).then((found) => { setClose(found ?? []); setLocating(false); });
      },
      () => { setLocating(false); setProblem(true); },
      { timeout: 15_000 },
    );
  }

  // "Requests" is offered only once the person has sent one; withdrawing the last one goes back to all churches.
  const view = filter === "requests" && !asked.requests.length ? "all" : filter;
  async function searchArea() {
    if (!looked) return;
    setSearching(true); setProblem(false); setRadius(null);
    const found = await nearby({ area: looked, ...(position ? { point: position } : {}) });
    setSearching(false);
    if (!found) { notify.error(t("areaFailed")); return; }
    setInArea(found); setLooked(null); setFilter("all");
    // The list is a drawer on a phone; beside the map it is already in view.
    setListOpen(window.matchMedia("(max-width: 1023px)").matches);
  }
  const chips = (["all", "following", ...(asked.requests.length ? ["requests" as const] : [])] as const).map((id) => ({ id, label: id === "requests" ? requests("title") : t(`chips.${id}`), active: view === id, onSelect: () => setFilter(id) }));
  const search = (className: string) => <InputGroup className={cn("h-11 rounded-[12px]", className)}>
    <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
    <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11" />
  </InputGroup>;
  const locateButton = <button type="button" className="flex min-h-11 shrink-0 items-center gap-2 self-start rounded-md px-1 text-sm font-medium text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50" disabled={locating} onClick={locate}>
    {locating ? <Spinner /> : <LocateFixed aria-hidden="true" className="size-4" />}{t("useLocation")}</button>;
  const narrow = view === "all" && <>
    {position && close.length > 0 && <ChipRow label={t("radiusLabel")} labelHidden className="mx-0 px-0" chips={[null, ...radii(usesMiles())].map((km) => ({ id: String(km), label: km === null ? t("anyDistance") : distance(km, locale), active: radius === km, onSelect: () => setRadius(km) }))} />}
    {inArea && <Button type="button" variant="outline" className="min-h-11" onClick={() => setInArea(null)}>{t("showAll")}</Button>}
  </>;
  const searchHere = looked && <Button type="button" variant="ghost" className={cn("min-h-11 rounded-full", onMap)} disabled={searching} onClick={() => void searchArea()}>
    {searching ? <Spinner /> : <Search aria-hidden="true" />}{t("searchArea")}</Button>;
  const problemNote = problem && <Alert variant="destructive" role="alert"><AlertDescription>{t("locationFailed")}</AlertDescription></Alert>;
  const rows = view === "requests"
    ? <ul className="space-y-3" data-my-requests="">{asked.requests.map((item) => <li key={item.id}><RequestCard request={item} title={initial.find((church) => church.ministryId === item.ministryId)?.name ?? requests("aChurch")} onWithdraw={asked.withdraw} /></li>)}</ul>
    : shown.length === 0
    ? <EmptyState icon={Church} size="compact" title={t(all.length === 0 ? "empty" : filter === "following" && !wanted && !inArea ? "emptyFollowing" : "emptyFiltered")} description={all.length === 0 ? t("emptyDescription") : undefined} />
    : <ToolRows label={t("title")}>{shown.map((church) => {
      const km = far.get(church.ministryId);
      return <ToolRow key={church.ministryId} app={tile} title={church.name} subtitle={church.denomination} href={`/account/churches/${church.ministryId}`}
        picture={<Avatar aria-hidden="true" className="size-10"><AvatarImage src={`/api/public/ministries/${church.ministryId}/profile/images/logo`} alt="" className="object-cover" /><AvatarFallback><Church className="size-5" /></AvatarFallback></Avatar>}
        data={{ "data-testid": "church-row", "data-following": church.following }}
        end={km == null ? <span /> : <span className="tabular-nums" data-church-distance="">{distance(km, locale)}</span>} />;
    })}</ToolRows>;
  const chipRow = <ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" />;

  return <div>
    <ToolScreen search={{ value: text, onChange: setText, label: t("search"), placeholder: t("searchPlaceholder") }} more={[settings]} moreTitle={t("title")}>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
        {switcher}
      </div>
      <div className={cn("flex min-w-0 flex-col gap-4", map && "lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-5")}>
        {/* The list: beside the map from lg, the whole screen when there is no map. */}
        <div className={cn("flex min-w-0 flex-col gap-3 [&>*]:shrink-0", map && "max-lg:hidden lg:max-h-[calc(100dvh-7.625rem)] lg:overflow-y-auto")} data-church-list="">
          {search("max-lg:hidden shrink-0")}
          {chipRow}
          {view === "all" && locateButton}
          {narrow}
          {problemNote}
          {rows}
        </div>
        {map && <div className={cn("relative min-h-80 overflow-hidden rounded-2xl border lg:h-[calc(100dvh-7.625rem)]", switcher ? "h-[calc(100dvh-18.5rem)]" : "h-[calc(100dvh-15rem)]")} data-church-map-all="">
          <ChurchesMap style={style} position={position} only={wanted || filter === "following" || radius !== null ? new Set(shown.map((church) => church.ministryId)) : null} onOpen={open} onLook={setLooked} onError={() => setFailed(true)} />
          <div className="absolute inset-x-3 top-3 z-10 flex justify-between gap-2 lg:hidden">
            <Button type="button" variant="ghost" className={cn("min-h-11 rounded-full", onMap)} onClick={() => setListOpen(true)}><List aria-hidden="true" />{t("openList")}</Button>
            <Button type="button" variant="ghost" size="icon" className={cn("size-11 rounded-full", onMap)} aria-label={t("useLocation")} disabled={locating} onClick={locate}>
              {locating ? <Spinner /> : <LocateFixed aria-hidden="true" />}</Button>
          </div>
          {searchHere && <div className="absolute inset-x-3 top-16 z-10 flex justify-center lg:top-3">{searchHere}</div>}
          {/* A search that matches nothing empties the map: say so, since the list is closed on a phone. */}
          {(wanted !== "" || filter === "following") && shown.length === 0 && <p role="status" data-church-none="" className="absolute inset-x-6 top-1/2 z-10 -translate-y-1/2 rounded-xl border bg-background px-4 py-3 text-center text-sm shadow-soft lg:hidden">{t(filter === "following" && !wanted ? "emptyFollowing" : "emptyFiltered")}</p>}
        </div>}
      </div>
    </ToolScreen>

    <PhoneSheet open={map && listOpen} onOpenChange={setListOpen}>
      <PhoneSheetContent title={t("title")} closeLabel={shell("phoneBack")} className="h-[80dvh]">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2 [&>*]:shrink-0" data-church-drawer="">
          {search("")}
          {chipRow}
          {view === "all" && locateButton}
          {narrow}
          {problemNote}
          {rows}
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
