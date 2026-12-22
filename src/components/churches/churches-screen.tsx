"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Church, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { ResponsivePanel } from "@/components/responsive-panel";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useApplicationSettings } from "@/components/personal/application-settings";
import { SheetPanel, ToolGroup, ToolRow, ToolRows, ToolScreen, sheetPrimary, sheetSecondary } from "@/components/personal/tool-screen";
import { request } from "@/hooks/use-request";
import type { FollowedMinistry } from "@/server/follows";
import type { PersonalChurch } from "@/server/personal-churches";

const tile = { icon: Church, tone: "teal" as const };
const ListGroup = ({ title, children }: { title: string | null; children: React.ReactNode }) => title === null ? <div>{children}</div> : <ToolGroup title={title}>{children}</ToolGroup>;
/** A ministry's own public picture (its page photo), the church tile while there is none or it does not load. */
function MinistryPicture({ handle, className }: { handle: string; className: string }) {
  return <Avatar className={`${className} after:hidden`}>
    <AvatarImage src={`/@${encodeURIComponent(handle)}/photo`} alt="" className="rounded-[inherit] object-cover" />
    <AvatarFallback className="rounded-[inherit] bg-transparent"><AppTile app={tile} className={className} /></AvatarFallback>
  </Avatar>;
}
const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** The person's own today and next Sunday (today when it is one). */
const visitDays = () => { const now = new Date(); return { today: isoDay(now), sunday: isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - now.getDay()) % 7)) }; };
/** The Sunday service's time as HH:MM, when a service time names Sunday (or no day) and reads as a clock time; else empty. */
function sundayTime(church: PersonalChurch) {
  for (const entry of times(church)) {
    if (/(mon|tue|wed|thu|fri|sat)/i.test(entry) && !/sun/i.test(entry)) continue;
    const clock = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i.exec(entry) ?? /(\d{1,2})[:.](\d{2})/.exec(entry);
    if (!clock) continue;
    const half = clock[3]?.toLowerCase(), hour = half ? Number(clock[1]) % 12 + (half === "pm" ? 12 : 0) : Number(clock[1]), minute = Number(clock[2] ?? 0);
    if (hour < 24 && minute < 60) return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  return "";
}
const place = (church: PersonalChurch) => { const first = church.locations[0]; return first ? [first.city, first.region].filter(Boolean).join(", ") : ""; };
const times = (church: PersonalChurch) => church.locations.flatMap((location) => location.serviceTimes).filter(Boolean);

/**
 * Churches (navigation reference, Personal → Churches): the verified directory as a list with All and Following chips, a search, a detail sheet and a Follow button.
 * The directory has no coordinates or language, so there is no distance and no language chip. Following is the person's own (`/api/account/churches`).
 */
export function ChurchesScreen({ initial, others = [], handles = {} }: { initial: PersonalChurch[]; others?: FollowedMinistry[]; /** The page address of each followed ministry that shows one. */ handles?: Record<string, string> }) {
  const t = useTranslations("MyChurches"), shell = useTranslations("ComponentsAppShell"), settings = useApplicationSettings("churches");
  const [churches, setChurches] = useState(initial), [filter, setFilter] = useState<"all" | "following">("all"), [text, setText] = useState("");
  const [openId, setOpenId] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [visit, setVisit] = useState(false), [planned, setPlanned] = useState(false);
  const [ministries, setMinistries] = useState(others), [openMinistry, setOpenMinistry] = useState<string | null>(null);
  const wanted = text.trim().toLocaleLowerCase();
  const shown = churches.filter((church) => (filter === "all" || church.following)
    && (!wanted || [church.name, ...church.locations.flatMap((location) => [location.city, location.region ?? ""])].some((value) => value.toLocaleLowerCase().includes(wanted))));
  const current = churches.find((church) => church.ministryId === openId) ?? null;
  const followedShown = filter === "following" ? ministries.filter((ministry) => !wanted || (ministry.name ?? "").toLocaleLowerCase().includes(wanted)) : [];
  const ministry = ministries.find((item) => item.tenantId === openMinistry) ?? null;
  async function unfollow(tenantId: string) {
    setBusy(true); setError("");
    const result = await request("/api/account/churches", { method: "POST", body: { tenantId, follow: false } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setMinistries((list) => list.filter((item) => item.tenantId !== tenantId)); setOpenMinistry(null);
  }
  async function toggle(church: PersonalChurch) {
    setBusy(true); setError("");
    const result = await request<{ tenantId: string; following: boolean }>("/api/account/churches", { method: "POST", body: { tenantId: church.ministryId, follow: !church.following } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setChurches((list) => list.map((item) => item.ministryId === church.ministryId ? { ...item, following: result.data.following } : item));
  }
  async function planVisit(church: PersonalChurch, form: FormData) {
    setBusy(true); setError("");
    const result = await request("/api/account/reminders", { method: "POST", body: { action: "create", title: String(form.get("title") ?? "").trim(), dueOn: String(form.get("date") ?? ""), dueTime: String(form.get("time") ?? "") || null } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setVisit(false); setPlanned(true);
  }
  const chips = (["all", "following"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  return <div>
    <ToolScreen search={{ value: text, onChange: setText, label: t("search"), placeholder: t("searchPlaceholder") }} more={[settings]} moreTitle={t("title")}>
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
      <div className="max-lg:hidden">
        <InputGroup className="h-11 rounded-[12px]">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11" />
        </InputGroup>
      </div>
      <ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" />
      {/* The open chip already says "Following": no heading repeats it. */}
      <ListGroup title={filter === "following" ? null : t("listTitle")}>
        {shown.length === 0 && followedShown.length === 0 ? <EmptyState icon={Church} size="compact" title={t(filter === "following" && !wanted ? "emptyFollowing" : churches.length === 0 ? "empty" : "emptyFiltered")} description={filter !== "following" && churches.length === 0 ? t("emptyDescription") : undefined} />
          : <ToolRows label={t("title")}>{shown.map((church) => <ToolRow key={church.ministryId} app={tile} title={church.name}
            media={filter === "following" && handles[church.ministryId] ? <MinistryPicture handle={handles[church.ministryId]} className="size-8 rounded-[9px]" /> : undefined}
            subtitle={[place(church), times(church)[0]].filter(Boolean).join(" · ") || t("noDetails")} onOpen={() => { setError(""); setVisit(false); setPlanned(false); setOpenId(church.ministryId); }}
            data={{ "data-testid": "church-row", "data-following": church.following }}
            end={church.following ? <Check className="size-4" role="img" aria-label={t("following")} /> : <ChevronRight className="size-4" aria-hidden="true" />} />)}
            {followedShown.map((item) => <ToolRow key={item.tenantId} app={tile} media={item.name !== null && item.handle ? <MinistryPicture handle={item.handle} className="size-8 rounded-[9px]" /> : undefined} title={item.name ?? t("noLongerPublic")} subtitle={item.handle ? t("handle", { handle: item.handle }) : t("noDetails")}
              onOpen={() => { setError(""); setOpenMinistry(item.tenantId); }} data={{ "data-testid": "ministry-row", "data-following": true }}
              end={<Check className="size-4" role="img" aria-label={t("following")} />} />)}</ToolRows>}
      </ListGroup>
    </ToolScreen>

    <PhoneSheet open={!!current && !visit} onOpenChange={(open) => { if (!open) { setOpenId(null); setError(""); } }}>
      {current && <PhoneSheetContent title={t("detailsTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-church-detail>
        <div className="flex flex-col gap-3 pb-2">
          <SheetPanel>
            <AppTile app={tile} className="size-10 rounded-[12px] [&_svg]:size-6" />
            <h2 className="pt-1.5 text-[17px] font-semibold break-words">{current.name}</h2>
            {current.locations.map((location, index) => <p key={index} className="text-muted-foreground text-[13px]">{[location.name, [location.city, location.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</p>)}
            {times(current).length > 0 && <p className="text-muted-foreground text-[13px]">{t("serviceTimes", { times: times(current).join(" · ") })}</p>}
            {typeof current.fields.tradition === "string" && current.fields.tradition && <p className="text-muted-foreground text-[13px]">{current.fields.tradition}</p>}
            {typeof current.fields.description === "string" && current.fields.description && <p className="text-muted-foreground whitespace-pre-line break-words text-[13px] leading-relaxed">{current.fields.description}</p>}
            {typeof current.fields.website === "string" && /^https:\/\//.test(current.fields.website) && <a className="text-primary block min-h-11 content-center break-all text-sm underline" href={current.fields.website} target="_blank" rel="noopener noreferrer">{t("website")}</a>}
          </SheetPanel>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {planned && <p role="status" className="text-sm">{t("visitAdded")}</p>}
          <Button type="button" disabled={busy} variant={current.following ? "secondary" : "default"} className={current.following ? sheetSecondary : sheetPrimary}
            onClick={() => void toggle(current)}>{current.following ? t("unfollow") : t("follow")}</Button>
          <Button type="button" variant="secondary" className={sheetSecondary} onClick={() => { setError(""); setPlanned(false); setVisit(true); }}>{t("planVisit")}</Button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <ResponsivePanel open={!!ministry} onOpenChange={(open) => { if (!open) { setOpenMinistry(null); setError(""); } }} title={t("ministryTitle")} name="data-ministry-detail">
      {/* The panel's own bottom padding is enough in the dialog. */}
      {ministry && <div className="flex flex-col gap-3 lg:-mb-2">
        <SheetPanel>
          {ministry.name !== null && ministry.handle ? <MinistryPicture handle={ministry.handle} className="size-10 rounded-[12px]" /> : <AppTile app={tile} className="size-10 rounded-[12px] [&_svg]:size-6" />}
          <h2 className="pt-1.5 text-[17px] font-semibold break-words">{ministry.name ?? t("noLongerPublic")}</h2>
        </SheetPanel>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        {ministry.handle && ministry.name !== null && <Button asChild className={sheetPrimary}><a href={`/@${encodeURIComponent(ministry.handle)}/ministry`}>{t("viewPage")}</a></Button>}
        <Button type="button" variant="secondary" className={`${sheetSecondary} bg-foreground/10 hover:bg-foreground/15`} disabled={busy} onClick={() => void unfollow(ministry.tenantId)}>{t("unfollow")}</Button>
      </div>}
    </ResponsivePanel>
    <PhoneSheet open={!!current && visit} onOpenChange={(open) => { if (!open && !busy) { setVisit(false); setError(""); } }}>
      {current && visit && <PhoneSheetContent title={t("visitSheetTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]">
        <form className="flex flex-col gap-4 pt-3 pb-2 [&_input]:h-11" data-church-visit="" onSubmit={(event) => { event.preventDefault(); void planVisit(current, new FormData(event.currentTarget)); }}>
          <Field className="gap-1.5"><FieldLabel htmlFor="visit-title">{t("visitName")}</FieldLabel><Input id="visit-title" name="title" required maxLength={200} autoComplete="off" defaultValue={current.name.slice(0, 200)} /></Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field className="gap-1.5"><FieldLabel htmlFor="visit-date">{t("visitDate")}</FieldLabel><Input id="visit-date" name="date" type="date" required min={visitDays().today} defaultValue={visitDays().sunday} /></Field>
            <Field className="gap-1.5"><FieldLabel htmlFor="visit-time">{t("visitTime")}</FieldLabel><Input id="visit-time" name="time" type="time" defaultValue={sundayTime(current)} /></Field>
          </div>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="submit" disabled={busy} className={sheetPrimary}>{t("visitSave")}</Button>
        </form>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
