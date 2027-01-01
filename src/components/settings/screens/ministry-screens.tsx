/* eslint-disable @next/next/no-img-element -- the logo and cover are short-lived signed redirects from the server; not optimisable */
"use client";
import { heldFetch } from "@/lib/session-held";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, CalendarDays, ChevronRight, Copy, Eye, Globe, ImagePlus, Kanban, Link2, MapPin, Lock, Palette, PenLine, Plus, Star, Trash2, AtSign, UserRound, Hash, Search, Church, Workflow } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { FilePicker } from "@/components/docs/file-picker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { ServiceRows } from "@/components/settings/service-rows";
import { SocialLinkRows } from "@/components/settings/social-link-rows";
import { FieldError } from "@/components/ui/field";
import { SavedStatus } from "@/components/settings/saved-status";
import { PublishProfileRow } from "@/components/settings/publish-row";
import { ShowFirstSteps } from "@/components/home/show-first-steps";
import { SettingsList } from "@/components/settings/settings-list";
import { OrgTile } from "@/components/settings/org-tile";
import { MinistryPagePreview } from "@/components/ministry-page/ministry-page-preview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useSoonRows } from "@/components/settings/soon-rows";
import { useMinistryPage } from "@/hooks/use-ministry-page";
import { useRequest } from "@/hooks/use-request";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { audiences, type Audience } from "@/lib/audience";
import { bioHandleLocked, bioPath, handleProblem, type HandleProblem } from "@/lib/link-in-bio";
import { LazyPinPicker } from "@/components/map/pin-picker-lazy";
import { locationIssues, pageIssues, blankLocation, changedLocation, pinChange, pinState, ministryPageLimits, withoutLocation, withPrimary, type LocationDraft, type MinistryPageDraft } from "@/lib/ministry-page";
import { denominations } from "@/lib/ministry-profile";
import { timeZoneChoices } from "@/lib/time-zone";
import { notify } from "@/lib/toast";

/** The public page's handle (the owner read of link in bio), or "" while the module is off or loading. */
function useHandle(ministry: MinistryShell) {
  const request = useRequest(), [handle, setHandle] = useState("");
  useEffect(() => {
    if (!ministry.linkInBio) return;
    let cancelled = false;
    void (async () => { const result = await request<{ handle: string | null }>(`/api/workspaces/${ministry.tenantId}/link-in-bio?peek=1`, { method: "GET" }); if (!cancelled && result.ok) setHandle(result.data.handle ?? ""); })();
    return () => { cancelled = true; };
  }, [ministry.tenantId, ministry.linkInBio, request]);
  return handle;
}

/** Who owns the ministry and when it was created, for the reference's Administration rows; a refused or failed read just leaves the row out. */
function useAdministration(tenantId: string) {
  const request = useRequest(), [admin, setAdmin] = useState<{ owner?: string; created?: string }>({});
  useEffect(() => {
    let live = true;
    void (async () => {
      const [members, list] = await Promise.all([
        request<{ role: string; name: string | null; email: string }[]>(`/api/workspaces/${tenantId}/access`, { method: "GET" }),
        request<{ tenantId: string; createdAt: string }[]>("/api/workspaces", { method: "GET" }),
      ]);
      if (!live) return;
      const owner = members.ok ? members.data.find((entry) => entry.role === "owner") : undefined;
      setAdmin({ owner: owner ? owner.name || owner.email : undefined, created: list.ok ? list.data.find((entry) => entry.tenantId === tenantId)?.createdAt : undefined });
    })();
    return () => { live = false; };
  }, [tenantId, request]);
  return admin;
}

export type MinistryShell = { tenantId: string; name: string; role: string; audience: Audience | null; timeZone?: string; linkInBio: boolean; organizations: boolean; pipelines: boolean };
const Loading = () => <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;

function Problem({ reload, conflict, error }: { reload: () => void; conflict?: boolean; error?: boolean }) {
  const t = useTranslations("SettingsScreens.ministry");
  return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{conflict ? t("conflict") : t("loadFailed")} <Button type="button" variant="link" onClick={reload}>{error || conflict ? t("reload") : t("retry")}</Button></AlertDescription></Alert>;
}

/**
 * Ministry profile, as in the Settings reference's Ministry details: the identity card (logo, name, Change logo and cover), Ministry identity (name, type, description,
 * denomination for a church), Contact, and the rows for Public identity, Branding and Locations. The name is the ministry's own (`workspaces.name`), renamed through its route.
 */
export function MinistryDetailsPage({ ministry, onOpen }: { ministry: MinistryShell; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.ministry"), kinds = useTranslations("ComponentsAudienceField"), router = useRouter(), owner = ministry.role === "owner";
  const page = useMinistryPage(ministry.tenantId, owner, ministry.name);
  const admin = useAdministration(ministry.tenantId), format = useFormatter();
  const created = admin.created ? format.dateTime(new Date(admin.created), { month: "long", year: "numeric" }) : undefined;
  const handle = useHandle(ministry), [preview, setPreview] = useState(false), [name, setName] = useState(ministry.name), [audience, setAudience] = useState(ministry.audience), [problem, setProblem] = useState<string | null>(null);
  const send = async (path: string, body: object, signal?: AbortSignal) => {
    const { response, leave } = await heldFetch(`/api/workspaces/${ministry.tenantId}/${path}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true, signal });
    if (leave) { router.replace("/sign-in"); return true; }
    if (response.ok) router.refresh();
    return response.ok;
  };
  const rename = useSettingsAutosave<string>((value, _, signal) => page.rename(value, async (keepPublicName) => {
    const { response, leave } = await heldFetch(`/api/workspaces/${ministry.tenantId}/name`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: value, keepPublicName }), keepalive: true, signal });
    if (leave) { router.replace("/sign-in"); return {}; }
    if (!response.ok) return null;
    router.refresh();
    return response.json();
  }));
  const type = useSettingsAutosave<Audience>((value) => send("audience", { audience: value }));
  // A wrong website is named at its field after a short pause (an error appearing on blur would move the button being pressed).
  const website = page.state.status === "ready" ? page.state.draft.text.website.value.trim() : "", [settled, setSettled] = useState("");
  useEffect(() => { const timer = setTimeout(() => setSettled(website), 900); return () => clearTimeout(timer); }, [website]);
  if (page.state.status === "loading") return <Loading />;
  if (page.state.status === "error") return <Problem reload={page.reload} />;
  const { draft, conflict, imageUrls } = page.state;
  const wrongWebsite = settled === website && pageIssues(draft, page.state.read.version).some((issue) => issue.at === "website") ? (website.startsWith("https://") ? "websiteInvalid" as const : "websiteNotHttps" as const) : null;
  const text = (field: "description" | "website" | "email" | "phone" | "tradition") => draft.text[field].value;
  const states = [rename.state, type.state, page.saving], saving = states.includes("incomplete") ? "incomplete" : states.includes("saving") ? "saving" : states.includes("error") ? "error" : states.includes("saved") ? "saved" : "idle";
  return <div className="max-w-xl" data-settings-screen="ministry">
    {conflict && <Problem reload={page.reload} conflict />}
    {problem && <p role="alert" className="mb-3 text-sm text-destructive">{problem}</p>}
    <button type="button" className="st-identity text-start" onClick={() => onOpen("ministry/branding")}>
      <OrgTile image={imageUrls.logo} size={49} />
      <span className="min-w-0 flex-1"><span className="block truncate text-[17px] font-semibold tracking-tight">{name}</span><span className="mt-0.5 block text-[13px]" style={{ color: "var(--st-muted)" }}>{t("changeBranding")}</span></span>
      <span className="st-chev"><ChevronRight aria-hidden="true" className="size-[17px] rtl:rotate-180" /></span>
    </button>
    {ministry.audience === "church" && <SettingsList groups={[{ id: "church", rows: [{ id: "church", kind: "open", icon: Church, label: t("screens.church"), onSelect: () => onOpen("ministry/church") }] }]} />}
    <FieldCard title={t("identity")}>
      <CardField label={t("name")}>{(id) => <Input id={id} value={name} maxLength={ministryPageLimits.name} required onChange={(event) => { setName(event.target.value); setProblem(null); if (event.target.value.trim()) rename.schedule(event.target.value.trim()); }} onBlur={rename.flush} />}</CardField>
      <CardField label={t("type")}>{(id) => <NativeSelect id={id} value={audience ?? ""} onChange={(event) => { const next = event.target.value as Audience; setAudience(next); type.schedule(next); type.flush(); }}>
        {audience === null && <NativeSelectOption value="" disabled>{t("typeNone")}</NativeSelectOption>}
        {audiences.map((value) => <NativeSelectOption key={value} value={value}>{kinds(value)}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
      <CardField label={t("description")}>{(id) => <Textarea id={id} value={text("description")} maxLength={ministryPageLimits.description} placeholder={t("descriptionPlaceholder")} onChange={(event) => page.setText("description", { value: event.target.value })} onBlur={page.flush} />}</CardField>
      {audience === "church" && <CardField label={t("denomination")}>{(id) => <NativeSelect id={id} value={text("tradition")} onChange={(event) => page.setText("tradition", { value: event.target.value }, true)}>
        <NativeSelectOption value="">{t("denominationNone")}</NativeSelectOption>
        {denominations.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
      </NativeSelect>}</CardField>}
    </FieldCard>
    <SettingsList groups={[{ id: "public", label: t("publicIdentity"), rows: [
      ...(ministry.linkInBio ? [{ id: "handle", kind: "open" as const, icon: AtSign, label: t("handleAndPage"), value: handle ? `@${handle}` : undefined, onSelect: () => onOpen("ministry/public") }] : [{ id: "public", kind: "open" as const, icon: AtSign, label: t("screens.public"), onSelect: () => onOpen("ministry/public") }]),
      { id: "preview", kind: "open" as const, icon: Eye, label: t("previewPage"), value: draft.published ? t("published") : t("draft"), onSelect: () => setPreview(true) },
    ] }]} />
    <FieldCard title={t("contactInformation")}>
      <CardField label={t("email")}>{(id) => <Input id={id} type="email" dir="ltr" value={text("email")} maxLength={ministryPageLimits.email} placeholder={t("emailPlaceholder")} readOnly={!owner} onChange={(event) => page.setText("email", { value: event.target.value })} onBlur={page.flush} />}</CardField>
      <CardField label={t("phone")}>{(id) => <Input id={id} type="tel" dir="ltr" value={text("phone")} maxLength={ministryPageLimits.phone} readOnly={!owner} onChange={(event) => page.setText("phone", { value: event.target.value })} onBlur={page.flush} />}</CardField>
      <CardField label={t("website")}>{(id) => <><Input id={id} type="url" dir="ltr" value={text("website")} maxLength={ministryPageLimits.website} placeholder={t("urlPlaceholder")} aria-invalid={wrongWebsite ? true : undefined} aria-describedby={wrongWebsite ? `${id}-error` : undefined} onChange={(event) => page.setText("website", { value: event.target.value })} onBlur={page.flush} />
        {wrongWebsite && <FieldError id={`${id}-error`}>{t(wrongWebsite)}</FieldError>}</>}</CardField>
      <button type="button" className="st-item" data-settings-row="social" onClick={() => onOpen("ministry/social")}><span className="st-tile"><Link2 aria-hidden="true" className="size-[18px]" /></span><span className="st-grow"><span className="st-title">{t("screens.social")}</span></span>
        {draft.socialLinks.items.length > 0 && <span className="st-value" data-settings-value="">{draft.socialLinks.items.length}</span>}<span className="st-chev"><ChevronRight aria-hidden="true" className="size-[17px] rtl:rotate-180" /></span></button>
    </FieldCard>
    <p className="st-note" style={{ marginTop: -12 }}>{t(owner ? "contactNote" : "contactOwnerOnly")}</p>
    <SettingsList groups={[{ id: "regional", label: t("regional"), rows: [
      { id: "locations", kind: "open", icon: MapPin, label: t("locations.title"), value: String(draft.locations.length), onSelect: () => onOpen("ministry/locations") },
      { id: "general", kind: "open", icon: Globe, label: t("screens.general"), value: ministry.timeZone ?? "UTC", onSelect: () => onOpen("ministry/general") },
      ...(ministry.role === "owner" || ministry.role === "admin" ? [{ id: "automatic", kind: "open" as const, icon: Workflow, label: t("screens.automatic"), onSelect: () => onOpen("ministry/automatic") }] : []),
    ] }]} />
    <SettingsList groups={[{ id: "administration", label: t("administration"), rows: [
      { id: "ministry-id", kind: "copy" as const, icon: Hash, label: t("ministryId"), value: ministry.tenantId },
      ...(admin.owner ? [{ id: "owner", kind: "value" as const, icon: UserRound, label: t("owner"), value: admin.owner }] : []),
      ...(created ? [{ id: "created", kind: "value" as const, icon: CalendarDays, label: t("created"), value: created }] : []),
    ] }]} />
    <SavedStatus state={saving} />
    <MinistryPagePreview open={preview} onOpenChange={setPreview} draft={draft} logo={imageUrls.logo} cover={imageUrls.cover} />
  </div>;
}

/**
 * Ministry profile → General preferences, as in the Settings reference: only the backed setting is shown today (Ministry time zone,
 * which report periods and labels follow). Currency, default language, date format, week start and ministry defaults have no server backing yet.
 */
export function MinistryGeneralScreen({ ministry }: { ministry: MinistryShell }) {
  const soon = useSoonRows(), t = useTranslations("SettingsScreens.ministry"), router = useRouter();
  const [zone, setZone] = useState(ministry.timeZone ?? "UTC");
  const zoneSave = useSettingsAutosave<string>(async (value) => {
    const { response, leave } = await heldFetch(`/api/workspaces/${ministry.tenantId}/time-zone`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeZone: value }), keepalive: true });
    if (leave) { router.replace("/sign-in"); return true; }
    if (response.ok) router.refresh();
    return response.ok;
  });
  return <div className="max-w-xl" data-settings-screen="ministry/general">
    <FieldCard title={t("general.regionalPreferences")}>
      <CardField label={t("general.timeZone")}>{(id) => <NativeSelect id={id} value={zone} onChange={(event) => { setZone(event.target.value); zoneSave.schedule(event.target.value); zoneSave.flush(); }}>
        {timeZoneChoices(zone).map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
      </NativeSelect>}</CardField>
    </FieldCard>
    <p className="st-note">{t("general.note")}</p>
    <SettingsList groups={[{ id: "regional", rows: soon(Globe, ["currency", "defaultLanguage", "dateFormat", "weekStart"]) }, { id: "defaults", label: t("general.defaults"), rows: soon(Palette, ["landingPage"]) }]} />
    <PeopleFeatureSwitches ministry={ministry} />
    <ShowFirstSteps url={`/api/workspaces/${ministry.tenantId}/first-steps`} />
    <SavedStatus state={zoneSave.state} />
  </div>;
}

/** People features: Organizations and Pipelines in the menus, search and Create. Owners and admins switch them; nothing is deleted. */
function PeopleFeatureSwitches({ ministry }: { ministry: MinistryShell }) {
  const t = useTranslations("SettingsScreens.ministry"), router = useRouter(), writable = ministry.role === "owner" || ministry.role === "admin";
  const [shown, setShown] = useState({ organizations: ministry.organizations, pipelines: ministry.pipelines });
  // A save that left with the page may land after the next page is drawn: what was chosen is remembered here until it is answered.
  const left = `harvest:people-features:${ministry.tenantId}`, inFlight = useRef<Partial<typeof shown>>({}), shownRef = useRef(shown);
  useEffect(() => { shownRef.current = shown; }, [shown]);
  const refresh = router.refresh, chosen = useRef(false), leftPage = useRef(false);
  // A page that is going may still hear the reply, after the next page was drawn without it: from then on the remembered choice is that page's to remove.
  useEffect(() => {
    const going = () => { leftPage.current = true; }, back = () => { leftPage.current = false; };
    window.addEventListener("pagehide", going); window.addEventListener("pageshow", back);
    return () => { window.removeEventListener("pagehide", going); window.removeEventListener("pageshow", back); };
  }, []);
  // The page may have been drawn before a save that was still on its way, so what is stored is read once when the switches open.
  const { organizations, pipelines } = ministry, readable = writable;
  useEffect(() => {
    if (!readable) return;
    const kept = sessionStorage.getItem(left);
    let live = true;
    if (kept) queueMicrotask(() => { if (live) setShown((current) => ({ ...current, ...JSON.parse(kept) as Partial<typeof shown> })); });
    // With a choice still remembered, its save is given time to land first.
    const timer = setTimeout(() => void fetch(`/api/workspaces/${ministry.tenantId}/people-features`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<typeof shown> : null).then((stored) => {
      // A switch pressed meanwhile is newer than what was read: it stays, with its own save and its own remembered value.
      if (!live || !stored || chosen.current) return;
      sessionStorage.removeItem(left);
      setShown(stored);
      if (kept || stored.organizations !== organizations || stored.pipelines !== pipelines) refresh();
    }).catch(() => undefined), kept ? 1500 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [left, ministry.tenantId, organizations, pipelines, readable, refresh]);
  // What is chosen and not sent yet. The switches stay usable while a save runs: the last choice is sent when it ends, or beside it when the page is left.
  const waiting = useRef<Partial<typeof shown>>({});
  const save = useSettingsAutosave<Partial<typeof shown>>(async (change, leaving, signal) => {
    waiting.current = {};
    // Leaving gives up the request on its way, so this one says its choices again.
    const body = leaving ? { ...inFlight.current, ...change } : change;
    inFlight.current = body;
    sessionStorage.setItem(left, JSON.stringify(shownRef.current));
    const held = await heldFetch(`/api/workspaces/${ministry.tenantId}/people-features`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true, signal }).catch(() => null), response = held?.response ?? null;
    if (signal?.aborted) return true;
    // Answered on a page that stays: nothing is left to remember.
    if (response && !leftPage.current) sessionStorage.removeItem(left);
    if (held?.leave) { router.replace("/sign-in"); return true; }
    if (response?.ok) { router.refresh(); return true; }
    // Only what was refused and not chosen again since goes back.
    setShown((current) => {
      const back = { ...current };
      for (const key of Object.keys(change) as (keyof typeof shown)[]) if (!(key in waiting.current)) back[key] = !change[key];
      return back;
    });
    notify.error(t("general.peopleFeaturesFailed"));
    return true;
  });
  function change(key: "organizations" | "pipelines", value: boolean) {
    chosen.current = true;
    shownRef.current = { ...shownRef.current, [key]: value };
    setShown((current) => ({ ...current, [key]: value }));
    waiting.current = { ...waiting.current, [key]: value };
    save.schedule(waiting.current);
    save.flush();
  }
  return <>
    <SettingsList groups={[{ id: "people-features", label: t("general.peopleFeatures"), rows: [
      { id: "organizations", kind: "switch", icon: Building2, label: t("general.organizations"), checked: shown.organizations, disabled: !writable, onCheckedChange: (value) => change("organizations", value) },
      { id: "pipelines", kind: "switch", icon: Kanban, label: t("general.pipelines"), checked: shown.pipelines, disabled: !writable, onCheckedChange: (value) => change("pipelines", value) },
    ] }]} />
    <p className="st-note">{t("general.peopleFeaturesNote")}</p>
  </>;
}

/**
 * Ministry profile → Branding, as in the Settings reference: the logo tile with its text button, the Cover image banner with Change cover, Preview public page and the
 * footnote about the personal theme. Logo and cover are chosen from the ministry's Files.
 */
export function MinistryBrandingScreen({ ministry }: { ministry: MinistryShell }) {
  const soon = useSoonRows(), t = useTranslations("SettingsScreens.ministry"), images = useTranslations("MinistryPage.images"), request = useRequest(), owner = ministry.role === "owner";
  const page = useMinistryPage(ministry.tenantId, owner, ministry.name), [picking, setPicking] = useState<"logo" | "cover" | null>(null), [preview, setPreview] = useState(false);
  if (page.state.status === "loading") return <Loading />;
  if (page.state.status === "error") return <Problem reload={page.reload} />;
  const { draft, imageUrls, conflict } = page.state;
  async function pick(field: "logo" | "cover", file: { id: string }) {
    const result = await request<{ url: string }>(`/api/workspaces/${ministry.tenantId}/files/${file.id}/download`, { method: "GET" });
    page.setImage(field, { value: file.id }, result.ok ? result.data.url : null);
  }
  return <div className="max-w-xl" data-settings-screen="ministry/branding">
    {conflict && <Problem reload={page.reload} conflict />}
    <div className="st-upload" data-ministry-image="logo">
      <OrgTile image={imageUrls.logo} size={82} />
      <div className="flex flex-wrap justify-center">
        <button type="button" className="st-textbtn" onClick={() => setPicking("logo")}><ImagePlus aria-hidden="true" className="size-4" />{t(draft.images.logo.value ? "changeLogo" : "uploadLogo")}</button>
        {draft.images.logo.value && <button type="button" className="st-textbtn st-danger" onClick={() => page.setImage("logo", { value: null }, null)}><Trash2 aria-hidden="true" className="size-4" />{images("remove.logo")}</button>}
      </div>
    </div>
    <section className="st-group" data-ministry-image="cover">
      <h2 className="st-group-title">{t("fields.cover")}</h2>
      <div className="st-banner">{imageUrls.cover && <img src={imageUrls.cover} alt={images("coverAlt")} />}</div>
      <div className="st-toolbar">
        <button type="button" className="st-button" onClick={() => setPicking("cover")}><ImagePlus aria-hidden="true" className="size-4" />{t("changeCover")}</button>
        {draft.images.cover.value && <button type="button" className="st-button" onClick={() => page.setImage("cover", { value: null }, null)}>{t("removeCover")}</button>}
      </div>
    </section>
    <SettingsList groups={[{ id: "public-branding", label: t("publicBranding"), rows: soon(Palette, ["brandColor", "pageStyle"]) }]} />
    <div className="st-stack"><button type="button" className="st-button" onClick={() => setPreview(true)}><Eye aria-hidden="true" className="size-4" />{t("previewPage")}</button></div>
    <p className="st-note"><Palette aria-hidden="true" className="size-[15px]" />{t("brandingNote")}</p>
    <SavedStatus state={page.saving} />
    <FilePicker open={picking !== null} onOpenChange={(open) => { if (!open) setPicking(null); }} tenantId={ministry.tenantId} imagesOnly title={images(picking === "cover" ? "pick.cover" : "pick.logo")} onPick={(file) => { if (picking) void pick(picking, file); }} />
    <MinistryPagePreview open={preview} onOpenChange={setPreview} draft={draft} logo={imageUrls.logo} cover={imageUrls.cover} />
  </div>;
}

/**
 * Ministry profile → Locations, as in the Settings reference: an intro, a Locations card (pin tile, name, "City, Country", Primary) and Add location; a row opens that
 * location's details (`ministry/locations/<key>`): the Location details field card, Gatherings (service times, one per line), Show on public page, Make primary and Remove.
 * Everything saves with the page, by itself.
 */
export function MinistryLocationsScreen({ ministry, item, onOpen, onLeave }: { ministry: MinistryShell; item: string | null; onOpen: (key: string) => void; /** Goes without asking about unsaved changes (after a removal). */ onLeave: (key: string) => void }) {
  const t = useTranslations("SettingsScreens.ministry.locations"), router = useRouter();
  const page = useMinistryPage(ministry.tenantId, ministry.role === "owner", ministry.name);
  const [removing, setRemoving] = useState(false), [pinning, setPinning] = useState(false), pinText = useTranslations("MapPin");
  // Leaving a location (after the pop-up asked, where something was unfinished) gives up what was unfinished, so it never stays behind in the list.
  const shown = useRef(item), discard = page.discardLocation;
  useEffect(() => { const left = shown.current; shown.current = item; if (left && left !== item) discard(left); }, [item, discard]);
  // What is missing or wrong is named at its field after a short pause (an error appearing on blur would move the button being pressed).
  const open = page.state.status === "ready" ? page.state.draft.locations.find((l) => l.key === item) : undefined;
  const typed = open ? [open.name, open.country, open.address1, open.address2, open.city, open.region, open.postalCode, ...open.serviceTimes].join("\n") : "", [settled, setSettled] = useState("");
  useEffect(() => { const timer = setTimeout(() => setSettled(typed), 900); return () => clearTimeout(timer); }, [typed]);
  if (page.state.status === "loading") return <Loading />;
  if (page.state.status === "error") return <Problem reload={page.reload} />;
  const { draft, conflict } = page.state, locations = draft.locations;
  const setLocations = (next: LocationDraft[]) => page.edit((d: MinistryPageDraft) => ({ ...d, locations: next }), true);
  const current = item ? locations.find((l) => l.key === item) : undefined;
  if (item && !current) return <p className="st-note" role="status">{t("notFound")}</p>;
  if (current) {
    const patch = (change: Partial<LocationDraft>) => page.edit((d: MinistryPageDraft) => ({ ...d, locations: d.locations.map((l) => l.key === current.key ? changedLocation(l, change) : l) }));
    const issues = typed.trim() && settled === typed ? locationIssues(current) : {};
    const field = (key: "name" | "country" | "address1" | "address2" | "city" | "region" | "postalCode", auto: string) => <CardField key={key} label={t(`fields.${key}`)}>{(id) => <>
      <Input id={id} aria-invalid={issues[key] ? true : undefined} aria-describedby={issues[key] ? `${id}-error` : undefined} autoComplete={auto} maxLength={key === "name" ? ministryPageLimits.locationName : key === "country" ? ministryPageLimits.country : key === "city" ? ministryPageLimits.city : key === "region" ? ministryPageLimits.region : key === "postalCode" ? ministryPageLimits.postalCode : ministryPageLimits.address}
        value={current[key]} onChange={(event) => patch({ [key]: event.target.value })} onBlur={page.flush} />
      {issues[key] && <FieldError id={`${id}-error`}>{t(issues[key] === "required" ? "missingField" : "wrongField", { field: t(`fields.${key}`) })}</FieldError>}</>}</CardField>;
    return <div className="max-w-xl" data-settings-screen="ministry/location">
      {conflict && <Problem reload={page.reload} conflict />}
      <FieldCard title={t("details")}>{field("name", "organization")}{field("country", "country-name")}{field("address1", "address-line1")}{field("address2", "address-line2")}{field("city", "address-level2")}{field("region", "address-level1")}{field("postalCode", "postal-code")}</FieldCard>
      <ServiceRows key={current.key} rows={current.services} onChange={(services) => patch({ services })} onBlur={page.flush} />
      {current.serviceTimes.some((line) => line.trim()) && <FieldCard title={t("gatherings")}><CardField label={t("serviceTimes")}>{(id) => <Textarea id={id} value={current.serviceTimes.join("\n")} placeholder={t("serviceTimePlaceholder")} onChange={(event) => patch({ serviceTimes: event.target.value.split("\n") })} onBlur={page.flush} />}</CardField></FieldCard>}
      <p className="st-note" style={{ marginTop: -12 }}>{t("gatheringsNote")}</p>
      {ministry.role === "owner" && <SettingsList groups={[{ id: "map", label: pinText("section"), rows: [{ id: "pin", kind: "open", icon: MapPin, label: pinText("row"), value: pinText(pinState(current)), onSelect: () => setPinning(true) }] }]} />}
      {pinning && <LazyPinPicker name={current.name} address={current} value={current.latitude === null || current.longitude === null ? null : { latitude: current.latitude, longitude: current.longitude }}
        onClose={() => setPinning(false)} onSave={(pin) => { patch(pinChange(pin)); setPinning(false); page.flush(); }} />}
      <SettingsList groups={[{ id: "listing", label: t("listing"), rows: [{ id: "public", kind: "switch", icon: Eye, label: t("showOnPage"), detail: t("showOnPageDetail"), checked: current.visibility === "public", onCheckedChange: (on) => { patch({ visibility: on ? "public" : "staff" }); page.flush(); } }] }]} />
      <div className="st-stack">
        {current.primary ? <span className="st-tag"><Star aria-hidden="true" className="size-3.5" />{t("primaryTag")}</span>
          : <button type="button" className="st-button" onClick={() => { setLocations(withPrimary(locations, current.key)); }}>{t("makePrimary")}</button>}
        <button type="button" className="st-textbtn st-danger" onClick={() => setRemoving(true)}>{t("remove")}</button>
      </div>
      <SavedStatus state={page.saving} />
      <ConfirmDialog tone="destructive" open={removing} onOpenChange={setRemoving} title={t("removeTitle")} description={t("removeDescription")} cancelLabel={t("cancel")} confirmLabel={t("remove")}
        onConfirm={() => { setRemoving(false); setLocations(withoutLocation(locations, current.key)); onLeave("ministry/locations"); router.refresh(); }} />
    </div>;
  }
  const rows = locations.map((l) => ({ id: l.key, kind: "open" as const, icon: MapPin, label: l.name || t("unnamed"), detail: [l.city, l.country].filter(Boolean).join(", ") || undefined, value: l.primary ? t("primary") : undefined, onSelect: () => onOpen(`ministry/locations/${l.key}`) }));
  return <div className="max-w-xl" data-settings-screen="ministry/locations">
    {conflict && <Problem reload={page.reload} conflict />}
    {rows.length > 0 ? <SettingsList groups={[{ id: "locations", label: t("title"), rows }]} />
      : <div className="st-card st-group"><div className="st-empty"><span className="st-tile"><MapPin aria-hidden="true" className="size-[22px]" /></span><h3>{t("emptyTitle")}</h3><p>{t("emptyDescription")}</p></div></div>}
    <div className="st-stack"><button type="button" className="st-button" disabled={locations.length >= ministryPageLimits.locations}
      onClick={() => { const added = blankLocation(locations.length === 0); setLocations([...locations, added]); onOpen(`ministry/locations/${added.key}`); }}><Plus aria-hidden="true" className="size-[17px]" />{t("add")}</button></div>
    {!page.quiet && <SavedStatus state={page.saving} />}
  </div>;
}

type Bio = { publicOrigin: string; handle: string; handleLocked: boolean; status: "draft" | "published"; version: number; draft: unknown };
/** A ministry that has no public page yet: looking at this screen creates none (choosing a handle or opening the editor does). */
const noPage: Bio = { publicOrigin: "", handle: "", handleLocked: false, status: "draft", version: 0, draft: null };
/**
 * Ministry profile → Public identity: the handle (permanent once published, with the copyable /@handle address), the page's status, which fields appear on the public
 * page (each switch is that field's visibility; contact email and phone only an owner can make public) and a row to the public page editor for its sections.
 */
export function MinistryPublicScreen({ ministry, onOpen }: { ministry: MinistryShell; onOpen: (key: string) => void }) {
  const soon = useSoonRows(), rowNames = useTranslations("SettingsDialog"), t = useTranslations("SettingsScreens.ministry"), problems = useTranslations("LinkInBio.publishing"), request = useRequest(), owner = ministry.role === "owner";
  const page = useMinistryPage(ministry.tenantId, owner, ministry.name);
  const [preview, setPreview] = useState(false), [bio, setBio] = useState<Bio | "error" | null>(ministry.linkInBio ? null : "error"), [handle, setHandle] = useState(""), [check, setCheck] = useState<{ value: string; problem: HandleProblem | "taken" | null; checking: boolean; failed?: boolean } | null>(null);
  const endpoint = `/api/workspaces/${ministry.tenantId}/link-in-bio`, bioRef = useRef<Bio | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), typedRef = useRef("");
  useEffect(() => {
    if (!ministry.linkInBio) return;
    let cancelled = false;
    void (async () => {
      const peek = await request<{ handle: string | null }>(`${endpoint}?peek=1`, { method: "GET" });
      if (cancelled) return;
      if (peek.ok && peek.data.handle === null) { bioRef.current = noPage; setBio(noPage); return; }
      const result = peek.ok ? await request<Bio>(endpoint, { method: "GET" }) : peek;
      if (cancelled) return;
      if (result.ok) { bioRef.current = result.data; setBio(result.data); setHandle(result.data.handle); } else setBio("error");
    })();
    return () => { cancelled = true; };
  }, [endpoint, ministry.linkInBio, request]);
  const handleSave = useSettingsAutosave<string>(async (value) => {
    const current = bioRef.current;
    if (!current) return false;
    // One request, also when there is no page yet (version 0 creates it): leaving the page must not lose the handle between two.
    const body = current === noPage ? { version: 0, handle: value } : { version: current.version, handle: value, definition: current.draft };
    const result = await request<Bio>(endpoint, { method: "PUT", body, keepalive: true });
    if (!result.ok) return false;
    bioRef.current = result.data; setBio(result.data);
    return true;
  });
  if (page.state.status === "loading" || bio === null) return <Loading />;
  if (page.state.status === "error") return <Problem reload={page.reload} />;
  const { draft, conflict } = page.state, locked = bio !== "error" && bioHandleLocked(bio);
  function typed(value: string) {
    const next = value.toLowerCase().trim();
    setHandle(next); typedRef.current = next;
    if (timer.current) clearTimeout(timer.current);
    const local = handleProblem(next);
    if (local) { setCheck({ value: next, problem: local, checking: false }); return; }
    if (bio !== null && bio !== "error" && next === bio.handle) { setCheck(null); return; }
    timer.current = setTimeout(async () => {
      setCheck({ value: next, problem: null, checking: true });
      const result = await request<{ problem: HandleProblem | "taken" | null }>(`${endpoint}/handle?handle=${encodeURIComponent(next)}`, { method: "GET" });
      if (typedRef.current !== next) return;
      // A check that did not answer confirms nothing (also the one cut off by leaving the page), so nothing is sent, and the person is told.
      if (!result.ok) { setCheck({ value: next, problem: null, checking: false, failed: true }); return; }
      const found = result.data.problem;
      setCheck({ value: next, problem: found, checking: false });
      // Only an address shown as available is ever sent (it changes a public address), and at once, so leaving right after cannot lose it.
      if (!found) { handleSave.schedule(next); handleSave.flush(); }
    }, 350);
  }
  const shown = check?.value === handle ? check : null, address = `${bio !== "error" ? bio.publicOrigin : ""}${bioPath(handle)}`;
  const flag = (field: "description" | "website" | "email" | "phone") => ({ id: field, kind: "switch" as const, plain: true, icon: Eye, label: t(`show.${field}`),
    detail: field === "email" || field === "phone" ? t(`privateByDefault.${field}`) : undefined,
    checked: draft.text[field].visibility === "public", disabled: (field === "email" || field === "phone") && !owner || !draft.text[field].value.trim(),
    onCheckedChange: (on: boolean) => page.setText(field, { visibility: on ? "public" : "staff" }, true) });
  return <div className="max-w-xl" data-settings-screen="ministry/public">
    {conflict && <Problem reload={page.reload} conflict />}
    {/* Churches publish on their church profile screen; every other kind of ministry publishes here. */}
    {ministry.audience !== "church" && <PublishProfileRow published={draft.published} label={t("publishProfile")} detail={t("publishProfileDetail")}
      onChange={(on) => page.edit((d: MinistryPageDraft) => ({ ...d, published: on, text: { ...d.text, name: { ...d.text.name, visibility: "public" } } }), true)} />}
    {bio !== "error" && <FieldCard title={t("handleGroup")}>
      <CardField label={t("handle")}>{(id) => <div className="flex items-center gap-1 text-[17px]"><AtSign aria-hidden="true" className="size-[17px] shrink-0" style={{ color: "var(--st-muted)" }} />
        <Input id={id} dir="ltr" autoCapitalize="off" autoComplete="off" spellCheck={false} maxLength={30} value={handle} disabled={locked} aria-describedby="ministry-handle-status" onChange={(event) => typed(event.target.value)} onBlur={handleSave.flush} /></div>}</CardField>
      <div className="px-4 pb-2 pt-1"><p id="ministry-handle-status" role="status" className="text-xs" style={{ color: shown?.problem || shown?.failed ? "var(--st-red)" : "var(--st-muted)" }}>
        {locked ? problems("handleLocked") : shown?.problem ? problems(`problems.${shown.problem}`) : shown?.checking ? problems("handleChecking") : shown?.failed ? t("handleUnchecked") : shown ? problems("handleAvailable") : t("handleHint")}</p>
        {!locked && shown?.failed && <Button type="button" variant="outline" className="mt-1 min-h-11" onClick={() => typed(handle)}>{t("retry")}</Button>}</div>
      <div className="st-linkbox"><span data-testid="public-address" data-full-address={address}>{address.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="st-round" aria-label={t("copyAddress")} disabled={!handle || handle !== bio.handle} onClick={() => { void navigator.clipboard.writeText(address).then(() => notify.success(t("copied")), () => notify.error(t("copyFailed"))); }}><span className="st-round-face"><Copy aria-hidden="true" className="size-[18px]" /></span></button></div>
    </FieldCard>}
    <SettingsList groups={[
      { id: "page", label: t("publicPage"), rows: [
        ...(bio !== "error" ? [{ id: "status", kind: "link" as const, icon: Globe, label: t("publicationStatus"), value: bio.status === "published" ? t("published") : t("draft"), href: `/workspaces/${ministry.tenantId}/link-in-bio` }] : []),
        { id: "preview", kind: "open" as const, icon: Eye, label: t("previewPage"), onSelect: () => setPreview(true) },
        ...(bio !== "error" ? [{ id: "editor", kind: "link" as const, icon: PenLine, label: t("editSections"), href: `/workspaces/${ministry.tenantId}/link-in-bio` }] : []),
      ] },
      { id: "information", label: t("publicInformation"), rows: (["description", "website", ...(owner ? ["email", "phone"] as const : [])] as const).map(flag) },
      { id: "visible", label: t("visibleSections"), rows: soon(Eye, ["upcomingEvents", "giveButton", "coursesResources"]) },
      // Churches only, as in the reference: the directory listing is on the church profile; the locations have their own screen.
      ...(ministry.audience === "church" ? [{ id: "discovery", label: t("discovery"), rows: [{ id: "churchDirectory", kind: "open" as const, icon: Search, label: rowNames("soonRows.churchDirectory"), onSelect: () => onOpen("ministry/church") },
        { id: "locations", kind: "open" as const, icon: MapPin, label: t("locations.title"), value: String(draft.locations.length), onSelect: () => onOpen("ministry/locations") }] }] : []),
    ]} />
    <p className="st-note"><Lock aria-hidden="true" className="size-[15px]" />{bio !== "error" ? t("handleNote") : t("visibilityNote")}</p>
    <MinistryPagePreview open={preview} onOpenChange={setPreview} draft={draft} logo={page.state.imageUrls.logo} cover={page.state.imageUrls.cover} />
    <SavedStatus state={page.saving === "incomplete" ? "incomplete" : [page.saving, handleSave.state].includes("saving") ? "saving" : [page.saving, handleSave.state].includes("error") ? "error" : [page.saving, handleSave.state].includes("saved") ? "saved" : "idle"} />
  </div>;
}

/**
 * Ministry details → Social links: the public profile addresses (the ministry page's own links) and whether the public page shows them. Saves by itself.
 */
export function MinistrySocialScreen({ ministry }: { ministry: MinistryShell }) {
  const page = useMinistryPage(ministry.tenantId, ministry.role === "owner", ministry.name), t = useTranslations("SettingsScreens.ministry");
  if (page.state.status === "loading") return <Loading />;
  if (page.state.status === "error") return <Problem reload={page.reload} />;
  const { draft, conflict } = page.state;
  return <div className="max-w-xl" data-settings-screen="ministry/social">
    {conflict && <Problem reload={page.reload} conflict />}
    <SocialLinkRows items={draft.socialLinks.items} onChange={(items) => page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { ...d.socialLinks, items } }))} onBlur={page.flush} />
    <SettingsList groups={[{ id: "visibility", label: t("social.visibility"), rows: [{ id: "show", kind: "switch", plain: true, icon: Eye, label: t("social.show"), disabled: draft.socialLinks.items.length === 0, checked: draft.socialLinks.visibility === "public",
      onCheckedChange: (on) => { page.edit((d: MinistryPageDraft) => ({ ...d, socialLinks: { ...d.socialLinks, visibility: on ? "public" : "staff" } }), true); } }] }]} />
    <SavedStatus state={page.saving} />
  </div>;
}
