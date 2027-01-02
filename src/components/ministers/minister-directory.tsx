"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Bookmark, ChevronRight, Flag, Search, SlidersHorizontal, UserRound } from "lucide-react";

import { DesktopListHeader } from "@/components/list-header";
import { EmptyState } from "@/components/empty-state";
import { InvitePanel } from "@/components/ministers/invitations";
import type { Serving } from "@/lib/serving-teams";
import { MinisterCard } from "@/components/ministers/minister-card";
import { ResponsivePanel } from "@/components/responsive-panel";
import { DirectoryAdd, type DirectoryAdds } from "@/components/churches/directory-add";
import { ToolScreen } from "@/components/personal/tool-screen";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useHydrated } from "@/hooks/use-hydrated";
import { useMediaQuery } from "@/hooks/use-media-query";
import { memberInitials } from "@/lib/community-members";
import { languageName } from "@/lib/discover-ui";
import { countryCodes, languageCodes, ministerRoles } from "@/lib/minister-profile";
import { ministerReportReasons, type MinisterListing } from "@/lib/minister-search";
import { denominations } from "@/lib/ministry-profile";
import { phoneFormDialog } from "@/lib/phone-form";
import { regionName } from "@/lib/region-name";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Filters = { role: string; language: string; country: string; region: string; denomination: string; skill: string; travel: boolean; online: boolean; available: boolean; shortlisted: boolean };
const none: Filters = { role: "", language: "", country: "", region: "", denomination: "", skill: "", travel: false, online: false, available: false, shortlisted: false };
type Page = { items: MinisterListing[]; next: { after: string; afterName: string } | null };

function query(name: string, filters: Filters, next: Page["next"]) {
  const params = new URLSearchParams();
  if (name.trim()) params.set("name", name.trim());
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value === true ? "1" : value);
  if (next) { params.set("after", next.after); params.set("afterName", next.afterName); }
  return params.toString();
}

/**
 * The ministers directory, for a person (public profiles) or a ministry (`canShortlist`; a verified church also sees "churches only" profiles:
 * the server decides). A list beside the profile on a desktop; on a phone the profile opens full screen. No scores and no sort: by name.
 */
export function MinisterDirectory({ base, serving, canShortlist = false, signInHref, fill, personal }: { base: string; serving?: Serving; canShortlist?: boolean; signInHref: string; fill: string; /** The personal app: the same screen as Churches, search and filters in the phone header. */ personal?: { title: string; /** The Churches directory is open too: Filters offers it. */ churches: boolean; adds: DirectoryAdds } }) {
  const directories = useTranslations("Directories"), t = useTranslations("Ministers"), shell = useTranslations("ComponentsAppShell"), profile = useTranslations("MinisterProfile"), locale = useLocale(), router = useRouter(), hydrated = useHydrated();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [name, setName] = useState(""), [filters, setFilters] = useState(none), [filtering, setFiltering] = useState(false);
  const [page, setPage] = useState<Page | "loading" | "failed">("loading"), [selected, setSelected] = useState<MinisterListing | null>(null);
  const [reporting, setReporting] = useState(false), [report, setReport] = useState<{ reason: string; note: string }>({ reason: ministerReportReasons[0], note: "" });
  const latest = useRef(0);

  const load = useCallback(async (more: Page | null) => {
    const turn = ++latest.current;
    if (!more) setPage("loading");
    try {
      const response = await fetch(`${base}?${query(name, filters, more?.next ?? null)}`, { cache: "no-store" });
      if (response.status === 401) { router.replace(signInHref); return; }
      if (!response.ok) throw new Error();
      const found = await response.json() as Page;
      if (turn === latest.current) setPage({ items: more ? [...more.items, ...found.items] : found.items, next: found.next });
    } catch { if (turn === latest.current) setPage("failed"); }
  }, [base, name, filters, router, signInHref]);

  // Typing waits a moment before asking.
  useEffect(() => {
    const timer = setTimeout(() => void load(null), name ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, name]);

  const photo = (minister: MinisterListing) => minister.hasPhoto ? `${base}/${minister.id}/photo` : null;
  // On a wide screen the first result is open until another is chosen, so the space beside the list is never an empty box.
  const current = desktop && typeof page !== "string" ? page.items.find((item) => item.id === selected?.id) ?? page.items[0] ?? null : selected;
  const place = (minister: MinisterListing) => [minister.region, minister.country && regionName(minister.country, locale)].filter(Boolean).join(", ");
  const active = Object.values(filters).filter(Boolean).length;
  // The button lights up for filters other than the shortlist itself.
  const narrowed = active - (filters.shortlisted ? 1 : 0);
  // Nothing to list: one empty state across the screen, with the way back when something is narrowing it.
  const nothing = typeof page !== "string" && page.items.length === 0;
  const sorted = (codes: readonly string[], label: (code: string) => string) => (hydrated ? codes : []).map((code) => [code, label(code)] as const).sort((a, b) => a[1].localeCompare(b[1], locale));

  async function shortlist(minister: MinisterListing) {
    const on = !minister.shortlisted;
    const response = await fetch(`${base}/${minister.id}/shortlist`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shortlisted: on }) }).catch(() => null);
    if (!response?.ok) { notify.error(t("failed")); return; }
    setSelected((chosen) => chosen?.id === minister.id ? { ...chosen, shortlisted: on } : chosen);
    setPage((current) => typeof current === "string" ? current : { ...current, items: current.items.map((item) => item.id === minister.id ? { ...item, shortlisted: on } : item) });
  }
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch(`${base}/${current!.id}/report`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(report) }).catch(() => null);
    if (!response?.ok) { notify.error(t("failed")); return; }
    setReporting(false); setReport({ reason: ministerReportReasons[0], note: "" }); notify.success(t("reported"));
  }

  const detail = current && <div className="space-y-4" data-minister-detail="">
    <MinisterCard minister={{ ...current, photo: photo(current) }} />
    {/* A church's main action comes first; shortlisting and reporting stay small under it. */}
    {canShortlist && <InvitePanel key={current.id} base={base} ministerId={current.id} ministerName={current.displayName} serving={serving} />}
    <div className="flex flex-wrap gap-3">
      {canShortlist && <Button type="button" variant="outline" className="min-h-11" aria-pressed={current.shortlisted} onClick={() => void shortlist(current)}>
        <Bookmark aria-hidden="true" className={cn(current.shortlisted && "fill-current")} />{t(current.shortlisted ? "shortlisted" : "shortlist")}</Button>}
      <Button type="button" variant="ghost" className="min-h-11 text-muted-foreground" onClick={() => setReporting(true)}><Flag aria-hidden="true" />{t("report")}</Button>
    </div>
  </div>;

  const reportForm = (
        <form onSubmit={send} className="flex min-h-0 flex-col gap-4 overflow-y-auto pb-2">
          <Field><FieldLabel htmlFor="ministers-reason">{t("reason")}</FieldLabel>
            <NativeSelect id="ministers-reason" className="min-h-11" value={report.reason} onChange={(event) => setReport({ ...report, reason: event.target.value })}>
              {ministerReportReasons.map((reason) => <NativeSelectOption key={reason} value={reason}>{t(`reasons.${reason}`)}</NativeSelectOption>)}
            </NativeSelect></Field>
          <Field><FieldLabel htmlFor="ministers-note">{t("note")}</FieldLabel>
            <Textarea id="ministers-note" rows={3} maxLength={500} value={report.note} onChange={(event) => setReport({ ...report, note: event.target.value })} /></Field>
          <Button type="submit" className="min-h-11">{t("send")}</Button>
        </form>
  );
  const select = (id: keyof Filters, label: string, options: readonly (readonly [string, string])[]) => <Field><FieldLabel htmlFor={`ministers-${id}`}>{label}</FieldLabel>
    <NativeSelect id={`ministers-${id}`} className="min-h-11" value={filters[id] as string} onChange={(event) => setFilters({ ...filters, [id]: event.target.value })}>
      <NativeSelectOption value="">{t("any")}</NativeSelectOption>{options.map(([value, text]) => <NativeSelectOption key={value} value={value}>{text}</NativeSelectOption>)}
    </NativeSelect></Field>;
  const words = (id: "region" | "skill", label: string) => <Field><FieldLabel htmlFor={`ministers-${id}`}>{label}</FieldLabel>
    <Input id={`ministers-${id}`} className="min-h-11" maxLength={60} value={filters[id]} onChange={(event) => setFilters({ ...filters, [id]: event.target.value })} /></Field>;
  const check = (id: "travel" | "online" | "available", label: string) => <label htmlFor={`ministers-${id}`} className="flex min-h-11 items-center gap-3 text-sm">
    <Checkbox id={`ministers-${id}`} checked={filters[id]} onCheckedChange={(on) => setFilters({ ...filters, [id]: on === true })} />{label}</label>;

  // A ministry's page is a PhoneListHead: these mark where its search and filter go. The personal screen has its own header.
  const flat = personal ? {} : phoneListFlat, slot = (name: "lead" | "chips-end") => personal ? {} : phoneListSlot(name);
  const filterButton = <Button type="button" variant={narrowed ? "default" : "outline"} size="icon" className="size-11 shrink-0" aria-label={narrowed ? t("filtersActive", { count: narrowed }) : t("filters")} onClick={() => setFiltering(true)}><SlidersHorizontal aria-hidden="true" /></Button>;
  const screen = <div {...flat} className={cn("lg:items-start lg:gap-6", !nothing && "lg:grid lg:grid-cols-[22rem_minmax(0,1fr)]")} data-minister-directory="">
    <section {...flat} aria-label={t("title")} className={cn("space-y-3", !nothing && "lg:border-e lg:pe-4", fill)}>
      {/* A ministry's list: on a phone these two go to the header band. */}
      {!personal && <div {...flat} className="flex items-center gap-2">
        <div {...slot("lead")} className="min-w-0 flex-1">
          <InputGroup className="h-11">
            <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" className="h-11" aria-label={t("search")} placeholder={t("search")} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />
          </InputGroup>
        </div>
        <div {...slot("chips-end")}>{filterButton}</div>
      </div>}
      {page === "failed" ? <Alert variant="destructive" role="alert"><AlertDescription className="flex items-center justify-between gap-3">{t("failed")}<Button type="button" variant="outline" className="min-h-11" onClick={() => void load(null)}>{t("retry")}</Button></AlertDescription></Alert>
        : page === "loading" ? <div aria-busy="true" className="space-y-2">{[0, 1, 2].map((row) => <Skeleton key={row} className="h-16 w-full" />)}</div>
        : page.items.length === 0 ? <EmptyState illustration="emptyMinisters"
          title={t(filters.shortlisted ? "noShortlist" : name || active ? "empty" : "none")} description={filters.shortlisted || name || active ? undefined : t("noneDescription")} className="lg:border-0"
          action={name || active ? <Button type="button" variant="outline" className="min-h-11" onClick={() => { setName(""); setFilters(none); }}>{t("clearFilters")}</Button> : undefined} />
        : <ItemGroup aria-label={t("results")} data-minister-results="" className="-mx-2">
          {page.items.map((minister) => <div key={minister.id} role="listitem"><Item asChild size="sm" variant="default" className={cn("min-h-16 flex-nowrap px-2", current?.id === minister.id && desktop && "bg-selected")}>
            <button type="button" className="w-full text-start" aria-current={current?.id === minister.id || undefined} onClick={() => setSelected(minister)}>
              <ItemMedia><Avatar aria-hidden="true" className="size-11">{photo(minister) && <AvatarImage src={photo(minister)!} alt="" />}<AvatarFallback>{memberInitials(minister.displayName)}</AvatarFallback></Avatar></ItemMedia>
              <ItemContent className="min-w-0 flex-1">
                <ItemTitle className="w-full truncate">{minister.displayName}</ItemTitle>
                <ItemDescription className="truncate">{[minister.roles.map((role) => profile(`roles.${role}`)).join(", "), place(minister)].filter(Boolean).join(" · ")}</ItemDescription>
              </ItemContent>
              <ItemActions>{minister.shortlisted && <Bookmark role="img" aria-label={t("shortlisted")} className="size-4 fill-current" />}<ChevronRight aria-hidden="true" className="size-4 text-muted-foreground lg:hidden rtl:rotate-180" /></ItemActions>
            </button>
          </Item></div>)}
        </ItemGroup>}
      {typeof page !== "string" && page.next && <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => void load(page)}>{t("more")}</Button>}
    </section>
    {desktop ? !nothing && <section aria-label={t("profile")} className="mx-auto w-full max-w-xl">{detail ?? <EmptyState icon={UserRound} title={t("choose")} className="lg:border-0" />}</section>
      : <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent showCloseButton={false} aria-describedby={undefined} className={cn("flex flex-col gap-0 overflow-hidden p-0", phoneFormDialog, "max-lg:bg-background max-lg:pt-0")}>
          <DialogTitle className="sr-only">{selected?.displayName}</DialogTitle>
          <div className="phone-header-curve relative z-10 shrink-0"><PhoneDetailHeader title={t("profile")} backLabel={t("back")} onBack={() => setSelected(null)} /></div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-6 pb-6">{detail}</div>
        </DialogContent>
      </Dialog>}

    <ResponsivePanel open={filtering} onOpenChange={setFiltering} title={t("filters")} name="data-minister-filters" footer={<div className="grid grid-cols-2 gap-3">
      <Button type="button" variant="outline" className="min-h-11" disabled={!active} onClick={() => setFilters(none)}>{t("reset")}</Button>
      <Button type="button" className="min-h-11" onClick={() => setFiltering(false)}>{t("done")}</Button>
    </div>}>
      <div className="flex flex-col gap-4">
          {personal?.churches && <Field><FieldLabel htmlFor="ministers-directory">{directories("label")}</FieldLabel>
            <NativeSelect id="ministers-directory" className="min-h-11" value="ministers" onChange={(event) => router.push(`/account/${event.target.value}`)}>
              <NativeSelectOption value="churches">{directories("churches")}</NativeSelectOption><NativeSelectOption value="ministers">{directories("ministers")}</NativeSelectOption>
            </NativeSelect></Field>}
          {canShortlist && <label htmlFor="ministers-shortlisted" className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">{t("onlyShortlisted")}
            <Switch id="ministers-shortlisted" checked={filters.shortlisted} onCheckedChange={(on) => setFilters({ ...filters, shortlisted: on })} /></label>}
          {select("role", t("role"), ministerRoles.map((role) => [role, profile(`roles.${role}`)] as const))}
          {select("language", t("language"), sorted(languageCodes, (code) => languageName(code, locale)))}
          {select("country", profile("country"), sorted(countryCodes, (code) => regionName(code, locale)))}
          {words("region", profile("region"))}
          {select("denomination", profile("denomination"), denominations.map((value) => [value, value] as const))}
          {words("skill", t("skill"))}
          <div>{check("available", t("availableNow"))}{check("travel", profile("travel"))}{check("online", profile("online"))}</div>
      </div>
    </ResponsivePanel>

    {desktop ? <Dialog open={reporting} onOpenChange={setReporting}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined} data-minister-report="">
        <DialogTitle>{t("report")}</DialogTitle>
        {reportForm}
      </DialogContent>
    </Dialog> : <PhoneSheet open={reporting} onOpenChange={setReporting}>
      <PhoneSheetContent title={t("report")} closeLabel={shell("phoneBack")} className="mx-auto max-h-[90dvh] max-w-md" data-minister-report="">
        {reportForm}
      </PhoneSheetContent>
    </PhoneSheet>}
  </div>;
  if (!personal) return screen;
  return <ToolScreen search={{ value: name, onChange: setName, label: t("search"), placeholder: t("search") }} moreTitle={personal.title} trailing={<>{filterButton}<DirectoryAdd {...personal.adds} /></>}>
    <h1 className="sr-only lg:hidden">{directories("title")}</h1>
    <DesktopListHeader className="max-lg:hidden" title={directories("title")} search={{ value: name, onChange: setName, name: t("search"), placeholder: t("search") }}
      onFilters={() => setFiltering(true)} filtersOn={narrowed > 0} add={<DirectoryAdd {...personal.adds} labelled />} />
    {screen}
  </ToolScreen>;
}
