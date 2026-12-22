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
import { EmptyState } from "@/components/empty-state";
import { useMapStyle } from "@/components/map/use-map-style";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useApplicationSettings } from "@/components/personal/application-settings";
import { ToolRow, ToolRows, ToolScreen } from "@/components/personal/tool-screen";
import { hasStreets } from "@/lib/map-style";
import { cn } from "@/lib/utils";
import type { PersonalChurch } from "@/server/personal-churches";
import type { Position } from "./churches-map";

const ChurchesMap = dynamic(() => import("./churches-map"), { ssr: false });
const tile = { icon: Church, tone: "teal" as const };
/** Nearby pages read for distances: the closest 80 churches with a pin. */
const pages = 4;

/** Kilometres from the straight line, in the unit of the person's region. */
function distance(km: number, locale: string) {
  const miles = /-(US|GB|LR|MM)\b/.test(typeof navigator === "undefined" ? "" : navigator.language);
  return new Intl.NumberFormat(locale, { style: "unit", unit: miles ? "mile" : "kilometer", maximumFractionDigits: 1 }).format(miles ? km / 1.609344 : km);
}

/** How far each nearby church is from the person. The position goes in the request body for this one question and is stored nowhere. */
async function distances(point: Position) {
  const found = new Map<string, number>();
  let after: unknown = null;
  for (let page = 0; page < pages; page += 1) {
    const response = await fetch("/api/public/churches/nearby", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ point, radiusKm: 20_000, after }) }).catch(() => null);
    if (!response?.ok) return found;
    const result = await response.json() as { items: { ministryId: string; distanceKm: number | null }[]; next: unknown };
    for (const item of result.items) if (item.distanceKm != null) found.set(item.ministryId, item.distanceKm);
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
export function ChurchesScreen({ initial }: { initial: PersonalChurch[] }) {
  const t = useTranslations("MyChurches"), shell = useTranslations("ComponentsAppShell"), settings = useApplicationSettings("churches"), locale = useLocale(), router = useRouter();
  const [filter, setFilter] = useState<"all" | "following">("all"), [text, setText] = useState("");
  const [listOpen, setListOpen] = useState(false), [failed, setFailed] = useState(false);
  const [position, setPosition] = useState<Position | null>(null), [far, setFar] = useState(() => new Map<string, number>());
  const [locating, setLocating] = useState(false), [problem, setProblem] = useState(false);
  const style = useMapStyle();
  const map = !!style && hasStreets(style) && !failed;

  const wanted = text.trim().toLocaleLowerCase();
  const shown = initial.filter((church) => (filter === "all" || church.following)
    && (!wanted || [church.name, ...church.locations.flatMap((location) => [location.city, location.region ?? ""])].some((value) => value.toLocaleLowerCase().includes(wanted))))
    .sort((a, b) => (far.get(a.ministryId) ?? Infinity) - (far.get(b.ministryId) ?? Infinity));
  const open = (id: string) => router.push(`/account/churches/${id}`);

  function locate() {
    setProblem(false);
    if (!("geolocation" in navigator)) { setProblem(true); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { latitude: coords.latitude, longitude: coords.longitude };
        setPosition(point);
        void distances(point).then((found) => { setFar(found); setLocating(false); });
      },
      () => { setLocating(false); setProblem(true); },
      { timeout: 15_000 },
    );
  }

  const chips = (["all", "following"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  const search = (className: string) => <InputGroup className={cn("h-11 rounded-[12px]", className)}>
    <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
    <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11" />
  </InputGroup>;
  const locateButton = <Button type="button" variant="ghost" className="min-h-11 self-start px-2 text-primary" disabled={locating} onClick={locate}>
    {locating ? <Spinner /> : <LocateFixed aria-hidden="true" />}{t("useLocation")}</Button>;
  const problemNote = problem && <Alert variant="destructive" role="alert"><AlertDescription>{t("locationFailed")}</AlertDescription></Alert>;
  const rows = shown.length === 0
    ? <EmptyState icon={Church} size="compact" title={t(initial.length === 0 ? "empty" : filter === "following" && !wanted ? "emptyFollowing" : "emptyFiltered")} description={initial.length === 0 ? t("emptyDescription") : undefined} />
    : <ToolRows label={t("title")}>{shown.map((church) => {
      const km = far.get(church.ministryId), denomination = typeof church.fields.tradition === "string" ? church.fields.tradition : "";
      return <ToolRow key={church.ministryId} app={tile} title={church.name} subtitle={denomination} href={`/account/churches/${church.ministryId}`}
        picture={<Avatar aria-hidden="true" className="size-10"><AvatarImage src={`/api/public/ministries/${church.ministryId}/profile/images/logo`} alt="" className="object-cover" /><AvatarFallback><Church className="size-5" /></AvatarFallback></Avatar>}
        data={{ "data-testid": "church-row", "data-following": church.following }}
        end={km === undefined ? <span /> : <span className="tabular-nums" data-church-distance="">{distance(km, locale)}</span>} />;
    })}</ToolRows>;
  const chipRow = <ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" />;

  return <div>
    <ToolScreen search={{ value: text, onChange: setText, label: t("search"), placeholder: t("searchPlaceholder") }} more={[settings]} moreTitle={t("title")}>
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
      <div className={cn("flex min-w-0 flex-col gap-4", map && "lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-5")}>
        {/* The list: beside the map from lg, the whole screen when there is no map. */}
        <div className={cn("flex min-w-0 flex-col gap-3", map && "max-lg:hidden lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto")} data-church-list="">
          {search("max-lg:hidden shrink-0")}
          {chipRow}
          {locateButton}
          {problemNote}
          {rows}
        </div>
        {map && <div className="relative h-[calc(100dvh-15rem)] min-h-80 overflow-hidden rounded-2xl border lg:h-[calc(100dvh-9rem)]" data-church-map-all="">
          <ChurchesMap style={style} position={position} name={wanted ? text.trim() : ""} only={filter === "following" ? new Set(shown.map((church) => church.ministryId)) : null} onOpen={open} onError={() => setFailed(true)} />
          <div className="absolute inset-x-3 top-3 z-10 flex justify-between gap-2 lg:hidden">
            <Button type="button" variant="outline" className="min-h-11 rounded-full bg-card shadow-soft" onClick={() => setListOpen(true)}><List aria-hidden="true" />{t("openList")}</Button>
            <Button type="button" variant="outline" size="icon" className="size-11 rounded-full bg-card shadow-soft" aria-label={t("useLocation")} disabled={locating} onClick={locate}>
              {locating ? <Spinner /> : <LocateFixed aria-hidden="true" />}</Button>
          </div>
        </div>}
      </div>
    </ToolScreen>

    <PhoneSheet open={map && listOpen} onOpenChange={setListOpen}>
      <PhoneSheetContent title={t("title")} closeLabel={shell("phoneBack")} className="h-[80dvh]">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2" data-church-drawer="">
          {search("shrink-0")}
          {chipRow}
          {locateButton}
          {problemNote}
          {rows}
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
