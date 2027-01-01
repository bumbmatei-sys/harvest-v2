"use client";
import { SignInAgainLine } from "@/components/sign-in-again";
import Link from "next/link";
import { ArchiveSheet } from "./archive-community";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, Check, ArrowLeft, Camera, ChevronRight, CircleAlert, DoorOpen, Ellipsis, ExternalLink, Eye, Hash, Info, Package, Radio, Redo2, ShieldCheck, Smile, Trophy, Undo2, Users, UserRound, CircleHelp, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BuilderHeader, BuilderChoices, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { useAutosave } from "@/components/builder/use-autosave";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HarvestPauseNotice, type HarvestPause } from "@/components/communities/harvest-pause-notice";
import { ListInDiscover } from "@/components/discover/list-in-discover";
import type { OwnListing } from "@/lib/discover-ui";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EditorMembers } from "@/components/communities/editor-members";
import { CommunityLivePreview } from "@/components/communities/community-preview";
import { CalmCover } from "@/components/cards/calm-cover";
import { BannedWordsEditor } from "@/components/communities/banned-words-editor";
import { ChatChannelsEditor, type ChatSettings } from "@/components/communities/chat/chat-channels-editor";
import { ForumCategoriesEditor, type ForumCategory } from "@/components/communities/forum-categories-editor";
import { CommunityInvites, type CommunityInvite } from "@/components/communities/community-invites";
import { CommunityShelfEditor, type ShelfOption } from "@/components/communities/community-shelf-editor";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { usePreviewMenu, type PreviewOptions } from "@/components/editor/preview-panel";
import { DrawerFlush, type Flush } from "@/components/communities/drawer-flush";
import { MemberInviteSetting } from "@/components/communities/member-invite-setting";
import { SearchableSelect } from "@/components/searchable-select";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { forumLimits } from "@/lib/forum";
import { QuestionListEditor } from "@/components/forms/question-list-editor";
import { RulesListEditor } from "@/components/communities/rules-list-editor";
import { CommunityApplications, type ApplicationQueue } from "@/components/communities/community-applications";
import type { Question } from "@/lib/questions";
import { useCrmRequest } from "@/components/crm/request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useStepParam } from "@/hooks/use-step-param";
import { communityFieldTargets, fieldForControl, type CommunityField, type CommunityPreviewTab, type PreviewViewer, communityPreviewFields, isCommunityField, type PreviewDevice } from "@/lib/editor-preview";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { communityAddressLocked, nextSlug, slugFollowsName, publishChecklist } from "@/lib/community-editor";
import type { PhoneTone } from "@/lib/phone-apps";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { UpLink } from "@/components/shared/up-link";

export type EditableCommunity = { id: string; slug: string; name: string; tagline: string | null; status: "draft" | "published" | "archived"; archivedAt?: string | Date | null;
  visibility: "listed" | "unlisted" | "hidden"; allowOpen: boolean; allowApply: boolean; allowInvite: boolean; allowEntitlement: boolean; version: number; /** M20: member invite links (saved at once, outside the draft). */ memberInvitesEnabled?: boolean;
  description: string | null; rulesList: string[]; joinQuestions: Question[]; discoverOptIn: boolean; holdFirstPosts: boolean; bannedWords: string[]; welcomeMessage: string | null; introCategoryId: string | null;
  /** Who can create forum posts: everyone (default) or only hosts (owner, admin, moderator); replies stay open either way. */
  forumPosting?: "everyone" | "hosts";
  /** Set the first time the community is published, never cleared: the address is then locked for good. */
  firstPublishedAt?: string | Date | null;
  /** 0188: the optional square picture (a ready upload); it is chosen through its own route, not the Save bar. */
  pictureFileId?: string | null;
  /** 0253: the optional landscape cover of the member hero on phones; chosen through its own route, like the picture. */
  coverFileId?: string | null };
/** The rows of the screen; each opens its own drawer. `?step=` takes these ids, and the older step names. */
export type CommunityPart = "about" | "join" | "before" | "channels" | "members" | "live" | "products" | "welcome" | "safety";
const oldNames: Record<string, CommunityPart> = { joining: "join", people: "members" };
const fieldParts: Partial<Record<CommunityField, CommunityPart>> = { description: "about", rules: "before", questions: "before", admission: "join", welcome: "welcome" };

/** A choice as drawn: its name, and under it what it means. */

/** A row opens its drawer; with `href` it is a link to the page that does the work (the ministry's Livestream page). */
function Row({ part, icon, tone, title, sub, href, onOpen }: { part: CommunityPart; icon: LucideIcon; tone: PhoneTone; title: string; sub: string; href?: string; onOpen: (part: CommunityPart) => void }) {
  const look = "flex min-h-14 w-full items-center gap-3 border-b border-[var(--hv-row-line)] py-2 text-start outline-none last:border-b-0 focus-visible:ring-[3px] focus-visible:ring-ring/50";
  const inside = <><AppTile app={{ icon, tone }} className="size-9" />
    <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{title}</span><span className="block truncate text-[13px] text-muted-foreground">{sub}</span></span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></>;
  return href ? <Link href={href} prefetch={false} data-editor-row={part} className={look}>{inside}</Link>
    : <button type="button" onClick={() => onOpen(part)} data-editor-row={part} className={look}>{inside}</button>;
}
const card = "rounded-[20px] bg-card px-3 shadow-soft";
/** One choice of a list, as drawn: the name, and its mark at the end. */
const choice = "flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] font-normal last:border-b-0";
/** Rows inset in one soft box, as the app's check-mark choices are drawn. */
const inset = "rounded-[18px] bg-[var(--hv-field)] px-3";
const insetRow = "flex min-h-14 items-center gap-3 px-3.5 py-2 text-sm font-normal";
const heading = "px-3 text-[13px] font-semibold text-muted-foreground";

export type CommunityMember = { userId: string; name: string; role: string; status: string; /** M20: a moderator who answers support conversations. */ canManageSupport?: boolean };
type Fields = Pick<EditableCommunity, "name" | "slug" | "tagline" | "visibility" | "allowOpen" | "allowApply" | "allowInvite" | "allowEntitlement" | "description" | "rulesList" | "joinQuestions" | "discoverOptIn" | "holdFirstPosts" | "bannedWords" | "welcomeMessage" | "introCategoryId" | "forumPosting">;
const optionalText = ["tagline", "description", "welcomeMessage"] as const;
// Compared with the keys in one order: the database gives a saved question back with its keys rearranged.
const ordered = (value: unknown): unknown => Array.isArray(value) ? value.map(ordered) : value && typeof value === "object" && !(value instanceof Date) ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => x.localeCompare(y)).map(([k, v]) => [k, ordered(v)])) : value;
const equal = (a: unknown, b: unknown) => JSON.stringify(ordered(a ?? null)) === JSON.stringify(ordered(b ?? null));
// What is sent: trimmed rules and questions, with blank rules and blank options dropped.
const cleanRules = (rules: string[]) => rules.map((r) => r.trim()).filter(Boolean);
const cleanQuestions = (questions: Question[]) => questions.map((q) => ({ ...q, label: q.label.trim(), ...(q.options ? { options: q.options.map((o) => o.trim()).filter(Boolean) } : {}) }));
const admissionKeys = ["allowOpen", "allowApply", "allowInvite", "allowEntitlement"] as const;
const fieldsOf = (c: EditableCommunity): Fields => ({ name: c.name, slug: c.slug, tagline: c.tagline, visibility: c.visibility, allowOpen: c.allowOpen, allowApply: c.allowApply,
  allowInvite: c.allowInvite, allowEntitlement: c.allowEntitlement, description: c.description, rulesList: c.rulesList, joinQuestions: c.joinQuestions, discoverOptIn: c.discoverOptIn,
  holdFirstPosts: c.holdFirstPosts, bannedWords: c.bannedWords, welcomeMessage: c.welcomeMessage, introCategoryId: c.introCategoryId, forumPosting: c.forumPosting ?? "everyone" });
// What is sent: trimmed text, blank rules and blank options dropped. Comparing what would be sent keeps typing a space from saving for ever.
const outgoing = (f: Fields): Fields => ({ ...f, name: f.name.trim(), ...Object.fromEntries(optionalText.map((key) => [key, f[key]?.trim() || null])), rulesList: cleanRules(f.rulesList), joinQuestions: cleanQuestions(f.joinQuestions) });
const same = (a: Fields, b: Fields) => (Object.keys(a) as (keyof Fields)[]).every((key) => equal(a[key], b[key]));

export function CommunityEditor({ initial, members, invites, applications, categories, chat, shelf, live, endpoint, listHref, host, writable, discoverTenant, discoverListing, harvestPause, archive }: {
  /** 0184: Harvest staff paused this community; owners and admins see the staff reason. */
  harvestPause?: HarvestPause | null; initial: EditableCommunity; members: CommunityMember[]; invites: CommunityInvite[];
  applications: ApplicationQueue | null; categories: ForumCategory[]; chat?: ChatSettings | null;
  /** C13/C16: the Classroom and Products step (free catalogue gate); absent, the step stays "Coming soon". */
  shelf?: { tenantId: string; items: ShelfOption[]; writable: boolean } | null;
  /** Community Live L2: the community's streams while the Live gate is on; absent, the Live step is left out. */
  live?: { /** The ministry's Livestream page, where streams are set up. */ href: string } | null; endpoint: string; listHref: string; host: string; writable: boolean;
  /** The ministry id when unified Discover is open (non-production gate): the opt-in becomes the shared List in Discover card. Absent, the original checkbox stays. */
  discoverTenant?: string; discoverListing?: OwnListing; /** Given to a ministry owner of a published community: it can be archived. */ archive?: { tenantId: string } }) {
  const t = useTranslations("CommunityEditor"), screens = useTranslations("CommunityScreens"), app = useTranslations("Builder"), request = useCrmRequest(), router = useRouter();
  // Categories made from the intro picker, until the server list includes them.
  const [madeCategories, setMadeCategories] = useState<ForumCategory[]>([]), [newCategory, setNewCategory] = useState<string | null>(null);
  const allCategories = [...categories, ...madeCategories.filter((made) => !categories.some((c) => c.id === made.id))];
  const [data, setData] = useState(initial), [fields, setFields] = useState(() => fieldsOf(initial));
  const [open, setOpen] = useState<CommunityPart | "pictures" | "preview" | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [history, setHistory] = useState<{ past: Fields[]; future: Fields[] }>({ past: [], future: [] }), typed = useRef({ key: "", at: 0 });
  // The address follows the title until the owner edits it by hand; a published address never changes here.
  const [slugFollows, setSlugFollows] = useState(() => slugFollowsName(initial));
  const [rulesOn, setRulesOn] = useState(initial.rulesList.length > 0), [questionsOn, setQuestionsOn] = useState(initial.joinQuestions.length > 0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [conflict, setConflict] = useState(false);
  // The preview stands beside the rows from 1280px; narrower screens open it from the menu.
  const phone = useMediaQuery("(max-width: 1023.98px)"), wide = useMediaQuery("(min-width: 1280px)");
  // The picture is saved the moment it is chosen (the shared cover picker's own requests); it bumps the community version like a save.
  const picture = useEventCoverUrl(`${endpoint}/picture`, data.pictureFileId ?? null), [pictureBusy, setPictureBusy] = useState(false);
  const pictureChanged = ({ coverFileId, version }: CoverChange) => setData((previous) => ({ ...previous, pictureFileId: coverFileId, version }));
  const cover = useEventCoverUrl(`${endpoint}/cover-image`, data.coverFileId ?? null), [coverBusy, setCoverBusy] = useState(false);
  const coverChanged = ({ coverFileId, version }: CoverChange) => setData((previous) => ({ ...previous, coverFileId, version }));
  // Live preview: its tab and viewer outlive the drawer closing; a pending field is focused once it has rendered.
  const [previewTab, setPreviewTab] = useState<CommunityPreviewTab>("page"), [viewer, setViewer] = useState<PreviewViewer>("visitor"), [device, setDevice] = useState<PreviewDevice>("phone");
  const [highlight, setHighlight] = useState<CommunityField | null>(null), [focusField, setFocusField] = useState<{ id: string; n: number } | null>(null);
  const focusCount = useRef(0);
  const sending = outgoing(fields), stored = outgoing(fieldsOf(data));
  const dirty = !same(sending, stored);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || pictureBusy || coverBusy);
  const checklist = publishChecklist(fields), missing = checklist.filter((item) => !item.done);
  // Locked for good once ever published (an unpublished community keeps its address, so shared links keep working).
  const addressLocked = communityAddressLocked(data);
  useEffect(() => {
    const onFocus = (event: FocusEvent) => setHighlight(event.target instanceof HTMLElement ? fieldForControl(event.target.id) : null);
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);
  useEffect(() => {
    if (!focusField) return;
    // A drawer draws a moment after it is asked for.
    const timer = setTimeout(() => {
      const node = document.getElementById(focusField.id);
      if (!node) return;
      node.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      if (!(node as HTMLButtonElement).disabled) node.focus({ preventScroll: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [focusField]);
  /** Click-to-field and "Edit this": open the field's drawer (or stay on the screen), then focus the control. */
  function goToField(field: CommunityField) {
    setOpen(fieldParts[field] ?? null);
    setFocusField({ id: communityFieldTargets[field].target, n: ++focusCount.current });
  }
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => {
    setNotice("");
    // One undo step per run of typing in one field.
    const now = Date.now(), together = typed.current.key === key && now - typed.current.at < 1000;
    typed.current = { key, at: now };
    if (!together) setHistory((h) => ({ past: [...h.past.slice(-49), fields], future: [] }));
    setFields((previous) => ({ ...previous, [key]: value }));
  };
  function step(direction: "undo" | "redo") {
    const from = direction === "undo" ? history.past : history.future;
    const next = from[from.length - 1];
    if (!next) return;
    typed.current = { key: "", at: 0 };
    setHistory(direction === "undo" ? { past: from.slice(0, -1), future: [...history.future, fields] } : { past: [...history.past, fields], future: from.slice(0, -1) });
    // Once published the address is locked: undo never brings an older one back.
    setFields(addressLocked ? { ...next, slug: data.slug } : next); setRulesOn(next.rulesList.length > 0); setQuestionsOn(next.joinQuestions.length > 0); setSlugFollows(false);
  }

  function fail(result: { status: number; error: string }) { setConflict(result.status === 409); setError(result.error); }
  async function createCategory(name: string) {
    const result = await request<ForumCategory>(`${endpoint}/categories`, { method: "POST", body: { name, emoji: null, hostsOnly: false } });
    if (!result.ok) return result.error;
    setMadeCategories((list) => [...list, result.data]);
    set("introCategoryId", result.data.id);
  }
  // The saved row is kept beside what is on the screen; the screen is never written over.
  const latest = useRef(initial);
  useEffect(() => { latest.current = data; }, [data]);
  async function save(value: Fields): Promise<EditableCommunity | null> {
    const from = latest.current, before = outgoing(fieldsOf(from));
    const changes = Object.fromEntries((Object.keys(value) as (keyof Fields)[]).filter((key) => !equal(value[key], before[key])).map((key) => [key, value[key]]));
    if (!Object.keys(changes).length) return from;
    setError(""); setConflict(false);
    const result = await request<EditableCommunity>(endpoint, { method: "PATCH", body: { version: from.version, ...changes } });
    if (!result.ok) { fail(result); return null; }
    latest.current = result.data; setData(result.data);
    // Lists and the address may be tidied on the way in: show them as stored, unless they changed while saving.
    const kept = fieldsOf(result.data);
    setFields((current) => { const now = outgoing(current); return { ...current, ...Object.fromEntries((["rulesList", "joinQuestions", "bannedWords", "slug"] as const).filter((key) => key in changes && equal(now[key], value[key])).map((key) => [key, kept[key]])) }; });
    return result.data;
  }
  // A draft saves a moment after a change, once its drawer is closed (half-typed rules, questions and addresses are never sent). A published
  // community is live, so it changes only with Save changes.
  const autosave = useAutosave({ value: sending, dirty, enabled: writable && data.status !== "published" && !conflict && !busy && (open === null || open === "preview") && !!sending.name,
    save: async (value) => !!(await save(value)) });
  async function publish(published: boolean) {
    setBusy(true); setError(""); setNotice(""); setConflict(false);
    await autosave.settle();
    const saved = await save(sending);
    if (saved) {
      const result = await request<EditableCommunity>(`${endpoint}/publish`, { method: "POST", body: { version: saved.version, published } });
      if (result.ok) { latest.current = result.data; setData(result.data); setNotice(t(published ? "publishedNotice" : "unpublishedNotice")); } else fail(result);
    }
    setBusy(false);
  }

  async function saveChanges() {
    setBusy(true); setNotice("");
    if (await save(sending)) setNotice(t("one.changesSaved"));
    setBusy(false);
  }

  const openRow = (part: CommunityPart) => setOpen(part);
  // The drawers with their own lists save at once; the rows read them again when the drawer closes. While they are being read, `?step=` is left alone:
  // changing the address under a refresh makes the router load the whole page again.
  const [refreshing, startRefresh] = useTransition();
  // What is typed in a drawer but not yet added is stored before it closes, however it is closed.
  const [flushes] = useState(() => new Set<Flush>()), closing = useRef(false);
  const [discarding, setDiscarding] = useState(false);
  function leaveDrawer() {
    if (open === "channels" || open === "members" || open === "products") startRefresh(() => router.refresh());
    setOpen(null);
  }
  async function close() {
    if (closing.current) return;
    closing.current = true;
    try {
      // Refused by the server: ask before the words are dropped, so nobody is held in the drawer.
      for (const flush of flushes) if (!(await flush())) { setDiscarding(true); return; }
      leaveDrawer();
    } finally { closing.current = false; }
  }
  const partIds: CommunityPart[] = ["about", "join", "before", "channels", "members", ...(live ? ["live" as const] : []), ...(shelf ? ["products" as const] : []), "welcome", "safety"];
  useStepParam({ steps: [...partIds.filter((part) => part !== "live"), ...Object.keys(oldNames)].map((id) => ({ id })), current: !refreshing && open && open !== "pictures" && open !== "preview" ? open : "", onStep: (id) => setOpen(oldNames[id] ?? id as CommunityPart), focus: () => {} });

  const published = data.status === "published";
  const openPage = published ? { href: `/communities/${data.slug}`, label: t("openPage") } : undefined;
  const stateLine = [t(`status.${data.status}`), autosave.failed || error ? t("one.notSaved") : !sending.name ? t("one.notSaved") : autosave.saving || (dirty && !published) || (busy && dirty) ? t("saving") : dirty ? t("one.unsaved") : t("one.saved")].join(", ");
  const admissions = admissionKeys.filter((key) => fields[key]).map((key) => t(`one.ways.${key}`));
  const waiting = applications?.applications.filter((row) => row.status === "pending").length ?? 0;
  const linked = shelf?.items.filter((item) => item.linked) ?? [];
  const questionCount = cleanQuestions(fields.joinQuestions).filter((q) => q.label).length, ruleCount = cleanRules(fields.rulesList).length;
  const subs: Record<CommunityPart, string> = {
    about: fields.description?.trim() || t("one.addAbout"),
    join: admissions.join(", ") || t("one.noWay"),
    before: questionCount || ruleCount ? t("one.beforeSub", { questions: questionCount, rules: ruleCount }) : t("one.nothing"),
    channels: t("one.channelsSub", { posts: categories.length, chat: chat?.channels.filter((channel) => !channel.archived).length ?? 0 }),
    members: writable ? t("one.membersSub", { people: members.filter((m) => m.status === "active").length, waiting }) : t("one.managersOnly"),
    live: t("openLivestream"),
    products: linked.length ? t("one.shelfSub", { count: linked.length }) : t("one.nothing"),
    welcome: fields.welcomeMessage?.trim() || t("one.noWelcome"),
    safety: fields.holdFirstPosts ? t("one.holds") : t("one.postsNow"),
  };
  const titles: Record<CommunityPart, string> = { about: t("one.about"), join: t("one.join"), before: t("one.before"), channels: t("steps.channels"), members: t("one.members"),
    live: t("one.live"), products: t("one.products"), welcome: t("previewWelcome"), safety: t("one.safety") };
  const looks: Record<CommunityPart, [LucideIcon, PhoneTone]> = { about: [Info, "blue"], join: [Users, "blue"], before: [CircleHelp, "violet"], channels: [Hash, "green"], members: [UserRound, "orange"],
    live: [Radio, "rose"], products: [Package, "teal"], welcome: [Smile, "violet"], safety: [ShieldCheck, "green"] };
  const row = (part: CommunityPart) => <Row key={part} part={part} icon={looks[part][0]} tone={looks[part][1]} title={titles[part]} sub={subs[part]} href={part === "live" ? live?.href : undefined} onOpen={openRow} />;

  const previewOptions: PreviewOptions = { tabs: [{ id: "page", label: t("previewPage") }, { id: "welcome", label: t("previewWelcome") }], tab: previewTab, onTab: (id) => setPreviewTab(id as CommunityPreviewTab),
    device, onDevice: setDevice, fields: communityPreviewFields(previewTab, viewer).map((id) => ({ id, label: t(`previewFields.${id}`) })), onEdit: (field) => { if (isCommunityField(field)) goToField(field); } };
  const previewMenu = usePreviewMenu(previewOptions);
  const menu = <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52" onCloseAutoFocus={previewMenu.onCloseAutoFocus}>
      {wide && <>{previewMenu.items}<DropdownMenuSeparator /></>}
      {!wide && <DropdownMenuItem className="min-h-11" onSelect={() => setOpen("preview")}><Eye aria-hidden="true" />{t("preview")}</DropdownMenuItem>}
      {phone && <>
        <DropdownMenuItem className="min-h-11" disabled={!history.past.length} onSelect={() => step("undo")}><Undo2 aria-hidden="true" />{t("one.undo")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" disabled={!history.future.length} onSelect={() => step("redo")}><Redo2 aria-hidden="true" />{t("one.redo")}</DropdownMenuItem></>}
      {openPage && <DropdownMenuItem asChild className="min-h-11"><a href={openPage.href} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{openPage.label}</a></DropdownMenuItem>}
      {published && <DropdownMenuItem asChild className="min-h-11"><Link href={`/communities/${data.slug}/moderation`} prefetch={false}><ShieldCheck aria-hidden="true" />{t("moderation")}</Link></DropdownMenuItem>}
      <DropdownMenuItem asChild className="min-h-11"><Link href={`${listHref}/${data.id}/points`} prefetch={false}><Trophy aria-hidden="true" />{t("points")}</Link></DropdownMenuItem>
      {published && writable && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => void publish(false)}><DoorOpen aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
      {archive && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={() => setArchiving(true)}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>;
  const publishButton = writable && (published
    ? dirty && <Button type="button" className={cn(builderMainButton, "lg:w-auto lg:px-6")} disabled={busy || !sending.name} onClick={() => void saveChanges()} data-save-changes="">{t("one.saveChanges")}</Button>
    : <Button type="button" className={cn(builderMainButton, "lg:w-auto lg:px-6")} disabled={busy || missing.length > 0} onClick={() => void publish(true)} data-publish="">{t("publish")}</Button>);
  const stillNeeded = writable && !published && missing.length > 0 && <ul className={card} aria-label={t("checklist")} data-still-needed="">
    {missing.map((item) => <li key={item.key} className="flex min-h-12 items-center gap-3 text-sm"><CircleAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" />{t(`checks.${item.key}`)}</li>)}</ul>;

  const identity = <div className="overflow-hidden rounded-[20px] bg-card shadow-soft max-lg:-mx-4 max-lg:-mt-3 max-lg:rounded-none max-lg:bg-transparent max-lg:shadow-none" data-community-identity="">
    <div className="relative h-40 max-lg:h-48">
      {!cover.url && <CalmCover seed={data.slug} />}
      {/* eslint-disable-next-line @next/next/no-img-element -- a signed address on Harvest's own file route */}
      {cover.url && <img src={cover.url} alt="" onError={cover.failed} className="absolute inset-0 size-full object-cover" />}
      <Button type="button" variant="secondary" className="absolute end-3 bottom-9 min-h-11 rounded-full" onClick={() => setOpen("pictures")} data-change-pictures=""><Camera aria-hidden="true" />{t(data.coverFileId ? "one.change" : "one.addCover")}</Button>
    </div>
    <div className="relative -mt-6 flow-root rounded-t-[25px] bg-card px-4 pb-4 max-lg:bg-background max-lg:pb-0" data-community-sheet="">
      <button type="button" aria-label={t("one.changePicture")} onClick={() => setOpen("pictures")} className="relative -mt-8 grid size-20 place-items-center overflow-visible rounded-[22px] border-4 border-card bg-primary text-2xl font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {picture.url && data.pictureFileId
          // eslint-disable-next-line @next/next/no-img-element -- a signed address on Harvest's own file route
          ? <img src={picture.url} alt="" onError={picture.failed} className="size-full rounded-[18px] object-cover" />
          : <span aria-hidden="true">{(fields.name.trim()[0] ?? "").toUpperCase()}</span>}
        <span className="absolute -end-2 -bottom-2 grid size-8 place-items-center rounded-full bg-card text-foreground shadow-soft"><Camera aria-hidden="true" className="size-4" /></span>
      </button>
      <Input id="community-name" aria-label={t("name")} placeholder={t("name")} className="mt-3 h-11 border-0 bg-transparent px-0 text-2xl font-bold tracking-[-0.5px] md:text-2xl shadow-none dark:bg-transparent" value={fields.name} maxLength={80} required disabled={!writable}
        onChange={(e) => { const value = e.target.value; set("name", value); if (slugFollows && !addressLocked) setFields((previous) => ({ ...previous, slug: nextSlug(previous.slug, value, true) })); }} />
      <Input id="community-tagline" aria-label={t("tagline")} placeholder={t("tagline")} className="h-11 border-0 bg-transparent px-0 text-[15px] text-muted-foreground shadow-none dark:bg-transparent" value={fields.tagline ?? ""} maxLength={160} disabled={!writable} onChange={(e) => set("tagline", e.target.value)} />
    </div>
  </div>;

  const drawer = open && open !== "pictures" && open !== "preview" ? open : null;
  const preview = (surface: "column" | "sheet") => <CommunityLivePreview surface={surface} draft={fields} host={host} options={previewOptions} viewer={viewer} onViewer={setViewer}
    picture={data.pictureFileId ? picture.url ?? null : null} cover={data.coverFileId ? cover.url ?? null : null} highlight={highlight} />;

  return <div className={cn("space-y-3", publishButton && "max-lg:pb-28")} data-community-editor="" data-density="comfortable" {...(phone ? { "data-builder-screen": "", "data-tablet-screen": "editor" } : {})}>
    {phone ? <BuilderHeader title={t("typeLabel")} savedNote="" status={stateLine} backHref={listHref} menu={menu} />
      : <header className="flex items-center gap-3">
        <PhoneRoundButton asChild label={app("back")}><UpLink href={listHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>
        <div className="min-w-0 flex-1"><h1 className="truncate text-xl font-semibold">{fields.name.trim() || t("previewUntitled")}</h1><p className="text-[13px] text-muted-foreground" role="status">{stateLine}</p></div>
        <PhoneRoundButton label={t("one.undo")} disabled={!history.past.length} onClick={() => step("undo")}><Undo2 aria-hidden="true" className="size-5" /></PhoneRoundButton>
        <PhoneRoundButton label={t("one.redo")} disabled={!history.future.length} onClick={() => step("redo")}><Redo2 aria-hidden="true" className="size-5" /></PhoneRoundButton>
        {menu}{publishButton}
      </header>}
    {harvestPause && <HarvestPauseNotice pause={harvestPause} endpoint={endpoint} writable={writable} />}
    {!writable && <Alert><AlertDescription>{t("readOnly")}</AlertDescription></Alert>}
    <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}{conflict && <Button variant="outline" className="min-h-11" onClick={() => { if (dirty) setDestination(location.href); else location.reload(); }}>{t("reload")}</Button>}</AlertDescription></Alert>}</SignInAgainLine>
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,520px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        {identity}
        <div className={card}>{(["join", "before", "channels", "about"] as const).map(row)}</div>
        <div className={card}>{(["members", "live", "products", "welcome", "safety"] as const).filter((part) => partIds.includes(part)).map(row)}</div>
        {stillNeeded}
      </div>
      {wide && <aside aria-label={t("preview")} className="sticky top-4 min-w-0 rounded-[20px] bg-muted/50 px-2 py-3" data-community-preview="">{preview("column")}</aside>}
    </div>
    {phone && publishButton && <div className="fixed inset-x-0 bottom-0 z-20 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]">{publishButton}</div>}

    <PhoneSheet open={drawer !== null} onOpenChange={(next_) => { if (!next_) void close(); }}>
      {drawer && <PhoneSheetContent fit dirty={false} title={titles[drawer]} closeLabel={app("back")} className="overflow-y-auto lg:!max-w-xl" data-editor-drawer={drawer}>
        <DrawerFlush value={flushes}><div className={cn("space-y-4", builderFields)} data-density="comfortable">
          {drawer === "about" && <>
            <Field><FieldLabel htmlFor="community-description">{t("description")}</FieldLabel><Textarea id="community-description" className="resize-none" rows={5} value={fields.description ?? ""} maxLength={2000} disabled={!writable} onChange={(e) => set("description", e.target.value)} /></Field>
            <Field><FieldLabel htmlFor="community-address">{t("address")}</FieldLabel>
              <InputGroup className="min-h-12 rounded-[14px] border-0 bg-[var(--hv-field)] shadow-none [&_input]:!bg-transparent dark:bg-[var(--hv-field)]"><InputGroupAddon><InputGroupText>{screens("addressPrefix")}</InputGroupText></InputGroupAddon>
                <InputGroupInput id="community-address" value={fields.slug} maxLength={48} required readOnly={!writable || addressLocked} aria-describedby={addressLocked ? "community-address-locked" : undefined}
                  onChange={(e) => { setSlugFollows(false); set("slug", e.target.value.toLowerCase()); }} /></InputGroup>
              {addressLocked && <FieldDescription id="community-address-locked">{t("addressLocked")}</FieldDescription>}</Field>
          </>}
          {drawer === "join" && <>
            <fieldset><legend className={cn(heading, "mb-1")}>{t("admission")}</legend><div className={inset}>
              {admissionKeys.filter((key) => key !== "allowEntitlement" || data.allowEntitlement).map((key) => <Label key={key} htmlFor={`community-${key}`} className={cn(insetRow, "relative border-t border-[var(--form-line)] first:border-t-0 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50")}><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{t(`admissions.${key}`)}</span><span className="block text-xs text-muted-foreground">{t(`one.wayHints.${key}`)}</span></span>
                <Checkbox id={`community-${key}`} className="peer sr-only" checked={fields[key]} disabled={!writable} onCheckedChange={(checked) => set(key, checked === true)} />
                <Check aria-hidden="true" className={cn("size-5 shrink-0 text-[var(--hv-blue)]", !fields[key] && "invisible")} /></Label>)}
            </div></fieldset>
            {/* "Everyone" is the choice to appear in Discover; the platform still approves it there. */}
            <div><p className={cn(heading, "mb-1")}>{t("visibility")}</p>
              <BuilderChoices id="community-visibility" label={t("visibility")} value={fields.visibility} disabled={!writable}
                onChange={(value) => { set("visibility", value); setFields((previous) => ({ ...previous, discoverOptIn: value === "listed" })); }}
                options={(["listed", "unlisted", "hidden"] as const).map((value) => ({ value, label: t(`visibilities.${value}`), hint: t(`one.findHints.${value}`) }))} /></div>
            {published && <MemberInviteSetting slug={data.slug} initial={!!data.memberInvitesEnabled} disabled={!writable || !data.allowInvite} />}
            {fields.visibility === "listed" && discoverTenant && <ListInDiscover compact tenantId={discoverTenant} type="community" id={data.id} initial={discoverListing} canEdit={writable}
              community={{ optIn: fields.discoverOptIn, eligible: published && data.visibility === "listed", onOptInChange: (value) => set("discoverOptIn", value) }} />}
            {fields.visibility === "listed" && !discoverTenant && !fields.discoverOptIn && <div className={inset}><Label htmlFor="community-discover" className={choice}><span className="flex-1">{t("showInDiscover")}</span>
              <Checkbox id="community-discover" checked={false} disabled={!writable} onCheckedChange={(checked) => set("discoverOptIn", checked === true)} /></Label></div>}
          </>}
          {drawer === "before" && <>
            <div className="space-y-3"><Label htmlFor="community-rules-on" className={cn(insetRow, inset, "px-6")}><span className="flex-1">{t("rulesSwitch")}</span><Switch id="community-rules-on" checked={rulesOn} disabled={!writable}
              onCheckedChange={(on) => { setRulesOn(on); set("rulesList", on ? (fields.rulesList.length ? fields.rulesList : [""]) : []); }} /></Label>
              {rulesOn && <RulesListEditor rules={fields.rulesList} onChange={(next_) => set("rulesList", next_)} disabled={!writable} />}</div>
            <div className="space-y-3"><Label htmlFor="community-questions-on" className={cn(insetRow, inset, "px-6")}><span className="flex-1">{t("questionsSwitch")}</span><Switch id="community-questions-on" checked={questionsOn} disabled={!writable}
              onCheckedChange={(on) => { setQuestionsOn(on); if (!on) set("joinQuestions", []); }} /></Label>
              {questionsOn && <QuestionListEditor questions={fields.joinQuestions} onChange={(next_) => set("joinQuestions", next_)} disabled={!writable} />}</div>
          </>}
          {drawer === "channels" && <>
            <div><p className={cn(heading, "mb-1")}>{t("forumPosting")}</p>
              <BuilderChoices id="community-forum-posting" label={t("forumPosting")} value={fields.forumPosting ?? "everyone"} disabled={!writable} onChange={(value) => set("forumPosting", value)}
                options={(["everyone", "hosts"] as const).map((value) => ({ value, label: t(`forumPostingValues.${value}`) }))} /></div>
            <ForumCategoriesEditor endpoint={endpoint} initial={allCategories} writable={writable} title={t("forumCategories")} />
            {chat && <div className="space-y-2"><h3 className={heading}>{t("chatChannels")}</h3><ChatChannelsEditor slug={data.slug} initial={chat} members={members} /></div>}
          </>}
          {drawer === "members" && (!writable ? <p className="text-sm text-muted-foreground">{t("membersManagersOnly")}</p> : <>
            <CommunityInvites endpoint={endpoint} initial={invites} roster={(invite) => <EditorMembers slug={data.slug} invite={invite}
              members={members.map((member) => ({ id: member.userId, name: member.name, role: member.role, status: member.status,
                support: chat && published && member.role === "moderator" && member.status === "active" ? !!member.canManageSupport : undefined,
                profileHref: published && member.status === "active" ? `/communities/${data.slug}/members/${encodeURIComponent(member.userId)}` : undefined }))} />} />
            {applications && (fields.allowApply || applications.applications.length > 0) && <CommunityApplications endpoint={endpoint} initial={applications} />}
          </>)}
          {drawer === "products" && shelf && <CommunityShelfEditor tenantId={shelf.tenantId} communityId={data.id} initial={shelf.items} writable={shelf.writable} />}
          {drawer === "welcome" && <>
            <Field><FieldLabel htmlFor="community-welcome">{t("welcomeMessage")}</FieldLabel>
              <Textarea id="community-welcome" className="resize-none" rows={4} value={fields.welcomeMessage ?? ""} maxLength={1000} disabled={!writable} onChange={(e) => set("welcomeMessage", e.target.value)} /></Field>
            <Field><FieldLabel htmlFor="community-intro-category">{t("introCategory")}</FieldLabel>
              <SearchableSelect id="community-intro-category" className={cn("min-h-12 w-full", !writable && "pointer-events-none opacity-50")} value={fields.introCategoryId ?? undefined}
                onChange={(value) => set("introCategoryId", value ?? null)} options={allCategories.map((c) => ({ value: c.id, label: c.emoji ? `${c.emoji} ${c.name}` : c.name }))}
                allLabel={t("noIntroCategory")} placeholder={t("noIntroCategory")} searchLabel={t("searchCategories")} emptyLabel={t("noCategoryMatch")}
                createNew={writable ? { label: t("newCategory"), onSelect: (name) => setNewCategory(name) } : undefined} />
              <NameSheet open={newCategory !== null} onOpenChange={(next_) => !next_ && setNewCategory(null)} title={t("newCategory")} label={t("categoryName")}
                initial={newCategory ?? ""} maxLength={forumLimits.categoryName} submitLabel={t("createCategory")} onSubmit={createCategory} /></Field>
          </>}
          {drawer === "safety" && <>
            <Label htmlFor="community-hold-first" className={cn(choice, card)}><span className="flex-1">{t("holdFirstPosts")}</span>
              <Switch id="community-hold-first" checked={fields.holdFirstPosts} disabled={!writable} onCheckedChange={(on) => set("holdFirstPosts", on)} /></Label>
            <BannedWordsEditor words={fields.bannedWords} onChange={(next_) => set("bannedWords", next_)} disabled={!writable} />
          </>}
          <Button type="button" variant="default" className={builderMainButton} onClick={() => void close()} data-drawer-done="">{t("one.done")}</Button>
        </div></DrawerFlush>
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={open === "pictures"} onOpenChange={(next_) => { if (!next_) setOpen(null); }}>
      <PhoneSheetContent fit dirty={false} title={t("one.pictures")} closeLabel={app("back")} className="overflow-y-auto" data-editor-drawer="pictures">
        <div className="space-y-4" data-density="comfortable">
          <EventCoverPicker variant="square" namespace="CommunityEditor.picture" endpoint={`${endpoint}/picture`} saved coverFileId={data.pictureFileId ?? null} version={data.version}
            url={picture.url} onUrlFailed={picture.failed} onChange={pictureChanged} onBusyChange={setPictureBusy} disabled={!writable || busy} />
          <EventCoverPicker namespace="CommunityEditor.cover" endpoint={`${endpoint}/cover-image`} saved coverFileId={data.coverFileId ?? null} version={data.version}
            url={cover.url} onUrlFailed={cover.failed} onChange={coverChanged} onBusyChange={setCoverBusy} disabled={!writable || busy} />
          <Button type="button" variant="default" className={builderMainButton} onClick={() => setOpen(null)} data-drawer-done="">{t("one.done")}</Button>
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={!wide && open === "preview"} onOpenChange={(next_) => { if (!next_) setOpen(null); }}>
      {open === "preview" && <PhoneSheetContent title={t("preview")} closeLabel={app("back")} className="h-[92dvh] max-h-[92dvh] lg:!h-[85dvh] lg:!max-w-2xl" data-editor-drawer="preview">
        <div className="min-h-0 flex-1">{preview("sheet")}</div>
      </PhoneSheetContent>}
    </PhoneSheet>
    {archive && <ArchiveSheet tenantId={archive.tenantId} community={{ id: data.id, name: data.name }} open={archiving} onOpenChange={setArchiving} />}
    <ConfirmDialog open={discarding} onOpenChange={setDiscarding} title={t("discardTitle")} description={t("discardBody")} cancelLabel={t("keepEditing")} confirmLabel={t("discard")} onConfirm={leaveDrawer} />
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(next_) => { if (!next_) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </div>;
}
