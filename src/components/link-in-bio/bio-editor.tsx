"use client";
import { PhoneSheetClose } from "@/components/phone-nav/phone-sheet";
import { sharedMessage } from "@/i18n/errors";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";
import { SignInAgainLine } from "@/components/sign-in-again";
import { ArticleBlockFields } from "@/components/link-in-bio/article-block-fields";
import { EventBlockFields } from "@/components/link-in-bio/event-block-fields";
import { PdfBlockFields } from "@/components/link-in-bio/pdf-block-fields";
import { CourseBlockFields } from "@/components/link-in-bio/course-block-fields";
import { pickedEvents } from "@/lib/bio-events";
import { shownHosts } from "@/lib/booking-ui";
import { BookingBlockFields } from "@/components/link-in-bio/booking-block-fields";
import { previewFrame } from "@/components/builder/preview-card";
import { GiveBlockFields } from "@/components/link-in-bio/give-block-fields";
import type { GivingPublicMethod } from "@/lib/ways-to-give";
import Link from "next/link";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { tapArea } from "@/lib/tap-area";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { ArrowDown, ArrowUp, ChartColumn, Check, Circle, Copy, Ellipsis, Eye, EyeOff, ExternalLink, Inbox, Link2, Palette, Plus, Landmark, Share2, Sparkles, Trash2, UserRound } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { BuilderChoices, builderMainButton, BuilderPhone, type BuilderAddOption, type BuilderProblem, type BuilderRowGroup } from "@/components/builder/builder-phone";
import { useAutosave } from "@/components/builder/use-autosave";
import { BioPictureHeader } from "@/components/link-in-bio/builder/bio-picture-header";
import { FormChooser } from "@/components/link-in-bio/builder/form-chooser";
import { builderLooks, blockSummary } from "@/components/link-in-bio/builder/block-looks";
import { PhoneDrawer } from "@/components/phone-drawer";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneStatPair } from "@/components/social/phone/phone-stat-pair";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { AppTile } from "@/components/phone-nav/app-dock";
import { BioShare } from "@/components/link-in-bio/blocks/bio-share";
import { useCrmRequest } from "@/components/crm/request";
import { EditorShell } from "@/components/editor/editor-shell";
import { pastedLink, withHttps, withLinkNames } from "@/lib/link-paste";
import { copyText } from "@/lib/copy-text";
import { notify } from "@/lib/toast";
import { keepUnsaved, withUnsaved, type OlderText } from "@/components/link-in-bio/unsaved-blocks";
import { OlderTextNotice } from "@/components/link-in-bio/builder/older-text-notice";
import { useEditorHosted } from "@/components/editor/editor-context";
import type { CoverChange } from "@/components/events/event-cover-picker";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { HttpsInput } from "@/components/link-in-bio/https-input";
import { Switch } from "@/components/ui/switch";
import { BioPageView } from "@/components/link-in-bio/bio-view";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { WizardLayout } from "@/components/wizard-layout";
import { navigationBlocked, useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { BioTabsEditor } from "@/components/link-in-bio/bio-tabs-editor";
import { moveInTab, placeInTab } from "@/lib/bio-tab-order";
import { BioBlockRow } from "@/components/link-in-bio/blocks/bio-block-row";
import { BioBlockFields } from "@/components/link-in-bio/blocks/bio-block-fields";
import { MinistryDetailsStep } from "@/components/link-in-bio/ministry-details-step";
import { BioProfileStep } from "@/components/link-in-bio/bio-profile-step";
import { followSettings, liveSettings, type BioSettingsIdentity } from "@/lib/link-in-bio-settings";
import { shownGiving, bioHandleLocked, bioIcons, bioPhotoAligns, bioPath, bioLimits, bioSchemes, fieldIssues, handleProblem, isLegacyTabId, oneLine, newBlockId, moveItem, publishIssues, pickedCatalog, pickedPdfs, shownTabs,
  factBlock, isFactBlock, savableDefinition, type BioBlock, type BioFacts, type BioDefinition, type BioTabId, type BioArticle, type BioView, type BioViewBlock, type HandleProblem , suggestedBlockTypes, shownIn } from "@/lib/link-in-bio";
import { cn } from "@/lib/utils";
import { validVideo } from "@/lib/lesson-video";
import type { BioChoices, BioOwnerView } from "@/server/link-in-bio";
import type { Audience } from "@/lib/audience";

type Step = "profile" | "details" | "content" | "design" | "publish";
const steps: Step[] = ["profile", "details", "content", "design", "publish"];
type Fields = { handle: string; definition: BioDefinition };
const same = (a: Fields, b: Fields) => JSON.stringify(a) === JSON.stringify(b);

/** The sections a kind of ministry usually starts with. */

/** The preview's data: the draft as a visitor would see it (hidden blocks, details and tabs left out), with the owner's own community names. */
export function draftView(definition: BioDefinition, choices: BioChoices, ministryName: string, brandTheme: string | null, hasPhoto: boolean, hasCover: boolean, facts?: BioFacts | null, messagesAvailable = true): BioView {
  const project = (block: BioBlock): BioViewBlock[] => {
    if (block.hidden) return [];
    switch (block.type) {
      case "link": return [{ type: "link", id: block.id, label: block.label || pastedLink(block.url).name || "…", url: block.url, icon: block.icon }];
      case "event": return [{ type: "event", id: block.id, title: block.title || "…", when: block.when, url: block.url }];
      case "community": { const c = choices.communities.find((x) => x.id === block.communityId); return c ? [{ type: "community", id: block.id, name: c.name, tagline: c.tagline ?? null, slug: c.slug ?? "", picture: c.picture, join: c.join }] : []; }
      case "newsletter": return [{ type: "newsletter", id: block.id, slug: block.slug }];
      case "message": return messagesAvailable ? [{ type: "message", id: block.id, title: block.title || "…" }] : [];
      case "giving": { const methods = shownGiving(choices.giving ?? [], block.off); return methods.length ? [{ type: "giving", id: block.id, title: block.title || "…", look: block.look, methods }] : []; }
      case "catalog": case "files": {
        if (block.type === "catalog" && block.mode) {
          const picked = pickedCatalog(block, choices.courses ?? []);
          return picked.items.length ? [{ type: block.type, id: block.id, title: block.title, ...picked }] : [];
        }
        const items = block.itemIds.flatMap((id) => { const c = choices.catalog?.find((x) => x.id === id); return c && (block.type === "catalog" || c.kind === "download") ? [{ id, kind: c.kind, slug: c.slug, title: c.title, summary: c.summary }] : []; });
        return items.length ? [{ type: block.type, id: block.id, title: block.title, items }] : [];
      }
      case "form": return [{ type: "form", id: block.id, title: block.title || "…", slug: block.slug }];
      case "video": return validVideo({ provider: block.provider, id: block.videoId }) ? [{ type: "video", id: block.id, title: block.title, video: { provider: block.provider, id: block.videoId } }] : [];
      case "contact": return block.email || block.phone || block.whatsapp ? [{ type: "contact", id: block.id, email: block.email, phone: block.phone, whatsapp: block.whatsapp }] : [];
      case "location": return [{ type: "location", id: block.id, label: block.label, address: block.address || "…" }];
      case "pdfs": { const picked = pickedPdfs(block, choices.pdfs ?? []); return picked.files.length ? [{ type: "pdfs", id: block.id, title: block.title, ...picked }] : []; }
      case "stream": return choices.stream ? [{ type: "stream", id: block.id, title: block.title, stream: choices.stream }] : [];
      case "live": return block.on ? [{ type: "live", id: block.id, title: block.title || "…", url: block.url }] : [];
      case "testimonials": return [{ type: "testimonials", id: block.id, items: block.items.map((x) => ({ ...x, quote: x.quote || "…", name: x.name || "…" })) }];
      case "gallery": return [{ type: "gallery", id: block.id, title: block.title, fileIds: block.fileIds }];
      case "share": return [{ type: "share", id: block.id, title: block.title || "…" }];
      case "text": return [{ type: "text", id: block.id, title: block.title, body: block.body || "…" }];
      case "about": case "services": case "locations": case "contacts": return factBlock(block, facts);
      case "articles": {
        const all = (choices.articles ?? []).filter((post) => shownIn(block.show, post));
        const posts = block.mode === "chosen" ? block.slugs.flatMap((slug) => all.find((post) => post.slug === slug) ?? []) : all.slice(0, 3);
        return posts.length ? [{ type: "articles", id: block.id, title: block.title, blog: choices.blog ?? "", seeAll: block.seeAll && all.length > posts.length, posts }] : [];
      }
      case "booking": {
        const hosts = shownHosts(choices.booking ?? [], block.kinds);
        return hosts.length ? [{ type: "booking", id: block.id, title: block.title, look: block.look ?? "list", hosts }] : [];
      }
      case "events": {
        const events = pickedEvents(block, choices.events ?? []);
        return events.length ? [{ type: "events", id: block.id, title: block.title, seeAll: block.seeAll && (choices.events?.length ?? 0) > events.length, events }] : [];
      }
      case "countdown": return Number.isNaN(Date.parse(block.at)) ? [] : [{ type: "countdown", id: block.id, title: block.title || "…", at: block.at, url: block.url }];
    }
  };
  const tabs = shownTabs(definition, definition.blocks).map((t) => ({ ...t, blocks: t.blocks.flatMap(project) })).filter((t) => t.blocks.length > 0);
  return { handle: "", ministryName, name: definition.name || "…", bio: oneLine(definition.bio), tabs, layout: definition.layout, showCover: definition.cover, giveButton: definition.giveButton, photoAlign: definition.photoAlign,
    iconStyle: definition.iconStyle, hasPhoto, hasCover: definition.cover && hasCover, scheme: definition.scheme, buttons: definition.buttons,
    reports: choices.reports, brandTheme: brandTheme as BioView["brandTheme"], socials: definition.socials.filter((s) => /^https:\/\//.test(s.url)) };
}

/** Signed previews of the page's gallery pictures (one request per picture, again while a picture still waits for its safety check). */
function useGalleryUrls(endpoint: string, ids: string[]) {
  const [urls, setUrls] = useState<Record<string, string | null>>({});
  const known = useRef(urls);
  useEffect(() => { known.current = urls; }, [urls]);
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const load = async () => {
      const missing = key.split(",").filter((id) => !known.current[id]);
      if (!missing.length) return;
      const pairs = await Promise.all(missing.map(async (id) => {
        try { const response = await fetch(`${endpoint}/gallery/${id}/cover`, { signal: controller.signal }); const data = response.ok ? await response.json() as { url?: string } : null; return [id, data?.url ?? null] as const; }
        catch { return [id, null] as const; }
      }));
      const found = pairs.filter(([, url]) => url);
      if (!controller.signal.aborted && found.length) setUrls((previous) => ({ ...previous, ...Object.fromEntries(found) }));
    };
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [endpoint, key]);
  return urls;
}

export function BioEditor({ viewer, origin, tenantId, initial, choices, ministryName, brandTheme, base, messagesHref, canEditDetails, facts: initialFacts, settings: initialSettings, settingsLive: initialSettingsLive, audience }: { /** The person editing: what the device keeps for them is theirs. */ viewer: string; origin: string;
  tenantId: string; initial: BioOwnerView; choices: BioChoices; ministryName: string; brandTheme: string | null; base: string; messagesHref: string; canEditDetails: boolean; facts: BioFacts | null; settings: BioSettingsIdentity; settingsLive: boolean; audience: Audience | null;
}) {
  const again = useTranslations("SignInAgain"), t = useTranslations("LinkInBio"), request = useCrmRequest(), hosted = useEditorHosted();
  const endpoint = `/api/workspaces/${tenantId}/link-in-bio`;
  // What the page takes from Settings, read again when the Settings pop-up closes. Only these values change: the editor and what was typed stay.
  const [profile, setProfile] = useState({ facts: initialFacts, settings: initialSettings, settingsLive: initialSettingsLive });
  const { facts, settings, settingsLive } = profile;
  const inSettings = useSearchParams().has("settings"), wasInSettings = useRef(false);
  useEffect(() => {
    if (inSettings) { wasInSettings.current = true; return; }
    if (!wasInSettings.current) return;
    wasInSettings.current = false;
    void request<typeof profile>(`${endpoint}?facts=1`, { method: "GET" }).then((result) => { if (result.ok) setProfile(result.data); });
  }, [inSettings, request, endpoint]);
  // The blocks filled from Settings also read its public links, which the header identity carries.
  const blockFacts = useMemo(() => facts && { ...facts, socials: settings.socials }, [facts, settings.socials]);
  const initialFields: Fields = { handle: initial.handle, definition: followSettings(initial.draft, settings) };
  const [data, setData] = useState(initial), [saved, setSaved] = useState(initialFields), [fields, setFields] = useState(initialFields);
  const [newTab, setNewTab] = useState("");
  const [step, setStep] = useState<Step>("profile"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [stale, setStale] = useState(false);
  const [addedGiving, setAddedGiving] = useState<GivingPublicMethod[]>([]);
  const [coverBusy, setCoverBusy] = useState(false), [confirmUnpublish, setConfirmUnpublish] = useState(false), [touched, setTouched] = useState(false);
  // Phones get the one-screen builder (docs/design/page-builder.md); wider screens keep the step editor.
  const phone = useIsMobile(), [publishOpen, setPublishOpen] = useState(false), [justPublished, setJustPublished] = useState(false), [shareOpen, setShareOpen] = useState(false), [previewOpen, setPreviewOpen] = useState(false), [opened] = useState(() => Date.now());
  const [handleState, setHandleState] = useState<{ value: string; problem: HandleProblem | "taken" | null; checking: boolean; failed?: boolean }>({ value: initial.handle, problem: null, checking: false });
  const dirty = !same(fields, saved), published = data.status === "published";
  // The address is permanent after the first publication, also while the page is unpublished: the server (handleLocked, migration 0256) says so, the field follows it.
  const locked = bioHandleLocked(data);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || coverBusy);
  const photo = useEventCoverUrl(`${endpoint}/photo`, data.photoFileId), banner = useEventCoverUrl(`${endpoint}/banner`, data.coverFileId);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const galleryIds = fields.definition.blocks.flatMap((b) => b.type === "gallery" ? b.fileIds : []);
  const galleryUrls = useGalleryUrls(endpoint, galleryIds);
  // The page's own picture, else the one Settings holds.
  const live = useMemo(() => liveSettings(settings, settingsLive), [settings, settingsLive]);
  const photoSrc = data.photoFileId ? photo.url : live.logo, coverSrc = data.coverFileId ? banner.url : live.cover;
  const hasPhoto = data.photoFileId !== null || settings.hasLogo;
  const { definition } = fields, issues = fieldIssues(withLinkNames(definition)), checklist = publishIssues({ ...definition, name: definition.name.trim() || settings.name || "" }, { hasPhoto });
  const tabName = (x: BioDefinition["tabs"][number]) => x.label.trim() || (isLegacyTabId(x.id) ? t(`tabs.${x.id}`) : "");
  const tabOptions = definition.layout === "tabs" ? definition.tabs.map((x, i) => ({ id: x.id, name: tabName(x) || t("tabsEditor.untitled", { position: i + 1 }) })) : null;
  // The screen's own error, or the line that asks to sign in; a reload says first what it costs.
  const errorNotice = <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}{stale && <span>{again("reloadWarning")}</span>}{stale && <Button type="button" variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("reload")}</Button>}</AlertDescription></Alert>}</SignInAgainLine>;
  // New blocks land on the first tab; Message me, giving and sign-up blocks on Partnership while it exists (as before the rework), else the second tab.
  const firstTab = definition.tabs[0]?.id ?? "home", secondTab = definition.tabs.find((x) => x.id === "partnership")?.id ?? definition.tabs[1]?.id ?? firstTab;
  const setDefinition = (patch: Partial<BioDefinition>) => { setNotice(""); setFields((previous) => ({ ...previous, definition: { ...previous.definition, ...patch } })); };
  // From the state as it is then: an upload can end long after the screen it started on was drawn, and must not undo what was typed or moved meanwhile.
  const setBlocks = (change: (blocks: BioBlock[]) => BioBlock[]) => { setNotice(""); setFields((previous) => ({ ...previous, definition: { ...previous.definition, blocks: change(previous.definition.blocks) } })); };
  const patchBlock = (id: string, patch: Record<string, unknown>) => setBlocks((blocks) => blocks.map((b) => b.id === id ? { ...b, ...patch } as BioBlock : b));
  const addPhotos = (id: string, fileIds: string[]) => setBlocks((blocks) => blocks.map((b) => b.id === id && b.type === "gallery" ? { ...b, fileIds: [...new Set([...b.fileIds, ...fileIds])].slice(0, bioLimits.galleryPhotos) } : b));
  const path = `${base}${bioPath(fields.handle)}`;

  // Handle availability: checked shortly after the person stops typing.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [handleTry, setHandleTry] = useState(0);
  useEffect(() => {
    const value = fields.handle;
    if (value === saved.handle || locked) return;
    const local = handleProblem(value);
    if (timer.current) clearTimeout(timer.current);
    if (local) { timer.current = setTimeout(() => setHandleState({ value, problem: local, checking: false }), 0); return; }
    timer.current = setTimeout(async () => {
      setHandleState({ value, problem: null, checking: true });
      const result = await request<{ available: boolean; problem: HandleProblem | "taken" | null }>(`${endpoint}/handle?handle=${encodeURIComponent(value)}`, { method: "GET" });
      setHandleState({ value, problem: result.ok ? result.data.problem : null, checking: false, failed: !result.ok });
    }, 350);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [fields.handle, saved.handle, locked, endpoint, request, handleTry]);
  const handleProblemNow = fields.handle !== saved.handle ? (handleProblem(fields.handle) ?? (handleState.value === fields.handle ? handleState.problem : null)) : null;

  function fail(result: { status: number; error: string }) { setStale(result.status === 409); setError(result.error); }
  // The phone builder saves by itself. One save at a time: a manual one waits for it and continues from the version it left.
  const latest = useRef(data), typed = useRef(fields);
  // What the server holds, as last stored by either kind of save. Publishing compares with this, never with a value from an earlier drawing of the screen.
  const stored = useRef(initialFields);
  useEffect(() => { latest.current = data; }, [data]);
  useEffect(() => { typed.current = fields; }, [fields]);
  // Everything that is right is saved; a block that is not stays on screen (and on this device) until it is.
  const savable = useMemo(() => savableDefinition(withLinkNames(fields.definition), saved.definition), [fields.definition, saved.definition]);
  const contentDirty = !same({ ...saved, definition: savable }, saved), blocked = Object.keys(issues).length > 0;
  // Kept text the server has moved past, waiting for "Use it" or "Discard".
  const [older, setOlder] = useState<OlderText[]>([]);
  const forgetOlder = (id: string) => setOlder((list) => list.filter((item) => item.id !== id));
  function takeOlder(item: OlderText) {
    setFields((previous) => {
      if (item.kind !== "block") return { ...previous, definition: { ...previous.definition, [item.kind]: item.value } };
      const blocks = [...previous.definition.blocks], at = blocks.findIndex((block) => block.id === item.id);
      if (at >= 0) blocks[at] = item.block; else blocks.splice(item.at, 0, item.block);
      return { ...previous, definition: { ...previous.definition, blocks } };
    });
    forgetOlder(item.id);
  }
  const [restored, setRestored] = useState(false), [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set());
  const visit = (id: string) => setVisited((previous) => previous.has(id) ? previous : new Set(previous).add(id));
  useEffect(() => {
    if (!phone || restored) return;
    const wait = setTimeout(() => {
      const kept = withUnsaved(tenantId, viewer, typed.current.definition);
      if (kept) { setFields((previous) => ({ ...previous, definition: kept.definition })); setVisited(new Set(kept.ids)); setOlder(kept.asked); }
      setRestored(true);
    }, 0);
    return () => clearTimeout(wait);
  }, [phone, restored, tenantId, viewer]);
  useEffect(() => { if (restored) keepUnsaved(tenantId, viewer, withLinkNames(fields.definition), saved.definition, older); }, [restored, tenantId, viewer, fields.definition, saved.definition, older]);
  const autosave = useAutosave({ value: savable, dirty: contentDirty, enabled: phone && !busy && !coverBusy && !stale, save: async (sent) => {
    // The address is saved when the person publishes, not while they are typing it. Only what was saved is taken over: what has been typed since stays.
    const result = await request<BioOwnerView>(endpoint, { method: "PUT", body: { version: latest.current.version, handle: saved.handle, definition: sent } });
    if (!result.ok) { fail(result); return false; }
    latest.current = result.data; stored.current = { handle: result.data.handle, definition: sent }; setData(result.data); setSaved(stored.current); setError("");
    return true;
  } });
  const sentFields = useRef(fields);
  async function save(): Promise<BioOwnerView | null> {
    setTouched(true);
    await autosave.settle();
    const sent = typed.current;
    if (Object.keys(fieldIssues(withLinkNames(sent.definition))).length || handleProblemNow) { setError(t("publishing.checkFields")); return null; }
    sentFields.current = sent;
    // A stored copy of a Settings value is saved empty even when nothing else changed, so that it follows.
    if (same(sent, stored.current) && JSON.stringify(followSettings(latest.current.draft, settings)) === JSON.stringify(latest.current.draft)) return latest.current;
    const result = await request<BioOwnerView>(endpoint, { method: "PUT", body: { version: latest.current.version, handle: sent.handle, definition: withLinkNames(sent.definition) } });
    if (!result.ok) { fail(result); return null; }
    latest.current = result.data; setData(result.data); const next = { handle: result.data.handle, definition: followSettings(result.data.draft, settings) }; stored.current = { handle: result.data.handle, definition: sent.definition }; setSaved(next);
    setFields((previous) => same(previous, sent) ? next : previous);
    return result.data;
  }
  // "New article" and "New event" leave the editor: what is typed is saved first; if it cannot be, the person is asked. Coming back opens the same block.
  const returnKey = `harvest-bio-return:${tenantId}`;
  async function beforeLeaving(href: string, block: string) {
    if (dirty && !await save() && navigationBlocked(href)) return false;
    sessionStorage.setItem(returnKey, block);
    return true;
  }
  const [returnTo, setReturnTo] = useState<string | null>(null);
  useEffect(() => {
    const wait = setTimeout(async () => {
      const block = sessionStorage.getItem(returnKey);
      if (!block) return;
      sessionStorage.removeItem(returnKey);
      // Back can show the page as it was loaded before that save: read what is stored now, and keep anything typed since.
      const result = await request<BioOwnerView>(endpoint, { method: "GET" });
      if (result.ok && result.data.version !== latest.current.version) {
        const before = stored.current, next = { handle: result.data.handle, definition: followSettings(result.data.draft, settings) };
        latest.current = result.data; stored.current = next; setData(result.data); setSaved(next);
        setFields((previous) => same(previous, before) ? next : previous);
      }
      setStep("content"); setReturnTo(block);
    }, 0);
    return () => clearTimeout(wait);
    // Once per return; the settings are those the page came with.
  }, [returnKey, endpoint, request]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (returnTo && !phone && step === "content") document.querySelector(`[data-bio-row="${returnTo}"]`)?.scrollIntoView({ block: "center" });
  }, [returnTo, phone, step]);
  async function run(action: "save" | "publish" | "unpublish") {
    setBusy(true); setError(""); setNotice(""); setStale(false);
    if (action === "unpublish") {
      const result = await request<BioOwnerView>(`${endpoint}/publication`, { method: "POST", body: { action, version: latest.current.version } });
      if (result.ok) { take(result.data); setNotice(t("unpublishedNotice")); } else fail(result);
      setConfirmUnpublish(false); setBusy(false); return;
    }
    let view = await save();
    // Publishing takes what is on screen: anything typed while that save ran is saved first.
    for (let again = 0; view && action === "publish" && again < 3 && !same(typed.current, sentFields.current); again += 1) view = await save();
    if (view && action === "publish") {
      const result = await request<BioOwnerView>(`${endpoint}/publication`, { method: "POST", body: { action, version: view.version } });
      if (result.ok) {
        setData(result.data); setNotice(t("publishedNotice")); setJustPublished(true); setTouched(false);
        // The forms that went live with it are no longer drafts.
        if (choices.formsCanPublish && choices.canCreateForms) setLiveForms((previous) => new Set([...previous, ...waitingForms.map((block) => block.formId!)]));
      } else fail(result);
    } else if (view) setNotice(t("savedNotice"));
    setBusy(false);
  }
  /** The page as the server answers it to a change that is not a save. A colleague's newer draft is never taken for ours: with nothing typed here it is
   * shown; with something typed, ours stays on the old version, so saving asks for a reload instead of writing over theirs. */
  function take(view: BioOwnerView) {
    const before = latest.current;
    if (JSON.stringify(view.draft) === JSON.stringify(before.draft) && view.handle === before.handle) { latest.current = view; setData(view); return; }
    if (same(typed.current, stored.current)) {
      const next = { handle: view.handle, definition: followSettings(view.draft, settings) };
      latest.current = view; stored.current = next; setData(view); setSaved(next); setFields(next); return;
    }
    const held = { ...view, version: before.version, draft: before.draft };
    latest.current = held; setData(held); setStale(true); setError(sharedMessage("Errors.thisRecordChangedReloadAndTryAgain"));
  }
  // Public or Unlisted applies at once, also to the published page; it is not part of the draft.
  async function setVisibility(visibility: BioOwnerView["visibility"]) {
    setBusy(true); setError(""); setNotice(""); setStale(false);
    const result = await request<BioOwnerView>(`${endpoint}/visibility`, { method: "PUT", body: { visibility } });
    if (result.ok) take(result.data); else fail(result);
    setBusy(false);
  }
  const photoChanged = ({ coverFileId, version }: CoverChange) => { setNotice(""); setData((previous) => ({ ...previous, photoFileId: coverFileId, version })); };
  const bannerChanged = ({ coverFileId, version }: CoverChange) => { setNotice(""); setData((previous) => ({ ...previous, coverFileId, version })); };

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setBlocks((blocks) => moveItem(blocks, blocks.findIndex((b) => b.id === active.id), blocks.findIndex((b) => b.id === over.id)));
  }
  const addBlock = (block: BioBlock) => setBlocks((blocks) => [...blocks, block]);
  const ids = () => definition.blocks.map((b) => b.id);
  const full = definition.blocks.length >= bioLimits.blocks;
  const hasMessage = definition.blocks.some((b) => b.type === "message"), hasGiving = definition.blocks.some((b) => b.type === "giving");
  // Blocks that show one thing the page has only once: a second copy would only repeat it.
  const once = (type: BioBlock["type"]) => definition.blocks.some((b) => b.type === type) ? "already" as const : undefined;
  const label = (b: BioBlock) => b.type === "link" ? (b.label || pastedLink(b.url).name || t("links.untitled")) : b.type === "event" ? (b.title || t("blocks.event"))
    : (b.type === "live" || b.type === "form") && b.title ? b.title : t(`blocks.${b.type}`);
  // Forms made or gone live while the builder is open.
  const [madeForms, setMadeForms] = useState<{ formId: string; title: string; signup: boolean }[]>([]), [liveForms, setLiveForms] = useState<ReadonlySet<string>>(() => new Set());
  const draftForms = [...madeForms.filter((form) => !form.signup), ...(choices.draftForms ?? [])].filter((form, at, all) => !liveForms.has(form.formId) && all.findIndex((other) => other.formId === form.formId) === at);
  const draftSignups = [...madeForms.filter((form) => form.signup), ...(choices.draftSignups ?? [])].filter((form, at, all) => !liveForms.has(form.formId) && all.findIndex((other) => other.formId === form.formId) === at);
  const waitingForms = definition.blocks.flatMap((block) => (block.type === "form" && block.formId && draftForms.some((form) => form.formId === block.formId))
    || (block.type === "newsletter" && block.formId && draftSignups.some((form) => form.formId === block.formId)) ? [block as BioBlock & { formId?: string }] : []);
  // What was refused while signed out is not left standing: the message goes, and on a computer the draft is saved (the phone builder saves itself).
  useSignedInAgain(() => { if (busy) return; setError(""); if (!phone && dirty) void run("save"); });
  const goneForms = new Set(choices.goneForms ?? []);
  const gone = (block: BioBlock) => (block.type === "form" || block.type === "newsletter") && Boolean(block.formId) && goneForms.has(block.formId!);
  const catalog = choices.catalog ?? [], downloads = catalog.filter((x) => x.kind === "download"), forms = choices.forms ?? [];
  // Rework PR 2 blocks: each starts on the first tab with empty fields the owner fills in (the publish check marks what is missing).
  const newBlocks: { type: BioBlock["type"]; disabled?: string; make: (id: string) => BioBlock }[] = [
    { type: "catalog", disabled: choices.courses?.length || choices.canCreateCourses ? undefined : "noCatalog", make: (id) => ({ type: "catalog", id, hidden: false, tab: firstTab, title: t("blocks.catalog"), itemIds: [], mode: "latest", seeAll: true }) },
    { type: "files", disabled: downloads.length ? undefined : "noDownloads", make: (id) => ({ type: "files", id, hidden: false, tab: firstTab, title: "", itemIds: [downloads[0].id] }) },
    // The files themselves, offered only where uploads are checked for malware.
    ...(choices.pdfsOn ? [{ type: "pdfs" as const, make: (id: string): BioBlock => ({ type: "pdfs", id, hidden: false, tab: firstTab, title: t("blocks.pdfs"), mode: "latest", added: [], fileIds: [], seeAll: true }) }] : []),
    { type: "form", disabled: forms.length ? undefined : "noForms", make: (id) => ({ type: "form", id, hidden: false, tab: firstTab, title: forms[0].title.slice(0, bioLimits.messageTitle), slug: forms[0].slug }) },
    { type: "video", make: (id) => ({ type: "video", id, hidden: false, tab: firstTab, title: "", provider: "youtube", videoId: "" }) },
    { type: "contacts", disabled: once("contacts"), make: (id) => ({ type: "contacts", id, hidden: false, tab: firstTab, title: t("blocks.contacts") }) },
    { type: "text", make: (id) => ({ type: "text", id, hidden: false, tab: firstTab, title: "", body: "" }) },
    { type: "about", disabled: once("about"), make: (id) => ({ type: "about", id, hidden: false, tab: firstTab, title: t("blocks.about") }) },
    { type: "services", disabled: once("services"), make: (id) => ({ type: "services", id, hidden: false, tab: firstTab, title: t("blocks.services") }) },
    { type: "locations", disabled: once("locations"), make: (id) => ({ type: "locations", id, hidden: false, tab: firstTab, title: t("blocks.locations") }) },
    // The ministry's own livestream takes the typed Live block's place where livestreams are on; typed blocks already on a page stay.
    choices.liveOn ? { type: "stream", disabled: once("stream"), make: (id) => ({ type: "stream", id, hidden: false, tab: firstTab, title: "" }) }
      : { type: "live", make: (id) => ({ type: "live", id, hidden: false, tab: firstTab, title: t("blocks.live"), url: "https://", on: false }) },
    { type: "testimonials", make: (id) => ({ type: "testimonials", id, hidden: false, tab: firstTab, items: [{ id: newBlockId([]), quote: "", name: "", role: "" }] }) },
    // Rework PR 3. A gallery is added empty-titled and is saved once it holds a picture (the schema needs at least one).
    { type: "gallery", make: (id) => ({ type: "gallery", id, hidden: false, tab: firstTab, title: "", fileIds: [] }) },
    { type: "share", disabled: once("share"), make: (id) => ({ type: "share", id, hidden: false, tab: firstTab, title: t("blocks.share") }) },
    { type: "articles", make: (id) => ({ type: "articles", id, hidden: false, tab: firstTab, title: t("blocks.articles"), mode: "latest", slugs: [], seeAll: true }) },
    { type: "events", make: (id) => ({ type: "events", id, hidden: false, tab: firstTab, title: t("blocks.events"), mode: "latest", slugs: [], seeAll: true }) },
    ...(choices.booking ? [{ type: "booking" as const, disabled: choices.booking.length ? undefined : "bookingNone" as const, make: (id: string): BioBlock => ({ type: "booking", id, hidden: false, tab: firstTab, title: "", kinds: [] }) }] : []),
    { type: "countdown", make: (id) => ({ type: "countdown", id, hidden: false, tab: firstTab, title: "", at: new Date(opened + 7 * 86_400_000).toISOString().slice(0, 16) + ":00.000Z", url: "" }) },
  ];

  // U05-03: a starting layout per kind of ministry. It only adds what is missing, and everything it adds can be moved or removed.
  const suggested = suggestedBlockTypes(audience, { catalog: catalog.length > 0, community: choices.communities.length > 0, signup: choices.signups.length > 0 })
    .filter((type) => !definition.blocks.some((block) => block.type === type));
  // Some are added from the menu's own entries rather than from the list of new blocks.
  const suggestedBlock = (type: (typeof suggested)[number], id: string): BioBlock => {
    if (type === "message") return { type, id, hidden: false, tab: secondTab, title: t("blocks.message") };
    if (type === "giving") return { type, id, hidden: false, tab: secondTab, title: t("blocks.giving") };
    if (type === "community") return { type, id, hidden: false, tab: firstTab, communityId: choices.communities[0].id };
    if (type === "newsletter") return { type, id, hidden: false, tab: secondTab, slug: choices.signups[0].slug };
    return newBlocks.find((item) => item.type === type)!.make(id);
  };
  function addSuggested() {
    setBlocks((blocks) => {
      const used = blocks.map((block) => block.id);
      return [...blocks, ...suggested.map((type) => { const block = suggestedBlock(type, newBlockId(used)); used.push(block.id); return block; })];
    });
  }
  const contentIssue = Object.keys(issues).some((key) => !key.startsWith("social:"));
  const done = { profile: Boolean(definition.name.trim() || settings.name) && hasPhoto, // About and Service times count only once they have something public to show.
    content: definition.blocks.some((b) => !b.hidden && (!isFactBlock(b) || factBlock(b, blockFacts).length > 0)) && !contentIssue, details: Object.values(facts ?? {}).some((value) => Array.isArray(value) ? value.length > 0 : Boolean(value)), design: true, publish: published && !data.unpublishedChanges };
  const profileIssue = !done.profile || Object.keys(issues).some((key) => key.startsWith("social:"));
  const stepList = steps.map((id) => ({ id, label: t(`steps.${id}`), done: done[id], attention: touched && ((id === "profile" && profileIssue) || (id === "content" && contentIssue) || (id === "publish" && Boolean(handleProblemNow))) }));
  const phase = published ? (data.unpublishedChanges || dirty ? "changes" : "published") : "draft";
  const status = <StatusBadge tone={published ? "success" : "pending"} label={t(`status.${phase}`)} dot />;
  const title = t("title");
  const actions = <>
    <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href={messagesHref}><Inbox aria-hidden="true" />{data.newMessages ? t("messagesNew", { count: data.newMessages }) : t("messages")}</Link></Button>
    {published && <Button type="button" variant="outline" className="min-h-11 max-lg:hidden" disabled={busy} onClick={() => setConfirmUnpublish(true)}>{t("unpublish")}</Button>}
    <Button type="button" className="min-h-11" disabled={busy || (published && !dirty && !data.unpublishedChanges)} onClick={() => void run("publish")}>{published ? t("publishChanges") : t("publish")}</Button>
  </>;
  const sidebar = { status: { kind: published ? "live" as const : "draft" as const, label: t(`status.${phase}`) }, back: { href: `/workspaces/${tenantId}/home`, label: t("back") }, dirty,
    openPage: published ? { href: path, label: t("openPage") } : undefined };

  // The preview shows what the page will: its own value, else the Settings one.
  const shown = useMemo(() => ({ ...definition, name: definition.name || live.name || "", bio: definition.bio || (definition.subtitle ? "" : live.bio ?? ""),
    socials: definition.socials.length ? definition.socials : live.socials }), [definition, live]);
  // Older articles found by search are kept after the newest ones, so "Latest" stays as it is.
  const [foundArticles, setFoundArticles] = useState<BioArticle[]>([]);
  const addFound = useCallback((post: BioArticle) => setFoundArticles((list) => list.some((other) => other.slug === post.slug) ? list : [...list, post]), []);
  const liveChoices = useMemo(() => {
    if (!addedGiving.length && !foundArticles.length) return choices;
    const articles = [...(choices.articles ?? [])];
    for (const post of foundArticles) if (!articles.some((other) => other.slug === post.slug)) articles.push(post);
    return { ...choices, giving: [...(choices.giving ?? []), ...addedGiving], articles, blog: choices.blog };
  }, [choices, addedGiving, foundArticles]);
  const view = useMemo(() => draftView(shown, liveChoices, ministryName, brandTheme, Boolean(photoSrc), Boolean(coverSrc), blockFacts, data.messagesAvailable), [shown, liveChoices, ministryName, brandTheme, photoSrc, coverSrc, blockFacts, data.messagesAvailable]);
  const forced = definition.scheme === "auto" ? undefined : definition.scheme;
  const preview = <div className="mx-auto w-full max-w-[22rem]" data-bio-preview>
    <div className={previewFrame} data-preview-card="">
      <div data-theme={forced} className={forced === "dark" ? "dark" : undefined}>
        <div className={cn("theme-preview max-h-[40rem] min-h-[28rem] overflow-y-auto bg-background text-foreground")} data-preview-brand={brandTheme ?? "original"} aria-label={t("previewHeading")} role="group">
          <BioPageView view={view} handle={fields.handle} preview photoUrl={photoSrc} coverUrl={coverSrc} galleryUrls={galleryUrls} givePage={choices.givePage} />
        </div>
      </div>
    </div>
  </div>;

  // An error shows once the person has left the field or the block, or tried to publish.
  const invalid = (id: string) => ((touched || visited.has(id)) && issues[id]) || undefined;

  /** The fields of one block, drawn inside whatever holds them: a row of the step list, or the phone builder's drawer. */
  function blockFields(block: BioBlock, bad: "url" | "required" | undefined, wrap: (fields: ReactNode) => ReactNode): ReactNode {
    switch (block.type) {
      case "link": return wrap(<>
        <Field data-invalid={bad === "required" || undefined}><FieldLabel htmlFor={`l-${block.id}`}>{t("links.label")}</FieldLabel>
          <Input id={`l-${block.id}`} className="min-h-11" maxLength={bioLimits.label} value={block.label} placeholder={pastedLink(block.url).name || undefined} aria-invalid={bad === "required" || undefined} onChange={(e) => patchBlock(block.id, { label: e.target.value })} />{bad === "required" && <FieldError>{t("links.labelProblem")}</FieldError>}</Field>
        <Field data-invalid={bad === "url" || undefined}><FieldLabel htmlFor={`u-${block.id}`}>{t("links.url")}</FieldLabel>
          <HttpsInput id={`u-${block.id}`} value={block.url} aria-invalid={bad === "url" || undefined} onChange={(url) => patchBlock(block.id, { url })}
            onDone={(address) => { const found = pastedLink(address); if (!found.url) return;
            patchBlock(block.id, { url: found.url, icon: block.icon ?? found.icon }); }} />{bad === "url" && <FieldError>{t("links.urlProblem")}</FieldError>}</Field>
        <Field><FieldLabel htmlFor={`i-${block.id}`}>{t("links.icon")}</FieldLabel>
          <NativeSelect id={`i-${block.id}`} className="min-h-11 w-full" value={block.icon ?? ""} onChange={(e) => patchBlock(block.id, { icon: e.target.value || null })}>
            <option value="">{t("links.noIcon")}</option>{bioIcons.map((icon) => <option key={icon} value={icon}>{t(`icons.${icon}`)}</option>)}</NativeSelect></Field></>);
      case "message": return wrap(<>
        <Field><FieldLabel htmlFor={`m-${block.id}`}>{t("blocks.messageTitle")}</FieldLabel>
          <Input id={`m-${block.id}`} className="min-h-11" maxLength={bioLimits.messageTitle} value={block.title} onChange={(e) => patchBlock(block.id, { title: e.target.value })} /></Field>
        <p className="self-end text-sm text-muted-foreground">{data.messagesAvailable ? t("blocks.messageHint") : t("blocks.messageOff")}</p></>);
      case "giving": return wrap(<GiveBlockFields block={block} problem={bad === "required"} tenantId={tenantId} methods={liveChoices.giving ?? []} canAdd={Boolean(choices.canAddGiving)}
        onChange={(patch) => patchBlock(block.id, patch)} onAdded={(method) => setAddedGiving((list) => [...list, method])} />);
      case "articles": return wrap(<ArticleBlockFields block={block} beforeLeaving={(href) => beforeLeaving(href, block.id)} tenantId={tenantId} articles={liveChoices.articles ?? []} onFound={addFound} blog={choices.blog ?? ""} canWrite={Boolean(choices.canWriteArticles)}
        onChange={(patch) => patchBlock(block.id, patch)} />);
      case "booking": return wrap(<BookingBlockFields block={block} tenantId={tenantId} hosts={choices.booking ?? []} onChange={(change) => patchBlock(block.id, change)} beforeLeaving={(href) => beforeLeaving(href, block.id)} />);
      case "events": return wrap(<EventBlockFields block={block} beforeLeaving={(href) => beforeLeaving(href, block.id)} tenantId={tenantId} events={choices.events ?? []} canCreate={Boolean(choices.canCreateEvents)}
        onChange={(patch) => patchBlock(block.id, patch)} />);
      case "pdfs": return wrap(<PdfBlockFields block={block} beforeLeaving={(href) => beforeLeaving(href, block.id)} tenantId={tenantId} files={choices.pdfs ?? []}
        onChange={(patch) => patchBlock(block.id, patch)} />);
      case "catalog": return wrap(<CourseBlockFields block={block} beforeLeaving={(href) => beforeLeaving(href, block.id)} tenantId={tenantId} courses={choices.courses ?? []} canCreate={Boolean(choices.canCreateCourses)}
        onChange={(patch) => patchBlock(block.id, patch)} />);
      case "event": return wrap(<>
        <Field data-invalid={bad === "required" || undefined}><FieldLabel htmlFor={`et-${block.id}`}>{t("blocks.eventTitle")}</FieldLabel>
          <Input id={`et-${block.id}`} className="min-h-11" maxLength={bioLimits.eventTitle} value={block.title} aria-invalid={bad === "required" || undefined} onChange={(e) => patchBlock(block.id, { title: e.target.value })} /></Field>
        <Field data-invalid={bad === "required" || undefined}><FieldLabel htmlFor={`ew-${block.id}`}>{t("blocks.eventWhen")}</FieldLabel>
          <Input id={`ew-${block.id}`} className="min-h-11" maxLength={bioLimits.eventWhen} value={block.when} aria-invalid={bad === "required" || undefined} onChange={(e) => patchBlock(block.id, { when: e.target.value })} />{bad === "required" && <FieldError>{t("links.labelProblem")}</FieldError>}</Field>
        <Field data-invalid={bad === "url" || undefined} className="sm:col-span-2"><FieldLabel htmlFor={`eu-${block.id}`}>{t("blocks.eventUrl")}</FieldLabel>
          <HttpsInput id={`eu-${block.id}`} value={block.url} aria-invalid={bad === "url" || undefined} onChange={(url) => patchBlock(block.id, { url })} onDone={(url) => patchBlock(block.id, { url: withHttps(url) })} />{bad === "url" && <FieldError>{t("links.urlProblem")}</FieldError>}</Field></>);
      case "community": { const c = choices.communities.find((x) => x.id === block.communityId); return wrap(<>
        <Field><FieldLabel htmlFor={`c-${block.id}`}>{t("blocks.communityPick")}</FieldLabel>
          <NativeSelect id={`c-${block.id}`} className="min-h-11 w-full" value={block.communityId} onChange={(e) => patchBlock(block.id, { communityId: e.target.value })}>
            {choices.communities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect></Field>
        {c && c.status !== "published" && <p className="self-end text-sm text-muted-foreground">{t("blocks.communityDraft")}</p>}</>); }
      case "form": if (block.formId) return wrap(<>
        <Field data-invalid={bad === "required" || undefined}><FieldLabel htmlFor={`f-${block.id}`}>{t("blocks.messageTitle")}</FieldLabel>
          <Input id={`f-${block.id}`} className="min-h-11" maxLength={bioLimits.messageTitle} value={block.title} aria-invalid={bad === "required" || undefined} onChange={(e) => patchBlock(block.id, { title: e.target.value })} />{bad === "required" && <FieldError>{t("links.labelProblem")}</FieldError>}</Field>
        <Link href={`/workspaces/${tenantId}/crm/forms/${block.formId}`} className="inline-flex min-h-11 items-center self-start text-sm font-medium underline-offset-4 hover:underline">{t("formChooser.edit")}</Link></>);
        return wrap(<><BioBlockFields block={block} choices={choices} issue={bad} patch={(change) => patchBlock(block.id, change)} onPhotos={(ids) => addPhotos(block.id, ids)} endpoint={endpoint} galleryUrls={galleryUrls} /></>);
      case "newsletter": if (block.formId) return wrap(<Link href={`/workspaces/${tenantId}/crm/forms/${block.formId}`} className="inline-flex min-h-11 items-center self-start text-sm font-medium underline-offset-4 hover:underline">{t("formChooser.edit")}</Link>);
        return wrap(<>
        <Field><FieldLabel htmlFor={`n-${block.id}`}>{t("blocks.newsletterPick")}</FieldLabel>
          <NativeSelect id={`n-${block.id}`} className="min-h-11 w-full" value={block.slug} onChange={(e) => patchBlock(block.id, { slug: e.target.value })}>
            {!choices.signups.some((s) => s.slug === block.slug) && <option value={block.slug}>{block.slug}</option>}
            {choices.signups.map((s) => <option key={s.slug} value={s.slug}>{s.title}</option>)}</NativeSelect></Field></>);
      default: return wrap(<><BioBlockFields block={block} choices={choices} issue={bad} patch={(change) => patchBlock(block.id, change)} onPhotos={(ids) => addPhotos(block.id, ids)} endpoint={endpoint} galleryUrls={galleryUrls} /></>);
    }
  }


  /** A grey menu line ends with a word or two; the full reason is read out. */
  const why = (reason: string) => <><span aria-hidden="true" className="ms-auto ps-4 text-xs text-muted-foreground">{t(reason === "already" ? "blocks.already" : "blocks.noneYet")}</span><span className="sr-only"> {t(`blocks.${reason}`)}</span></>;

  const designFields = <>
        <Field><FieldLabel htmlFor="bio-scheme">{t("design.scheme")}</FieldLabel>
          <NativeSelect id="bio-scheme" className="min-h-11 w-full" value={definition.scheme} onChange={(e) => setDefinition({ scheme: e.target.value as BioDefinition["scheme"] })}>
            {bioSchemes.map((s) => <option key={s} value={s}>{t(`design.schemes.${s}`)}</option>)}</NativeSelect></Field>
        <p className="text-sm text-muted-foreground">{t("design.brandNote")}</p>
        {/* With no way to give switched on there is no button to choose about. */}
        {choices.givePage && <label htmlFor="bio-give-button" className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">{t("design.giveButton")}
          <Switch id="bio-give-button" checked={definition.giveButton} onCheckedChange={(on) => setDefinition({ giveButton: on })} /></label>}
  </>;
  const handleField = (prefix: string) => <Field data-invalid={handleProblemNow ? true : undefined}><FieldLabel htmlFor="bio-handle">{t("publishing.handle")}</FieldLabel>
          <div className="flex min-h-11 items-stretch rounded-md border border-input has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50">
            <span className="flex items-center whitespace-nowrap rounded-l-md bg-muted px-3 text-sm text-muted-foreground" data-testid="bio-prefix">{prefix}</span>
            <input id="bio-handle" className="min-h-11 min-w-0 flex-1 rounded-r-md bg-transparent px-3 text-base outline-none disabled:opacity-60" value={fields.handle} maxLength={30} disabled={locked}
              aria-invalid={handleProblemNow ? true : undefined} aria-describedby="bio-handle-status" autoCapitalize="none" spellCheck={false}
              onChange={(e) => { setNotice(""); setFields((previous) => ({ ...previous, handle: e.target.value.toLowerCase() })); }} />
          </div>
          <p id="bio-handle-status" className="text-sm" role="status">{locked ? <span className="text-muted-foreground">{t("publishing.handleLocked")}</span>
            : handleProblemNow ? <span className="text-destructive">{t(`publishing.problems.${handleProblemNow}`)}</span>
            : fields.handle !== saved.handle && handleState.failed && handleState.value === fields.handle ? <span className="flex flex-wrap items-center gap-2 text-destructive">{t("publishing.handleUnchecked")}<Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={() => setHandleTry((value) => value + 1)}>{t("publishing.handleRetry")}</Button></span>
            : fields.handle !== saved.handle ? <span className="text-muted-foreground">{handleState.checking || handleState.value !== fields.handle ? t("publishing.handleChecking") : t("publishing.handleAvailable")}</span> : null}</p></Field>;
  const visibilityField = <div className="space-y-2"><p className="text-sm font-medium">{t("publishing.visibility")}</p>
          <RadioGroup value={data.visibility} disabled={busy} onValueChange={(value) => void setVisibility(value as BioOwnerView["visibility"])} className="grid gap-2 sm:grid-cols-2" aria-label={t("publishing.visibility")} data-bio-visibility>
            {(["public", "unlisted"] as const).map((value) => <Label key={value} htmlFor={`bio-visibility-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 font-normal">
              <RadioGroupItem id={`bio-visibility-${value}`} value={value} className={tapArea.box} />{t(`publishing.visibilities.${value}`)}</Label>)}
          </RadioGroup></div>;
  const publishFields = <>
        {handleField(`${base}${bioPath("")}`)}
        {visibilityField}
        {published && <div className="flex flex-wrap items-center gap-2"><Button asChild variant="outline" className="min-h-11"><a href={path} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{t("openPage")}</a></Button>
          <CopyButton value={`${origin}${bioPath(data.handle)}`} label={t("copyLink")} />
          {/* The share sheet visitors see: the link, the device share and a QR code to download (13 Dec fix 5). */}
          <div><BioShare title={t("share")} handle={data.handle} preview={false} shareUrl={`${origin}${bioPath(data.handle)}`} /></div></div>}
        {!(published && !checklist.length && !Object.keys(issues).length) && <div className="space-y-2"><p className="text-sm font-medium">{t("publishing.checklist")}</p>
          <ul className="space-y-1 text-sm text-muted-foreground" data-bio-checklist>
            <li className="flex items-center gap-2">{checklist.includes("name") ? <Circle className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}<span>{t("publishing.checkName")}</span></li>
            <li className="flex items-center gap-2">{checklist.includes("photo") ? <Circle className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}<span>{t("publishing.checkPhoto")}</span></li>
            <li className="flex items-center gap-2">{checklist.includes("empty") ? <Circle className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}<span>{t("publishing.checkBlock")}</span></li>
            <li className="flex items-center gap-2">{Object.keys(issues).length ? <Circle className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}<span>{t("publishing.checkFields")}</span></li>
            <li className="flex items-center gap-2">{dirty ? <Circle className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}<span>{t("publishing.checkSaved")}</span></li></ul></div>}
  </>;

  // The phone builder: the page's own header, its blocks, then the parts that open in a drawer (founder, 23 Dec; docs/design/page-builder.md).
  if (phone) {
    const grouped = definition.layout === "tabs";
    // A block whose tab is gone stands on its own below, until it is moved to one.
    const homeOf = (block: BioBlock) => definition.tabs.some((tab) => tab.id === block.tab) ? block.tab : "";
    const builderBlocks = definition.blocks.map((block) => ({ id: block.id, within: grouped ? homeOf(block) : undefined, label: label(block), hidden: block.hidden, problem: Boolean(invalid(block.id)) || gone(block),
      summary: gone(block) ? "" : older.some((item) => item.id === block.id) ? t("older.title") : waitingForms.some((item) => item.id === block.id) ? t("formChooser.notPublished") : blockSummary(block, label(block), t(`blocks.${block.type}`)), ...builderLooks[block.type] }));
    const onTab = (block: BioBlock, into?: string): BioBlock => into ? { ...block, tab: into } : block;
    const setTabs = (tabs: BioDefinition["tabs"]) => setDefinition({ tabs });
    const titleOf = (id: string) => tabOptions?.find((tab) => tab.id === id)?.name ?? "";
    const groups: BuilderRowGroup[] | undefined = grouped ? definition.tabs.map((tab, index) => ({ id: tab.id, title: titleOf(tab.id), open: true, hidden: tab.hidden, problem: Boolean(issues[`tab:${tab.id}`]),
      rename: { start: tab.id === newTab, value: tab.label, maxLength: bioLimits.tabLabel, placeholder: isLegacyTabId(tab.id) ? tabName(tab) : undefined, label: t("tabsEditor.name", { position: index + 1 }), apply: (label: string) => setTabs(definition.tabs.map((item) => item.id === tab.id ? { ...item, label } : item)) },
      actions: [
        { key: "hide", label: t(tab.hidden ? "tabsEditor.show" : "tabsEditor.hide", { tab: titleOf(tab.id) }), icon: tab.hidden ? Eye : EyeOff, run: () => setTabs(definition.tabs.map((item) => item.id === tab.id ? { ...item, hidden: !item.hidden } : item)) },
        { key: "up", label: t("tabsEditor.moveUp", { tab: titleOf(tab.id) }), icon: ArrowUp, disabled: index === 0, run: () => setTabs(moveItem(definition.tabs, index, index - 1)) },
        { key: "down", label: t("tabsEditor.moveDown", { tab: titleOf(tab.id) }), icon: ArrowDown, disabled: index === definition.tabs.length - 1, run: () => setTabs(moveItem(definition.tabs, index, index + 1)) },
        { key: "remove", label: t("tabsEditor.remove", { tab: titleOf(tab.id) }), icon: Trash2, destructive: true, disabled: definition.tabs.length < 2, run: () => removeTab(tab.id) },
      ] })) : undefined;
    // Removing a tab moves its blocks to the first remaining one, so nothing the owner built disappears.
    function removeTab(id: string) {
      const at = definition.tabs.findIndex((tab) => tab.id === id), gone = definition.tabs[at], rest = definition.tabs.filter((tab) => tab.id !== id);
      const moved = new Set(definition.blocks.filter((block) => block.tab === id).map((block) => block.id));
      if (!rest[0]) return;
      setDefinition({ tabs: rest, blocks: definition.blocks.map((block) => block.tab === id ? { ...block, tab: rest[0].id } : block) });
      notify.success(t("builder.tabRemoved"), { action: { label: t("builder.undo"), // Only the tab and its blocks' place come back: what was changed since stays.
        onClick: () => setFields((previous) => previous.definition.tabs.some((tab) => tab.id === id) ? previous : { ...previous, definition: { ...previous.definition,
          tabs: [...previous.definition.tabs.slice(0, at), gone, ...previous.definition.tabs.slice(at)], blocks: previous.definition.blocks.map((block) => moved.has(block.id) ? { ...block, tab: id } : block) } }) } });
    }
    if (groups && definition.blocks.some((block) => !homeOf(block))) groups.push({ id: "", title: t("tabsEditor.noTab") });
    const option = (type: BioBlock["type"], name: string, make: (id: string) => BioBlock, disabled?: string): BuilderAddOption => ({ key: type, name, disabled, short: disabled ? t(disabled === t("blocks.already") ? "blocks.already" : "blocks.noneYet") : undefined, ...builderLooks[type], group: t(`builder.groups.${builderLooks[type].group}`),
      add: (into?: string) => { const id = newBlockId(ids()); addBlock(onTab(make(id), into)); return id; } });
    const addOptions: BuilderAddOption[] = [
      option("link", t("blocks.link"), (id) => ({ type: "link", id, hidden: false, tab: firstTab, label: "", url: "", icon: null })),
      option("message", t("blocks.message"), (id) => suggestedBlock("message", id), hasMessage ? t("blocks.already") : undefined),
      // Events shows its first one large, so a second, hand-written featured block is offered only where there are no events.
      ...(choices.eventsOn ? [] : [option("event", t("blocks.event"), (id) => ({ type: "event", id, hidden: false, tab: firstTab, title: "", when: "", url: "https://" }))]),
      option("community", t("blocks.community"), (id) => suggestedBlock("community", id), choices.communities.length ? undefined : t("blocks.noCommunities")),
      option("giving", t("blocks.giving"), (id) => suggestedBlock("giving", id), hasGiving ? t("blocks.already") : undefined),
      option("newsletter", t("blocks.newsletter"), (id) => suggestedBlock("newsletter", id), choices.signups.length ? undefined : t("blocks.noSignups")),
      ...newBlocks.map((item) => option(item.type, t(`blocks.${item.type}`), item.make, item.disabled ? t(`blocks.${item.disabled}`) : undefined)),
    ].map((entry) => {
      if (entry.key !== "form" && entry.key !== "newsletter") return entry;
      const signup = entry.key === "newsletter";
      return { ...entry, disabled: undefined, short: undefined, choose: (done: (id: string) => void, into?: string) => <FormChooser tenantId={tenantId} published={signup ? choices.signups : forms} drafts={signup ? draftSignups : draftForms}
        canCreate={(signup ? choices.canCreateSignups : choices.canCreateForms) === true} signup={signup ? { lists: choices.lists ?? [], title: t("blocks.newsletter") } : undefined}
        onPick={(picked, created) => {
          const id = newBlockId(ids()), made = picked.formId ? { formId: picked.formId } : {};
          if (created && picked.formId) setMadeForms((list) => [{ formId: picked.formId!, title: picked.title, signup }, ...list]);
          addBlock(onTab(signup ? { type: "newsletter", id, hidden: false, tab: secondTab, slug: picked.slug, ...made }
            : { type: "form", id, hidden: false, tab: firstTab, title: picked.title.slice(0, bioLimits.messageTitle), slug: picked.slug, ...made }, into));
          done(id);
        }} /> };
    });
    const waiting = suggested.map((type) => ({ key: type, group: t(`builder.groups.${builderLooks[type].group}`), name: t(`blocks.${type}`), icon: builderLooks[type].icon, tone: builderLooks[type].tone,
      add: (into?: string) => { const id = newBlockId(ids()); addBlock(onTab(suggestedBlock(type, id), into)); return id; } }));
    function removeBlock(id: string) {
      const index = definition.blocks.findIndex((block) => block.id === id), block = definition.blocks[index];
      setBlocks((list) => list.filter((item) => item.id !== id));
      return () => setFields((previous) => previous.definition.blocks.some((item) => item.id === id) ? previous
        : { ...previous, definition: { ...previous.definition, blocks: [...previous.definition.blocks.slice(0, index), block, ...previous.definition.blocks.slice(index)] } });
    }
    const fieldsFor = (id: string) => {
      const block = definition.blocks.find((item) => item.id === id);
      if (!block) return null;
      if (gone(block)) return <p className="text-sm">{t("formChooser.gone")}</p>;
      const past = older.find((item) => item.id === block.id);
      return blockFields(block, invalid(block.id), (inner) => <div className="contents" onBlur={(event) => { if ((event.target as unknown as HTMLInputElement).value?.trim()) visit(block.id); }}>{past && <OlderTextNotice what={label(past.kind === "block" ? past.block : block)} onUse={() => takeOlder(past)} onDiscard={() => forgetOlder(past.id)} />}{inner}
        {tabOptions && (block.type !== "giving" || view.tabs.length > 1) && <Field><FieldLabel htmlFor={`tab-${block.id}`}>{t("blocks.tab")}</FieldLabel>
          <NativeSelect id={`tab-${block.id}`} className="min-h-11 w-full" value={block.tab} onChange={(e) => patchBlock(block.id, { tab: e.target.value as BioTabId })}>
            {tabOptions.map((tab) => <option key={tab.id} value={tab.id}>{tab.name}</option>)}</NativeSelect></Field>}
        {phone && block.type === "giving" && <PhoneSheetClose asChild><Button type="button" data-accent-action="" className="min-h-[52px] w-full rounded-full text-base">{t("blocks.giveDone")}</Button></PhoneSheetClose>}
        {/* The articles fields are taller than the drawer: Done stays in view, with room under it. */}
        {phone && (block.type === "articles" || block.type === "events" || block.type === "catalog" || block.type === "pdfs") && <div className="sticky bottom-0 z-10 bg-[var(--hv-sheet)] pt-2 after:absolute after:inset-x-0 after:top-full after:h-10 after:bg-[var(--hv-sheet)]">
          <PhoneSheetClose asChild><Button type="button" data-accent-action="" className="min-h-[52px] w-full rounded-full text-base" data-article-done="">{t("blocks.giveDone")}</Button></PhoneSheetClose></div>}</div>);
    };
    // Page views (aggregate, per UTC day, last 30 days; #506): a day without a row had no views (0), a withheld small count is unknown (null).
    const viewed = new Map(data.pageViews.map((row) => [row.day, row.views]));
    const days = Array.from({ length: 30 }, (_, back) => new Date(opened - (29 - back) * 86_400_000).toISOString().slice(0, 10));
    const viewPoints = days.map((day) => { const value = viewed.has(day) ? viewed.get(day)! : 0; return { day, value, availability: value === null ? "unavailable" as const : "available" as const }; });
    const withheld = viewPoints.some((point) => point.value === null), views = viewPoints.reduce((sum, point) => sum + (point.value ?? 0), 0);
    const clicks = Object.values(data.clicks).reduce((sum, value) => sum + value, 0);
    // Only what still stops publishing, each with the place that fixes it.
    const problems: BuilderProblem[] = [
      ...(checklist.includes("name") ? [{ key: "name", text: t("publishing.checkName"), section: "profile" }] : []),
      ...(checklist.includes("photo") ? [{ key: "photo", text: t("publishing.checkPhoto"), go: () => document.querySelector<HTMLButtonElement>('[data-image-slot="circle"] button')?.click() }] : []),
      ...(checklist.includes("empty") ? [{ key: "empty", text: t("publishing.checkBlock"), add: true }] : []),
      ...definition.blocks.filter((block) => issues[block.id]).map((block) => ({ key: block.id, text: t("builder.fix", { label: label(block) }), row: block.id })),
      ...(Object.keys(issues).some((key) => key.startsWith("social:")) ? [{ key: "socials", text: t("builder.fix", { label: t("links.socials") }), section: "profile" }] : []),
      ...(Object.keys(issues).some((key) => key.startsWith("tab:")) ? [{ key: "tabs", text: t("builder.fix", { label: t("tabsEditor.heading") }) }] : []),
    ];
    const liveBody = <div className="flex flex-col items-center gap-3 text-center" data-builder-live="">
      <p className="text-sm break-all" dir="ltr">{`${new URL(origin).host}${bioPath(data.handle)}`}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- a server-drawn SVG of the page address */}
      <img src={`${bioPath(data.handle)}/qr`} alt={t("public.qrAlt")} className="size-40 rounded-xl border bg-card p-2" />
      <Button asChild className={builderMainButton}><a href={path} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{t("openPage")}</a></Button>
      <Button type="button" variant="outline" className="h-12 w-full rounded-full" onClick={() => void copyText(`${origin}${bioPath(data.handle)}`).then((result) => { if (result !== "failed") notify.success(t("builder.copied")); })}><Copy aria-hidden="true" />{t("copyLink")}</Button>
      <div className="w-full [&_[data-bio-share]]:h-12 [&_[data-bio-share]]:rounded-full"><BioShare title={t("share")} handle={data.handle} preview={false} shareUrl={`${origin}${bioPath(data.handle)}`} /></div>
    </div>;
    // Everything that opens on this screen (preview, pictures, share, confirmations) closes on Back, one at a time.
    return <>
      <BuilderPhone title={title} status={status} savedNote={autosave.saving ? t("saving") : contentDirty ? t("builder.notSaved") : blocked ? t("builder.savedRest") : t("builder.saved")} onRetry={autosave.failed && !stale ? autosave.retry : undefined}
        backHref={`/workspaces/${tenantId}/home`} onPreview={() => setPreviewOpen(true)}
        menu={<DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("phone.more")} data-bio-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56" sheetTitle={title}>
            <DropdownMenuItem asChild className="min-h-11"><Link href={messagesHref}><Inbox aria-hidden="true" />{data.newMessages ? t("messagesNew", { count: data.newMessages }) : t("messages")}</Link></DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => setPublishOpen(true)}><Link2 aria-hidden="true" />{t("builder.address")}</DropdownMenuItem>
            {published && <DropdownMenuItem className="min-h-11" onSelect={() => setShareOpen(true)}><Share2 aria-hidden="true" />{t("share")}</DropdownMenuItem>}
            {published && <DropdownMenuItem asChild className="min-h-11"><a href={path} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{t("openPage")}</a></DropdownMenuItem>}
            {published && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => setConfirmUnpublish(true)}><EyeOff aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
          </DropdownMenuContent></DropdownMenu>}
        alerts={<>
          {errorNotice}
          {/* A changed block says so itself (its drawer); one that is gone, the name and the description have no row, so they are asked about here. */}
          {older.filter((item) => item.kind !== "block" || item.deleted).map((item) => <OlderTextNotice key={item.id} what={item.kind === "block" ? label(item.block) : item.value} onUse={() => takeOlder(item)} onDiscard={() => forgetOlder(item.id)} />)}
        </>}
        header={(open) => <BioPictureHeader tenantId={tenantId} endpoint={endpoint} version={data.version} showCover={definition.cover} name={shown.name} bio={shown.bio}
          cover={{ fileId: data.coverFileId, src: coverSrc, failed: banner.failed, onChange: bannerChanged }} photo={{ fileId: data.photoFileId, src: photoSrc, failed: photo.failed, onChange: photoChanged }}
          fromProfile={{ cover: settings.cover !== null, photo: settings.logo !== null }} onEdit={() => open("profile")} onShowCover={() => setDefinition({ cover: true })} onBusyChange={setCoverBusy} />}
        rows={{ reopen: returnTo,  title: t("builder.content"), items: builderBlocks, fields: fieldsFor, onClosed: visit,
          groups, onPlace: (id, group, before) => setBlocks((list) => placeInTab(list, id, group, before)),
          addGroup: grouped ? { label: t("tabsEditor.add"), disabled: definition.tabs.length >= bioLimits.tabs, run: () => { const id = newBlockId(definition.tabs.map((tab) => tab.id)); setNewTab(id); setTabs([...definition.tabs, { id, label: "", hidden: false }]); } } : undefined,
          // With one page and no tabs the list is one; with tabs a block moves among its own tab's blocks.
          onMove: (id, by) => setFields((previous) => { const list = previous.definition.blocks, index = list.findIndex((block) => block.id === id); return { ...previous, definition: { ...previous.definition, blocks: previous.definition.layout === "tabs" ? moveInTab(list, id, by) : moveItem(list, index, index + by) } }; }),
          onToggle: (id) => setFields((previous) => ({ ...previous, definition: { ...previous.definition, blocks: previous.definition.blocks.map((block) => block.id === id ? { ...block, hidden: !block.hidden } : block) } })),
          onRemove: removeBlock }}
        drawerNotice={errorNotice}
        add={{ label: t("blocks.addBlock"), searchLabel: t("builder.searchBlocks"), options: addOptions, suggested: full ? [] : waiting, full: full ? t("links.maxBlocks", { max: bioLimits.blocks }) : undefined }}
        sections={[
          { id: "profile", title: t("builder.profileSection"), icon: UserRound, tone: "blue", body: <BioProfileStep pictures={false} definition={definition} setDefinition={setDefinition} endpoint={endpoint} version={data.version} onBusyChange={setCoverBusy} touched={touched || Object.keys(issues).some((key) => key.startsWith("social:"))} issues={issues} settings={settings}
            cover={{ fileId: data.coverFileId, url: banner.url, failed: banner.failed, onChange: bannerChanged }} photo={{ fileId: data.photoFileId, url: photo.url, failed: photo.failed, onChange: photoChanged }} /> },
          { id: "design", title: t("steps.design"), icon: Palette, tone: "violet", body: <>{designFields}<p className="text-sm font-medium">{t("profile.photoAlign")}</p>
            <BuilderChoices chips id="bio-photo-align" label={t("profile.photoAlign")} value={definition.photoAlign} onChange={(value) => setDefinition({ photoAlign: value })} options={bioPhotoAligns.map((value) => ({ value, label: t(`profile.aligns.${value}`) }))} /><BioTabsEditor list={false} definition={definition} issues={touched ? issues : {}} onChange={setDefinition} tabName={tabName} /></> },
          { id: "details", title: t("steps.details"), icon: Landmark, tone: "teal", body: <MinistryDetailsStep tenantId={tenantId} canEdit={canEditDetails} /> },
          { id: "numbers", title: t("builder.numbers"), meta: t("phone.last30"), icon: ChartColumn, tone: "slate", body: <PhoneStatPair format={(value) => value.toLocaleString()} periodLabel={t("phone.period")} stats={[
            { key: "views", label: t("phone.views"), reading: { value: views, availability: withheld ? "partial" : "available" }, delta: null, points: viewPoints, color: "var(--chart-1)", note: t("phone.last30") },
            { key: "clicks", label: t("phone.clicks"), reading: { value: clicks, availability: "available" }, delta: null, points: [], color: "var(--chart-2)", note: t("phone.last30") },
          ]} /> },
        ]}
        publish={{ label: published ? t("publishChanges") : t("publish"), title: t("builder.publishTitle"), disabled: busy || (published && !dirty && !data.unpublishedChanges), open: publishOpen, onOpenChange: (next) => { setPublishOpen(next); if (!next) setJustPublished(false); },
          done: justPublished && published ? { title: t("builder.live"), body: liveBody } : undefined,
          problems, onConfirm: () => void run("publish"),
          body: <>
            {errorNotice}
            {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
            {/* The address is written once: the site, then the name the person chooses. */}
            <div data-builder-address="">{handleField(`${new URL(origin).host}${bioPath("")}`)}</div>
            {!locked && <p className="text-xs text-muted-foreground" data-builder-permanent="">{t("builder.permanent")}</p>}
            {published && <CopyButton value={`${origin}${bioPath(data.handle)}`} label={t("copyLink")} />}
            {waitingForms.length > 0 && <ul className="overflow-hidden rounded-[18px] bg-[var(--hv-field)] px-3" data-builder-also="">{waitingForms.map((block) => <li key={block.id} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] last:border-b-0">
              <AppTile app={{ icon: builderLooks[block.type].icon, tone: builderLooks[block.type].tone }} className="size-8" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{label(block)}</span><span className="block text-xs text-muted-foreground">{t(!choices.formsCanPublish ? "formChooser.staysOff" : !choices.canCreateForms ? "formChooser.needsRights" : "formChooser.alsoPublishes")}</span></span>
            </li>)}</ul>}
            <BuilderChoices id="bio-who" label={t("publishing.visibility")} value={data.visibility} disabled={busy} onChange={(value) => void setVisibility(value)}
              chips options={(["public", "unlisted"] as const).map((value) => ({ value, label: t(`publishing.visibilities.${value}`) }))} />
            {published && <div className="flex flex-wrap items-center gap-2"><Button asChild variant="outline" className="min-h-11"><a href={path} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />{t("openPage")}</a></Button>
              <div><BioShare title={t("share")} handle={data.handle} preview={false} shareUrl={`${origin}${bioPath(data.handle)}`} /></div></div>}
          </> }} />
      {published && <BioShare title={t("share")} handle={data.handle} preview={false} shareUrl={`${origin}${bioPath(data.handle)}`} controlled={{ open: shareOpen, onOpenChange: setShareOpen }} />}
      {/* Truly full screen on phones (founder, 11 Dec 2026): the public page edge to edge under the drawer's 44px back arrow, no phone frame. */}
      <PhoneDrawer open={previewOpen} onOpenChange={setPreviewOpen} title={t("preview")} size="full" bodyClassName="flex flex-col p-0" data-bio-preview-drawer="">
        <div data-theme={forced} className={cn("flex flex-1 flex-col", forced === "dark" ? "dark" : undefined)}>
          <div className="theme-preview @container flex-1 bg-background text-foreground" data-preview-brand={brandTheme ?? "original"} aria-label={t("previewHeading")} role="group" data-bio-preview-page>
            <BioPageView view={view} handle={fields.handle} preview photoUrl={photoSrc} coverUrl={coverSrc} galleryUrls={galleryUrls} givePage={choices.givePage} />
          </div>
        </div>
      </PhoneDrawer>
      <ConfirmDialog tone="destructive" open={confirmUnpublish} onOpenChange={setConfirmUnpublish} title={t("unpublishTitle")} description={t("unpublishBody")} cancelLabel={t("keepPublished")} confirmLabel={t("unpublish")} onConfirm={() => run("unpublish")} />
      <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
    </>;
  }

  return <EditorShell title={title} status={status} actions={actions} steps={stepList} current={step} onStep={(id) => setStep(id as Step)}
    stepsLabel={t("stepsLabel")} previewLabel={t("preview")} sidebar={sidebar} preview={preview}>
    {errorNotice}
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    <WizardLayout steps={stepList} current={step} onStepChange={(id) => setStep(id as Step)} stepsLabel={t("stepsLabel")} stepper={false} focusOnStepChange={hosted}>
      {step === "profile" && <BioProfileStep definition={definition} setDefinition={setDefinition} endpoint={endpoint} version={data.version} onBusyChange={setCoverBusy} touched={touched} issues={issues} settings={settings}
        cover={{ fileId: data.coverFileId, url: banner.url, failed: banner.failed, onChange: bannerChanged }} photo={{ fileId: data.photoFileId, url: photo.url, failed: photo.failed, onChange: photoChanged }} />}

      {step === "details" && <MinistryDetailsStep tenantId={tenantId} canEdit={canEditDetails} stepped />}

      {step === "content" && <div className="space-y-6">
        <FormSection title={<span className="text-base font-semibold">{t("tabsEditor.heading")}</span>}>
          <BioTabsEditor definition={definition} issues={touched ? issues : {}} onChange={setDefinition} tabName={tabName} />
        </FormSection>
        <FormSection title={<span className="text-base font-semibold">{t("links.heading")}</span>}>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" className="min-h-11" disabled={full} onClick={() => addBlock({ type: "link", id: newBlockId(ids()), hidden: false, tab: firstTab, label: "", url: "", icon: null })}><Plus aria-hidden="true" />{t("links.add")}</Button>
            <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" className="min-h-11" disabled={full}><Plus aria-hidden="true" />{t("blocks.addBlock")}</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem className="min-h-11" disabled={hasMessage} onSelect={() => addBlock({ type: "message", id: newBlockId(ids()), hidden: false, tab: secondTab, title: t("blocks.message") })}>{t("blocks.message")}{hasMessage && why("already")}</DropdownMenuItem>
                {!choices.eventsOn && <DropdownMenuItem className="min-h-11" onSelect={() => addBlock({ type: "event", id: newBlockId(ids()), hidden: false, tab: firstTab, title: "", when: "", url: "https://" })}>{t("blocks.event")}</DropdownMenuItem>}
                <DropdownMenuItem className="min-h-11" disabled={!choices.communities.length} onSelect={() => addBlock({ type: "community", id: newBlockId(ids()), hidden: false, tab: firstTab, communityId: choices.communities[0].id })}>{t("blocks.community")}{!choices.communities.length && why("noCommunities")}</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" disabled={hasGiving} onSelect={() => addBlock({ type: "giving", id: newBlockId(ids()), hidden: false, tab: secondTab, title: t("blocks.giving") })}>{t("blocks.giving")}{hasGiving && why("already")}</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" disabled={!choices.signups.length} onSelect={() => addBlock({ type: "newsletter", id: newBlockId(ids()), hidden: false, tab: secondTab, slug: choices.signups[0].slug })}>{t("blocks.newsletter")}{!choices.signups.length && why("noSignups")}</DropdownMenuItem>
                {newBlocks.map((item) => <DropdownMenuItem key={item.type} className="min-h-11" disabled={Boolean(item.disabled)} onSelect={() => addBlock(item.make(newBlockId(ids())))}>
                  {t(`blocks.${item.type}`)}{item.disabled && why(item.disabled)}</DropdownMenuItem>)}
              </DropdownMenuContent></DropdownMenu>
            {suggested.length > 0 && <Button type="button" variant="outline" className="min-h-11" disabled={definition.blocks.length + suggested.length > bioLimits.blocks} onClick={addSuggested} data-bio-suggested><Sparkles aria-hidden="true" />{t("blocks.suggested")}</Button>}
            {full && <span className="text-sm text-muted-foreground">{t("links.maxBlocks", { max: bioLimits.blocks })}</span>}
          </div>
          {definition.blocks.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground" data-bio-empty>{t("links.empty")}</p>
            : <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={onDragEnd}>
              <SortableContext items={ids()} strategy={verticalListSortingStrategy}>
                <ol className="space-y-3" aria-label={t("links.heading")}>{definition.blocks.map((block, index) => {
                  const shownInPreview = block.hidden || view.tabs.some((tabItem) => tabItem.blocks.some((rendered) => rendered.id === block.id));
                  const notShown = !shownInPreview ? (block.type === "message" && !data.messagesAvailable ? t("blocks.messageOff") : t("blocks.itemDraft")) : undefined;
                  const common = { block, index, count: definition.blocks.length, label: label(block), issue: issues[block.id], clicks: published ? (data.clicks[block.id] ?? 0) : undefined, notShown,
                    onMove: (by: number) => setBlocks((list) => moveItem(list, index, index + by)), onToggle: () => patchBlock(block.id, { hidden: !block.hidden }), onTab: (tab: BioTabId) => patchBlock(block.id, { tab }), tabs: tabOptions, onRemove: () => setBlocks((list) => list.filter((b) => b.id !== block.id)) };
                  const bad = invalid(block.id);
                  return blockFields(block, bad, (fields) => <BioBlockRow key={block.id} {...common}>{fields}</BioBlockRow>);
                })}</ol>
              </SortableContext></DndContext>}
        </FormSection>
      </div>}

      {step === "design" && <FormSection title={<span className="sr-only">{t("steps.design")}</span>}>{designFields}</FormSection>}

      {step === "publish" && <FormSection title={<span className="sr-only">{t("steps.publish")}</span>}>{publishFields}</FormSection>}
    </WizardLayout>
    <StickySaveBar guard={false} dirty={dirty} busy={busy && dirty} onSave={() => void run("save")} onDiscard={() => { setFields(saved); setError(""); setNotice(""); setTouched(false); }} saveLabel={t("saveDraft")} savingLabel={t("saving")} />
    <ConfirmDialog tone="destructive" open={confirmUnpublish} onOpenChange={setConfirmUnpublish} title={t("unpublishTitle")} description={t("unpublishBody")} cancelLabel={t("keepPublished")} confirmLabel={t("unpublish")} onConfirm={() => run("unpublish")} />
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </EditorShell>;
}
