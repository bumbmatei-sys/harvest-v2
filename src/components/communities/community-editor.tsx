"use client";
import Link from "next/link";
import { ArchiveSheet } from "./archive-community";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, CircleCheck, Circle, DoorOpen, Ellipsis, ExternalLink, Hash, Info, LayoutTemplate, MessageSquare, Package, Radio, Rocket, ShieldCheck, Tag, Trophy, Users, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PillRow } from "@/components/phone-nav/page-pills";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { HarvestPauseNotice, type HarvestPause } from "@/components/communities/harvest-pause-notice";
import { ListInDiscover } from "@/components/discover/list-in-discover";
import type { OwnListing } from "@/lib/discover-ui";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSection } from "@/components/form-section";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { WizardLayout } from "@/components/wizard-layout";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { MemberList } from "@/components/communities/member-list";
import { EditorShell } from "@/components/editor/editor-shell";
import { useEditorHosted } from "@/components/editor/editor-context";
import { CommunityJoinCard } from "@/components/communities/join-card";
import { CommunityLivePreview } from "@/components/communities/community-preview";
import { BannedWordsEditor } from "@/components/communities/banned-words-editor";
import { ChatChannelsEditor, type ChatSettings } from "@/components/communities/chat/chat-channels-editor";
import { ForumCategoriesEditor, type ForumCategory } from "@/components/communities/forum-categories-editor";
import { CommunityInvites, type CommunityInvite } from "@/components/communities/community-invites";
import { CommunityShelfEditor, type ShelfOption } from "@/components/communities/community-shelf-editor";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { MemberInviteSetting } from "@/components/communities/member-invite-setting";
import { SupportAccessSwitch } from "@/components/communities/support-access-switch";
import { SearchableSelect } from "@/components/searchable-select";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { forumLimits } from "@/lib/forum";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuestionFields } from "@/components/forms/question-fields";
import { QuestionListEditor } from "@/components/forms/question-list-editor";
import { RulesListEditor } from "@/components/communities/rules-list-editor";
import { CommunityApplications, type ApplicationQueue } from "@/components/communities/community-applications";
import type { Question } from "@/lib/questions";
import { useCrmRequest } from "@/components/crm/request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { communityFieldTargets, fieldForControl, type CommunityField, type CommunityPreviewTab, type PreviewViewer } from "@/lib/editor-preview";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { checklistStep, communityAddressLocked, nextSlug, slugFollowsName, comingSoonSteps, communityEditorSteps, publishChecklist, stepNeedsAttention, type CommunityEditorStep } from "@/lib/community-editor";
import { prefersReducedMotion } from "@/lib/motion";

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
/** Icons of the editor's steps as phone pills (Harvest Mobile M8, scroll-shadow11 PillRow). */
const stepIcons: Record<CommunityEditorStep, LucideIcon> = { offer: Tag, basics: Info, joining: DoorOpen, channels: Hash, messages: MessageSquare, people: Users, products: Package, live: Radio, page: LayoutTemplate, publish: Rocket };
export type CommunityMember = { userId: string; name: string; role: string; status: string; /** M20: a moderator who answers support conversations. */ canManageSupport?: boolean };
type Fields = Pick<EditableCommunity, "name" | "slug" | "tagline" | "visibility" | "allowOpen" | "allowApply" | "allowInvite" | "allowEntitlement" | "description" | "rulesList" | "joinQuestions" | "discoverOptIn" | "holdFirstPosts" | "bannedWords" | "welcomeMessage" | "introCategoryId" | "forumPosting">;
const optionalText = ["tagline", "description", "welcomeMessage"] as const;
const equal = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// What is sent: trimmed rules and questions, with blank rules and blank options dropped.
const cleanRules = (rules: string[]) => rules.map((r) => r.trim()).filter(Boolean);
const cleanQuestions = (questions: Question[]) => questions.map((q) => ({ ...q, label: q.label.trim(), ...(q.options ? { options: q.options.map((o) => o.trim()).filter(Boolean) } : {}) }));
const admissionKeys = ["allowOpen", "allowApply", "allowInvite", "allowEntitlement"] as const;
const fieldsOf = (c: EditableCommunity): Fields => ({ name: c.name, slug: c.slug, tagline: c.tagline, visibility: c.visibility, allowOpen: c.allowOpen, allowApply: c.allowApply,
  allowInvite: c.allowInvite, allowEntitlement: c.allowEntitlement, description: c.description, rulesList: c.rulesList, joinQuestions: c.joinQuestions, discoverOptIn: c.discoverOptIn,
  holdFirstPosts: c.holdFirstPosts, bannedWords: c.bannedWords, welcomeMessage: c.welcomeMessage, introCategoryId: c.introCategoryId, forumPosting: c.forumPosting ?? "everyone" });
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
  const t = useTranslations("CommunityEditor"), screens = useTranslations("CommunityScreens"), request = useCrmRequest();
  // Categories made from the intro picker, until the server list includes them.
  const [madeCategories, setMadeCategories] = useState<ForumCategory[]>([]), [newCategory, setNewCategory] = useState<string | null>(null);
  const allCategories = [...categories, ...madeCategories.filter((made) => !categories.some((c) => c.id === made.id))];
  const [data, setData] = useState(initial), [fields, setFields] = useState(() => fieldsOf(initial));
  const [step, setStep] = useState<CommunityEditorStep>("basics");
  // The address follows the title until the owner edits it by hand; a published address never changes here.
  const [slugFollows, setSlugFollows] = useState(() => slugFollowsName(initial));
  const [rulesOn, setRulesOn] = useState(initial.rulesList.length > 0), [questionsOn, setQuestionsOn] = useState(initial.joinQuestions.length > 0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [conflict, setConflict] = useState(false);
  const hosted = useEditorHosted();
  // The picture is saved the moment it is chosen (the shared cover picker's own requests); it bumps the community version like a save.
  const picture = useEventCoverUrl(`${endpoint}/picture`, data.pictureFileId ?? null), [pictureBusy, setPictureBusy] = useState(false);
  const pictureChanged = ({ coverFileId, version }: CoverChange) => setData((previous) => ({ ...previous, pictureFileId: coverFileId, version }));
  const cover = useEventCoverUrl(`${endpoint}/cover-image`, data.coverFileId ?? null), [coverBusy, setCoverBusy] = useState(false);
  const coverChanged = ({ coverFileId, version }: CoverChange) => setData((previous) => ({ ...previous, coverFileId, version }));
  // Live preview (shell slice 3b): its tab and viewer outlive the sheet closing; a pending field is focused once its step has rendered.
  const [previewTab, setPreviewTab] = useState<CommunityPreviewTab>("page"), [viewer, setViewer] = useState<PreviewViewer>("visitor");
  const [highlight, setHighlight] = useState<CommunityField | null>(null), [focusField, setFocusField] = useState<{ id: string; n: number } | null>(null);
  const focusCount = useRef(0);
  const dirty = !same(fields, fieldsOf(data));
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || pictureBusy || coverBusy);
  const checklist = publishChecklist(fields);
  // Locked for good once ever published (an unpublished community keeps its address, so shared links keep working).
  const addressLocked = communityAddressLocked(data);
  useEffect(() => {
    if (!hosted) return;
    const onFocus = (event: FocusEvent) => setHighlight(event.target instanceof HTMLElement ? fieldForControl(event.target.id) : null);
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [hosted]);
  useEffect(() => {
    if (!focusField) return;
    const node = document.getElementById(focusField.id);
    if (!node) return;
    node.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    if (!(node as HTMLButtonElement).disabled) node.focus({ preventScroll: true });
  }, [focusField]);
  /** Click-to-field and the Edit this list: show the field's step, then scroll to and focus the control. */
  function goToField(field: CommunityField) {
    const { step: target, target: id } = communityFieldTargets[field];
    setStep(target as CommunityEditorStep);
    setFocusField({ id, n: ++focusCount.current });
  }
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => { setNotice(""); setFields((previous) => ({ ...previous, [key]: value })); };

  function fail(result: { status: number; error: string }) { setConflict(result.status === 409); setError(result.error); }
  async function createCategory(name: string) {
    const result = await request<ForumCategory>(`${endpoint}/categories`, { method: "POST", body: { name, emoji: null, hostsOnly: false } });
    if (!result.ok) return result.error;
    setMadeCategories((list) => [...list, result.data]);
    set("introCategoryId", result.data.id);
  }
  async function save(): Promise<EditableCommunity | null> {
    if (!dirty) return data;
    const changes = Object.fromEntries((Object.keys(fields) as (keyof Fields)[]).filter((key) => !equal(fields[key], data[key]))
      .map((key) => [key, (optionalText as readonly string[]).includes(key) ? ((fields[key] as string | null)?.trim() || null) : key === "name" ? fields.name.trim()
        : key === "rulesList" ? cleanRules(fields.rulesList) : key === "joinQuestions" ? cleanQuestions(fields.joinQuestions) : fields[key]]));
    const result = await request<EditableCommunity>(endpoint, { method: "PATCH", body: { version: data.version, ...changes } });
    if (!result.ok) { fail(result); return null; }
    setData(result.data); setFields(fieldsOf(result.data)); return result.data;
  }
  async function run(action: "save" | "publish" | "unpublish") {
    setBusy(true); setError(""); setNotice(""); setConflict(false);
    const saved = await save();
    if (saved && action !== "save") {
      const result = await request<EditableCommunity>(`${endpoint}/publish`, { method: "POST", body: { version: saved.version, published: action === "publish" } });
      if (result.ok) { setData(result.data); setNotice(t(action === "publish" ? "publishedNotice" : "unpublishedNotice")); } else fail(result);
    } else if (saved) setNotice(t("saved"));
    setBusy(false);
  }

  function discard() { setFields(fieldsOf(data)); setSlugFollows(slugFollowsName(data)); setRulesOn(data.rulesList.length > 0); setQuestionsOn(data.joinQuestions.length > 0); setNotice(""); setError(""); setConflict(false); }

  const [archiving, setArchiving] = useState(false);
  const soon = (id: CommunityEditorStep) => comingSoonSteps.includes(id) && !(id === "products" && shelf);
  const steps = communityEditorSteps.filter((id) => id !== "live" || live).map((id) => ({ id, label: t(`steps.${id}`), disabled: soon(id), badge: soon(id) ? t("comingSoon") : undefined,
    done: id === "basics" ? checklist[0].done : id === "joining" ? checklist[1].done : id === "publish" ? data.status === "published" : id === "offer" || (id === "people" && members.length > 0),
    attention: stepNeedsAttention(id, checklist, data.status === "published") }));
  const sidebar = { typeLabel: t("typeLabel"), status: { kind: data.status === "published" ? "live" as const : "draft" as const, label: t(`status.${data.status}`) }, back: { href: listHref, label: t("back") },
    openPage: data.status === "published" ? { href: `/communities/${data.slug}`, label: t("openPage") } : undefined, dirty };
  const status = <Badge variant={data.status === "published" ? "default" : "secondary"}>{t(`status.${data.status}`)}</Badge>;
  const actions = writable && <>
    {data.status === "published"
      ? <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void run("unpublish")}>{t("unpublish")}</Button>
      : <Button className="min-h-11" disabled={busy || !checklist.every((item) => item.done) || !fields.name.trim()} onClick={() => void run("publish")}>{t("publish")}</Button>}
    {archive && <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => setArchiving(true)}>{t("archive")}</Button>}
  </>;
  // Phones (Harvest Mobile M8): the steps are a sideways pill row (the shared PillRow), more links sit in the top bar's More menu, and there is no breadcrumb.
  const phoneSteps = <PillRow id={`community-steps-${data.id}`} label={t("stepsLabel")} items={steps.filter((row) => !row.disabled)
    .map((row) => ({ id: row.id, label: row.label, icon: stepIcons[row.id], active: row.id === step, onSelect: () => setStep(row.id) }))} />;
  const phoneMenu = <ShellHeaderPortal><div className="ms-auto lg:hidden" data-community-phone-actions="">
    <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {sidebar.openPage && <DropdownMenuItem asChild className="min-h-11"><a href={sidebar.openPage.href} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openPage")}</a></DropdownMenuItem>}
        {data.status === "published" && <DropdownMenuItem asChild className="min-h-11"><Link href={`/communities/${data.slug}/moderation`} prefetch={false}><ShieldCheck aria-hidden="true" />{t("moderation")}</Link></DropdownMenuItem>}
        <DropdownMenuItem asChild className="min-h-11"><Link href={`${listHref}/${data.id}/points`} prefetch={false}><Trophy aria-hidden="true" />{t("points")}</Link></DropdownMenuItem>
        {archive && <DropdownMenuItem className="min-h-11" onSelect={() => setArchiving(true)}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>
  </div></ShellHeaderPortal>;
  const breadcrumb = <Breadcrumb className="max-lg:hidden"><BreadcrumbList><BreadcrumbItem><BreadcrumbLink asChild><Link href={listHref}>{t("back")}</Link></BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>{data.name}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>;

  return <EditorShell breadcrumb={breadcrumb} title={data.name} status={status} actions={actions} steps={steps} current={step} onStep={(id) => setStep(id as CommunityEditorStep)}
    stepsLabel={t("stepsLabel")} previewLabel={t("preview")} sidebar={sidebar} phoneSteps={phoneSteps}
    livePreview={hosted ? (surface, { close }) => <CommunityLivePreview surface={surface} draft={fields} host={host} tab={previewTab} onTab={setPreviewTab} viewer={viewer} onViewer={setViewer}
      picture={data.pictureFileId ? picture.url ?? null : null} highlight={highlight} openPage={sidebar.openPage} onEdit={(field) => { if (surface === "sheet") close(() => goToField(field as CommunityField)); else goToField(field as CommunityField); }} /> : undefined}
    preview={<Tabs defaultValue="page"><TabsList className="mb-3"><TabsTrigger value="page">{t("previewPage")}</TabsTrigger><TabsTrigger value="join">{t("previewJoin")}</TabsTrigger></TabsList>
      <TabsContent value="page"><CommunityJoinCard name={fields.name} tagline={fields.tagline} host={host} preview /></TabsContent>
      <TabsContent value="join"><Card><CardContent className="space-y-5 pt-6">
        {fields.joinQuestions.length > 0 && <QuestionFields questions={cleanQuestions(fields.joinQuestions).filter((q) => q.label)} values={{}} disabled idPrefix="preview-question" />}
        {cleanRules(fields.rulesList).length > 0 && <ol className="list-decimal space-y-1 pl-5 text-sm">{cleanRules(fields.rulesList).map((rule, i) => <li key={i} className="break-words">{rule}</li>)}</ol>}
        <Button className="min-h-11 w-full" disabled>{t(fields.allowApply ? "previewApply" : "previewJoinButton")}</Button>
      </CardContent></Card></TabsContent></Tabs>}>
    {phoneMenu}
    {archive && <ArchiveSheet tenantId={archive.tenantId} community={{ id: data.id, name: data.name }} open={archiving} onOpenChange={setArchiving} />}
    {harvestPause && <HarvestPauseNotice pause={harvestPause} endpoint={endpoint} writable={writable} />}
    {!writable && <Alert><AlertDescription>{t("readOnly")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}{conflict && <Button variant="outline" className="min-h-11" onClick={() => { if (dirty) setDestination(location.href); else location.reload(); }}>{t("reload")}</Button>}</AlertDescription></Alert>}
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    <WizardLayout steps={steps} current={step} onStepChange={(id) => setStep(id as CommunityEditorStep)} stepsLabel={t("stepsLabel")} stepper={false} focusOnStepChange={hosted}>
      {step === "offer" && <RadioGroup value="free" aria-label={t("price")} className="gap-2">
        <Label htmlFor="community-price-free" className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal"><RadioGroupItem id="community-price-free" value="free" disabled={!writable} />{t("free")}</Label>
        <Label htmlFor="community-price-paid" className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal text-muted-foreground"><RadioGroupItem id="community-price-paid" value="paid" disabled /><span className="flex-1">{t("paid")}</span><Badge variant="secondary">{t("comingSoon")}</Badge></Label>
      </RadioGroup>}
      {step === "basics" && <FormSection title={screens("basicsTitle")}>
        <EventCoverPicker variant="square" namespace="CommunityEditor.picture" endpoint={`${endpoint}/picture`} saved coverFileId={data.pictureFileId ?? null} version={data.version}
          url={picture.url} onUrlFailed={picture.failed} onChange={pictureChanged} onBusyChange={setPictureBusy} disabled={!writable || busy} />
        <EventCoverPicker namespace="CommunityEditor.cover" endpoint={`${endpoint}/cover-image`} saved coverFileId={data.coverFileId ?? null} version={data.version}
          url={cover.url} onUrlFailed={cover.failed} onChange={coverChanged} onBusyChange={setCoverBusy} disabled={!writable || busy} />
        <Field><FieldLabel htmlFor="community-name">{t("name")}</FieldLabel><Input id="community-name" className="min-h-11" value={fields.name} maxLength={80} required disabled={!writable} onChange={(e) => { const value = e.target.value; set("name", value); if (slugFollows && !addressLocked) set("slug", nextSlug(fields.slug, value, true)); }} /></Field>
        <Field><FieldLabel htmlFor="community-tagline">{t("tagline")}</FieldLabel><Input id="community-tagline" className="min-h-11" value={fields.tagline ?? ""} maxLength={160} disabled={!writable} onChange={(e) => set("tagline", e.target.value)} /></Field>
        <Field><FieldLabel htmlFor="community-description">{t("description")}</FieldLabel><Textarea id="community-description" rows={4} value={fields.description ?? ""} maxLength={2000} disabled={!writable} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field><FieldLabel htmlFor="community-address">{t("address")}</FieldLabel>
          <InputGroup className="min-h-11"><InputGroupAddon><InputGroupText>{screens("addressPrefix")}</InputGroupText></InputGroupAddon>
            <InputGroupInput id="community-address" value={fields.slug} maxLength={48} required readOnly={!writable || addressLocked} aria-describedby={addressLocked ? "community-address-locked" : undefined}
              onChange={(e) => { setSlugFollows(false); set("slug", e.target.value.toLowerCase()); }} /></InputGroup>
          {addressLocked && <FieldDescription id="community-address-locked">{t("addressLocked")}</FieldDescription>}</Field>
      </FormSection>}
      {step === "joining" && <>
        <FormSection as="fieldset" title={t("visibility")}>
          <RadioGroup value={fields.visibility} onValueChange={(value) => set("visibility", value as Fields["visibility"])} disabled={!writable} className="gap-2" aria-label={t("visibility")}>
            {(["listed", "unlisted", "hidden"] as const).map((value) => <Label key={value} htmlFor={`community-visibility-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal"><RadioGroupItem id={`community-visibility-${value}`} value={value} />{t(`visibilities.${value}`)}</Label>)}
          </RadioGroup></FormSection>
        <FormSection as="fieldset" title={t("admission")}>
          {admissionKeys.map((key) => <Label key={key} htmlFor={`community-${key}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
            <Checkbox id={`community-${key}`} checked={fields[key]} disabled={!writable} onCheckedChange={(checked) => set(key, checked === true)} />{t(`admissions.${key}`)}</Label>)}
        </FormSection>
        {data.status === "published" && <MemberInviteSetting slug={data.slug} initial={!!data.memberInvitesEnabled} disabled={!writable || !data.allowInvite} />}
        {discoverTenant
          ? <ListInDiscover tenantId={discoverTenant} type="community" id={data.id} initial={discoverListing} canEdit={writable} community={{ optIn: fields.discoverOptIn, eligible: fields.visibility === "listed", onOptInChange: (value) => set("discoverOptIn", value) }} />
          : <Label htmlFor="community-discover" className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
            <Checkbox id="community-discover" checked={fields.discoverOptIn && fields.visibility === "listed"} disabled={!writable || fields.visibility !== "listed"}
              onCheckedChange={(checked) => set("discoverOptIn", checked === true)} />{t("showInDiscover")}</Label>}
        <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><CardTitle><h3 className="text-base font-semibold">{t("rulesTitle")}</h3></CardTitle>
          <Label htmlFor="community-rules-on" className="flex min-h-11 items-center gap-3 font-normal"><Switch id="community-rules-on" checked={rulesOn} disabled={!writable}
            onCheckedChange={(on) => { setRulesOn(on); set("rulesList", on ? (fields.rulesList.length ? fields.rulesList : [""]) : []); }} />{t("rulesSwitch")}</Label></CardHeader>
          {rulesOn && <CardContent><RulesListEditor rules={fields.rulesList} onChange={(next) => set("rulesList", next)} disabled={!writable} /></CardContent>}</Card>
        <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><CardTitle><h3 className="text-base font-semibold">{t("questionsTitle")}</h3></CardTitle>
          <Label htmlFor="community-questions-on" className="flex min-h-11 items-center gap-3 font-normal"><Switch id="community-questions-on" checked={questionsOn} disabled={!writable}
            onCheckedChange={(on) => { setQuestionsOn(on); if (!on) set("joinQuestions", []); }} />{t("questionsSwitch")}</Label></CardHeader>
          {questionsOn && <CardContent><QuestionListEditor questions={fields.joinQuestions} onChange={(next) => set("joinQuestions", next)} disabled={!writable} /></CardContent>}</Card>
      </>}
      {step === "channels" && <>
        <Card><CardContent>
          <FormSection as="fieldset" title={t("forumPosting")}>
            <RadioGroup value={fields.forumPosting ?? "everyone"} onValueChange={(value) => set("forumPosting", value as NonNullable<Fields["forumPosting"]>)} disabled={!writable} className="gap-2" aria-label={t("forumPosting")}>
              {(["everyone", "hosts"] as const).map((value) => <Label key={value} htmlFor={`community-forum-posting-${value}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 font-normal">
                <RadioGroupItem id={`community-forum-posting-${value}`} value={value} />{t(`forumPostingValues.${value}`)}</Label>)}
            </RadioGroup></FormSection>
        </CardContent></Card>
        <ForumCategoriesEditor endpoint={endpoint} initial={allCategories} writable={writable} title={t("forumCategories")} />
        <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><CardTitle><h3 className="text-base font-semibold">{t("chatChannels")}</h3></CardTitle>
          {!chat && <Badge variant="secondary">{t("comingSoon")}</Badge>}</CardHeader>
          {chat && <CardContent><ChatChannelsEditor slug={data.slug} initial={chat} members={members} /></CardContent>}</Card>
      </>}
      {step === "people" && <Card><CardHeader><CardTitle><h3 className="text-base font-semibold">{t("moderationTitle")}</h3></CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="community-hold-first" className="flex min-h-11 items-center justify-between gap-3 font-normal">{t("holdFirstPosts")}
            <Switch id="community-hold-first" checked={fields.holdFirstPosts} disabled={!writable} onCheckedChange={(on) => set("holdFirstPosts", on)} /></Label>
          <BannedWordsEditor words={fields.bannedWords} onChange={(next) => set("bannedWords", next)} disabled={!writable} />
        </CardContent></Card>}
      {step === "people" && <Card><CardHeader><CardTitle><h3 className="text-base font-semibold">{t("welcomeTitle")}</h3></CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Field><FieldLabel htmlFor="community-welcome">{t("welcomeMessage")}</FieldLabel>
            <Textarea id="community-welcome" rows={3} value={fields.welcomeMessage ?? ""} maxLength={1000} disabled={!writable} onChange={(e) => set("welcomeMessage", e.target.value)} /></Field>
          <Field><FieldLabel htmlFor="community-intro-category">{t("introCategory")}</FieldLabel>
            <SearchableSelect id="community-intro-category" className={cn("w-full sm:w-72 lg:min-h-11", !writable && "pointer-events-none opacity-50")} value={fields.introCategoryId ?? undefined}
              onChange={(value) => set("introCategoryId", value ?? null)} options={allCategories.map((c) => ({ value: c.id, label: c.emoji ? `${c.emoji} ${c.name}` : c.name }))}
              allLabel={t("noIntroCategory")} placeholder={t("noIntroCategory")} searchLabel={t("searchCategories")} emptyLabel={t("noCategoryMatch")}
              createNew={writable ? { label: t("newCategory"), onSelect: (name) => setNewCategory(name) } : undefined} />
            <NameSheet open={newCategory !== null} onOpenChange={(open) => !open && setNewCategory(null)} title={t("newCategory")} label={t("categoryName")}
              initial={newCategory ?? ""} maxLength={forumLimits.categoryName} submitLabel={t("createCategory")} onSubmit={createCategory} /></Field>
        </CardContent></Card>}
      {step === "people" && !writable && <p className="text-sm text-muted-foreground">{t("membersManagersOnly")}</p>}
      {step === "people" && writable && <div className="space-y-4">
        <MemberList label={screens("members.listLabel")} audience="manage" unnamedLabel={t("unnamed")}
          members={members.map((member) => ({ id: member.userId, name: member.name, role: member.role, status: member.status,
            action: chat && data.status === "published" && member.role === "moderator" && member.status === "active"
              ? <SupportAccessSwitch slug={data.slug} userId={member.userId} name={member.name} initial={!!member.canManageSupport} /> : undefined }))} />
        <CommunityInvites endpoint={endpoint} initial={invites} />
        {applications && (fields.allowApply || applications.applications.length > 0) && <CommunityApplications endpoint={endpoint} initial={applications} />}
      </div>}
      {step === "live" && live && <Button asChild variant="outline" className="min-h-11"><Link href={live.href} prefetch={false}><Radio aria-hidden="true" />{t("openLivestream")}</Link></Button>}
      {step === "products" && shelf && <CommunityShelfEditor tenantId={shelf.tenantId} communityId={data.id} initial={shelf.items} writable={shelf.writable} />}
      {step === "publish" && <ul className="space-y-2" aria-label={t("checklist")}>
        {checklist.map((item) => <li key={item.key} className="flex min-h-11 items-center gap-3 rounded-md border px-3">
          {item.done ? <CircleCheck className="size-4 text-primary" aria-hidden="true" /> : <Circle className="size-4 text-muted-foreground" aria-hidden="true" />}
          <span className="flex-1">{t(`checks.${item.key}`)}</span><span className="sr-only">{t(item.done ? "checkDone" : "checkOpen")}</span>
          {hosted && !item.done && <Button type="button" variant="outline" size="sm" className="min-h-11 lg:min-h-8" onClick={() => setStep(checklistStep(item.key))}>{t("goToStep", { step: t(`steps.${checklistStep(item.key)}`) })}</Button>}</li>)}
      </ul>}
    </WizardLayout>
    {writable && <StickySaveBar guard={false} dirty={dirty} busy={busy && dirty} onSave={() => void run("save")} onDiscard={discard} saveLabel={t("saveDraft")} savingLabel={t("saving")} />}
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </EditorShell>;
}
