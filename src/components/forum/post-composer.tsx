/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/social-media/components/create-post-dialog.tsx. Harvest changes: the kit Create Post button becomes a card at the top of the feed (avatar, a rounded "What's on your mind?" prompt and Photo, Attach and, for hosts, Event shortcuts); the viewer's name with the forum category as a chip in place of the audience select; title and the forum's rich text editor in place of the plain text box; the Photo, Video and Status tabs become an icon row (Photo, Location, Feeling, Tag people, Attach) with inline panels, the host item picker and Harvest's upload rules; on phones the window fills the screen (close at the top left, Post at the top right, the icon row above the keyboard); the replies and likes switches; posting and editing call the existing forum routes; catalogue strings. Notes: docs/ui-sources.md. */
"use client";
import { MemberInitials } from "@/components/communities/member-initials";
import { DockCreate } from "@/components/communities/phone/dock-create";
import { readAgainIfReachable, useOnce } from "@/hooks/use-once";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { CalendarDays, FileText, ImageIcon, MapPin, Paperclip, Pencil, Search, Smile, UserPlus, Video, X } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { RichTextEditor, usePreloadRichTextEditor } from "@/components/rich-text/lazy-rich-text-editor";
import { useCrmRequest } from "@/components/crm/request";
import { NamesQuestion } from "@/components/names-question";
import { checkCommunityFile, uploadCommunityFile } from "@/components/forum/upload";
import { pictureSourceMaxBytes, uploadProblemKey, type MediaResult } from "@/lib/media-upload";
import { MAX_FILE_SIZE } from "@/lib/files";
import { notify } from "@/lib/toast";
import { ItemPicker, type PickedItem } from "@/components/forum/item-picker";
import { LinkedItemCard, itemKindIcon } from "@/components/forum/post-details";
import { memberInitials } from "@/lib/community-members";
import { forumFeelings, forumItemKinds, forumLimits, type ForumItemKind, type ForumPostDetailsInput } from "@/lib/forum";
import { mapsHref } from "@/lib/maps-link";
import type { RichDoc } from "@/lib/rich-text";
import { videoEmbed } from "@/lib/video-embed";
import { cn } from "@/lib/utils";
import { useVisualViewport } from "@/hooks/use-visual-viewport";
import { prefersReducedMotion } from "@/lib/motion";

export type ComposerCategory = { id: string; name: string; emoji: string | null; hostsOnly: boolean };
export type ComposerFile = { id: string; name: string };
export type ComposerPerson = { id: string; name: string };
type Feeling = NonNullable<ForumPostDetailsInput["feeling"]>;
export type ComposerDetails = { photos: ComposerFile[]; location: string | null; feeling: Feeling | null; mentions: ComposerPerson[]; linkedItems: PickedItem[] };
export type ComposerInitial = { id: string; /** When the post was last edited, as read with these words. */ editedAt: string | null; categoryId: string; title: string; body: RichDoc; videoUrl: string | null; cover: ComposerFile | null; attachments: ComposerFile[];
  commentsOff: boolean; likesOff: boolean; details?: ComposerDetails };

const photoLimit = 10, mentionLimit = 10, itemLimit = 5;
type Waiting = { file: File; kind: "photo" | "attachment"; resume?: string; fileId?: string };
const imageTypes = "image/jpeg,image/png,image/webp";
type Panel = "location" | "feeling" | "people" | "attach" | "video" | "pick" | null;
/** Where a feed-card shortcut opens the window: the composer, the photo chooser, the attach list or the event picker. */
type Start = "compose" | "photo" | "attach" | "event";

/** The kit's "Create Post" window for the forum. New posts open from the card at the top of the feed; edits open from a post's menu (defaultOpen and onClose, no card). */
export function PostComposer({ slug, categories, defaultCategory, initial, canModerate, author, unnamed = false, defaultOpen = false, onClose, people = [], canLink = canModerate, phoneWrite = false, openOn, seed }: { slug: string;
  categories: ComposerCategory[]; defaultCategory?: string; initial?: ComposerInitial; canModerate: boolean; /** The viewer's name for the header. */ author: string; /** The viewer has not written a name, so `author` is the fallback word. */ unnamed?: boolean;
  defaultOpen?: boolean; onClose?: () => void; /** Active members the viewer can tag (not the viewer). */ people?: ComposerPerson[];
  /** Hosts (owner, admin, moderator) link articles, products, courses, events and forms; the server enforces it too. */ canLink?: boolean;
  /** Community phone Forum (founder mockup): only the "Write" button, in the mockup's style, opens this same window, from the round place beside the community dock (no feed card). */ phoneWrite?: boolean;
  /** The feed renders a phone and a desktop composer; with `defaultOpen`, only the one for the current width opens (two open windows would hide each other). */ openOn?: "phone" | "desktop";
  /** Words carried over from a ministry record: the person edits them and is asked about names before posting. */ seed?: { title: string; body: RichDoc } }) {
  const names = useTranslations("NamesQuestion"), [asking, setAsking] = useState(false), [leaving, setLeaving] = useState(false);
  const t = useTranslations("CommunityForum"), request = useCrmRequest(), router = useRouter();
  const usable = categories.filter((c) => canModerate || !c.hostsOnly);
  const fresh = () => ({ categoryId: initial?.categoryId ?? (usable.find((c) => c.id === defaultCategory) ?? usable[0])?.id ?? "", title: initial?.title ?? seed?.title ?? "", body: initial?.body ?? seed?.body ?? null,
    videoUrl: initial?.videoUrl ?? "", cover: initial?.cover ?? null, attachments: initial?.attachments ?? [], commentsOff: initial?.commentsOff ?? false, likesOff: initial?.likesOff ?? false,
    photos: initial?.details?.photos ?? [], location: initial?.details?.location ?? "", feeling: initial?.details?.feeling ?? null as Feeling | null,
    mentions: initial?.details?.mentions ?? [], linked: canLink ? initial?.details?.linkedItems ?? [] : [],
    // Kept with the form, not read from the page at save time: a refreshed page must not let an older window save over a newer edit.
    seen: initial?.editedAt ?? null });
  const [open, setOpen] = useState(defaultOpen && !openOn), [form, setForm] = useState(fresh), [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false), [error, setError] = useState("");
  // What can be tried again, and which opening of the window an upload belongs to: one that ends after its post was closed is not put into another.
  const [waiting, setWaiting] = useState<Waiting[]>([]), session = useRef(0);
  const pictures = useTranslations("Uploads.problems"), stored = useTranslations("Uploads.files"), uploads = useTranslations("Uploads");
  const [panel, setPanel] = useState<Panel>(null), [pickKind, setPickKind] = useState<ForumItemKind>("event"), [personQuery, setPersonQuery] = useState("");
  const photoInput = useRef<HTMLInputElement>(null), fileInput = useRef<HTMLInputElement>(null);
  const box = useVisualViewport(open);
  const viewport = box ? { "--composer-vh": `${box.height}px`, "--composer-top": `${box.top}px` } as CSSProperties : undefined;
  useEffect(() => {
    if (!defaultOpen || !openOn) return;
    const frame = requestAnimationFrame(() => { if (window.matchMedia("(min-width: 1024px)").matches === (openOn === "desktop")) setOpen(true); });
    return () => cancelAnimationFrame(frame);
  }, [defaultOpen, openOn]);
  usePreloadRichTextEditor();
  const set = <K extends keyof ReturnType<typeof fresh>>(key: K, value: ReturnType<typeof fresh>[K]) => setForm((f) => ({ ...f, [key]: value }));
  const videoValid = !form.videoUrl.trim() || videoEmbed(form.videoUrl.trim()) !== null;
  /** The exact reason: what was found on this device, or what the server's answer meant. */
  function reason(result: Extract<MediaResult, { ok: false }>, picture: boolean) {
    if (result.message) return result.message;
    const own = uploadProblemKey(result.problem);
    if (own) return (picture ? pictures : stored)(own, { mb: (picture && own === "sourceTooLarge" ? pictureSourceMaxBytes : MAX_FILE_SIZE) / (1024 * 1024) });
    return t(`uploadErrors.${result.problem === "rejected" ? "type" : result.problem === "blocked" ? "unverified" : "failed"}`);
  }
  const toggle = (next: Exclude<Panel, null>) => setPanel((current) => current === next ? null : next);
  // An opened panel (location, feeling, people, attach, picker) is brought into view above the icon row.
  useEffect(() => {
    if (!panel) return;
    const frame = requestAnimationFrame(() => document.getElementById("post-panel")?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [panel]);

  const handleOpenChange = (isOpen: boolean) => {
    // Words carried over from a record are only here: closing asks before they are lost.
    if (!isOpen && seed && !initial) { setLeaving(true); return; }
    close(isOpen);
  };
  const close = (isOpen: boolean) => {
    setOpen(isOpen); setError("");
    session.current += 1; setWaiting([]); setUploading(false);
    if (isOpen) { setForm(fresh()); setPanel(null); setPersonQuery(""); }
    else { if (!initial) once.closed(() => router.refresh()); onClose?.(); }
  };
  /** The feed card's shortcuts open the same window: Photo opens the photo chooser, Attach the attach list, Event the event picker. */
  const openAt = (start: Start) => {
    handleOpenChange(true);
    if (start === "attach") setPanel("attach");
    if (start === "event") { setPickKind("event"); setPanel("pick"); }
    if (start === "photo") photoInput.current?.click();
  };
  const pick = (kind: ForumItemKind) => { setPickKind(kind); setPanel("pick"); };

  /** Sends them one after another; each that fails is named with its reason and kept to try again. */
  async function send(items: Waiting[], said: string[]) {
    const mine = session.current, again: Waiting[] = [];
    setUploading(true);
    for (const [index, one] of items.entries()) {
      const result = one.fileId ? await checkCommunityFile(slug, one.fileId) : await uploadCommunityFile(slug, one.file, one.kind, one.resume);
      // The post was closed: nothing more is sent, and it is said once.
      if (mine !== session.current) { notify.error(t("uploadClosed", { count: items.length - index })); return; }
      if (result.ok && result.state === "ready") {
        const added = { id: result.fileId, name: one.file.name };
        setForm((f) => one.kind === "photo" ? { ...f, photos: f.photos.length < photoLimit ? [...f.photos, added] : f.photos } : { ...f, attachments: f.attachments.length < forumLimits.attachments ? [...f.attachments, added] : f.attachments });
        continue;
      }
      const failed = result.ok ? null : result;
      said.push(t("uploadNotAdded", { name: one.file.name, reason: failed ? reason(failed, one.kind === "photo") : t("uploadErrors.checking") }));
      if (!failed) again.push({ ...one, fileId: result.fileId });
      else if (failed.retry !== "none") again.push({ ...one, resume: failed.resume, fileId: failed.retry === "confirm" ? failed.fileId : undefined });
    }
    setError(said.join("\n")); setWaiting(again); setUploading(false);
  }
  async function uploadAll(files: FileList | null, kind: "photo" | "attachment") {
    const chosen = Array.from(files ?? []), room = kind === "photo" ? photoLimit - form.photos.length : forumLimits.attachments - form.attachments.length;
    const list = chosen.slice(0, Math.max(0, room));
    if (!chosen.length) return;
    setError(""); setWaiting([]);
    await send(list.map((file) => ({ file, kind })), chosen.length > list.length ? [t("uploadLeftOut", { names: chosen.slice(list.length).map((file) => file.name).join(", ") })] : []);
  }
  function retry() {
    const items = waiting;
    setError(""); setWaiting([]);
    void send(items, []);
  }
  const once = useOnce(), errors = useTranslations("SaveAnswer");
  async function submit(namesChecked = false) {
    // U07-03: words carried over from a record are asked about before they go out; "yes" leaves them unposted.
    if (seed && !initial && !namesChecked) { setAsking(true); return; }
    setBusy(true); setError(""); setWaiting([]);
    const postDetails: ForumPostDetailsInput = { photoIds: form.photos.map((p) => p.id), location: form.location.trim() || null, feeling: form.feeling,
      mentionIds: form.mentions.map((m) => m.id), linkedItems: canLink ? form.linked.map(({ kind, id }) => ({ kind, id })) : [] };
    const payload = { categoryId: form.categoryId, title: form.title.trim(), body: form.body ?? { type: "doc", content: [{ type: "paragraph" }] }, videoUrl: form.videoUrl.trim() || null,
      coverFileId: form.cover?.id ?? null, attachmentIds: form.attachments.map((a) => a.id), commentsOff: form.commentsOff, likesOff: form.likesOff, postDetails, ...(initial ? { editedAt: form.seen } : {}) };
    const result = await request<{ id: string }>(initial ? `/api/communities/${slug}/posts/${initial.id}` : `/api/communities/${slug}/posts`, { method: initial ? "PATCH" : "POST", body: payload, ...(initial ? {} : { headers: { "Idempotency-Key": once.key() } }) });
    setBusy(false);
    if (!result.ok) { const lost = !initial && once.answered(result); setError(lost ? errors("maybeSavedSafe") : result.error);
      // Someone else's words are behind this window now; they are there when it is closed and opened again.
      if (lost || (initial && result.status === 409)) void readAgainIfReachable(() => router.refresh()); return; }
    once.answered(result); close(false); setForm(fresh());
    if (initial) router.refresh(); else router.push(`/communities/${slug}/posts/${result.data.id}`);
  }
  const hasText = Boolean(form.body?.content?.some((b) => "content" in b && b.content?.length));
  const canSubmit = !busy && !uploading && Boolean(form.title.trim()) && hasText && videoValid && Boolean(form.categoryId);
  const submitLabel = t(initial ? "save" : "publish");
  const isLinked = (kind: ForumItemKind, id: string) => form.linked.some((item) => item.kind === kind && item.id === id);
  const toggleLinked = (item: PickedItem) => setForm((f) => f.linked.some((x) => x.kind === item.kind && x.id === item.id) ? { ...f, linked: f.linked.filter((x) => !(x.kind === item.kind && x.id === item.id)) }
    : f.linked.length < itemLimit ? { ...f, linked: [...f.linked, item] } : f);
  const matches = people.filter((p) => !personQuery.trim() || p.name.toLowerCase().includes(personQuery.trim().toLowerCase())).slice(0, 50);
  const mapLink = mapsHref(form.location);

  const tools: [Exclude<Panel, null> | "photo", typeof ImageIcon, string][] = [["photo", ImageIcon, "toolPhoto"], ["location", MapPin, "toolLocation"], ["feeling", Smile, "toolFeeling"],
    ["people", UserPlus, "toolPeople"], ["attach", Paperclip, "toolAttach"]];
  const chip = "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border bg-muted/50 pl-3 text-sm lg:min-h-9";
  const removeChip = "size-11 shrink-0 rounded-full lg:size-9";
  const shortcuts: [Start, typeof ImageIcon, string][] = [["photo", ImageIcon, "shortcutPhoto"], ["attach", Paperclip, "shortcutAttach"], ...(canLink ? [["event", CalendarDays, "shortcutEvent"] as [Start, typeof ImageIcon, string]] : [])];
  const attachOpen = panel === "attach" || panel === "pick" || panel === "video";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Phones (Eden 25): no card in the feed; the round pencil button above the dock opens the same full-screen window. */}
      {phoneWrite && <DialogTrigger asChild><DockCreate label={t("write")} data-forum-compose=""><Pencil aria-hidden="true" /></DockCreate></DialogTrigger>}
      {!onClose && !phoneWrite && <DialogTrigger asChild>
        <PhoneRoundButton dock label={t("newPost")} data-forum-compose="" data-scroll-chrome="bottom"
          className="fixed right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 size-14 lg:hidden"><Pencil aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </DialogTrigger>}
      {!onClose && !phoneWrite && (
        <Card className="gap-0 py-0 max-lg:hidden">
          <div className="flex items-center gap-3 p-4 pb-3">
            <Avatar className="size-10">
              <AvatarFallback aria-hidden="true"><MemberInitials name={unnamed ? "" : author} /></AvatarFallback>
            </Avatar>
            <DialogTrigger asChild>
              <Button variant="ghost" className="bg-muted text-muted-foreground hover:bg-accent hover:text-foreground min-h-11 min-w-0 flex-1 justify-start rounded-full px-4 font-normal">
                <span className="truncate">{t("mindPrompt")}</span>
              </Button>
            </DialogTrigger>
          </div>
          <div role="group" aria-label={t("shortcuts")} className={cn("grid border-t p-1", shortcuts.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
            {shortcuts.map(([start, Icon, label]) =>
              <Button key={label} variant="ghost" className="text-muted-foreground hover:text-foreground min-h-11 min-w-0 rounded-md px-2 lg:min-h-9" onClick={() => openAt(start)}>
                <Icon className="text-primary" aria-hidden="true" />
                {t(label)}
              </Button>)}
          </div>
        </Card>
      )}
      {/* The choosers live outside the window so a feed shortcut can open them in the same tap. */}
      <input ref={photoInput} type="file" multiple accept={imageTypes} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { void uploadAll(e.target.files, "photo"); e.target.value = ""; }} />
      <input ref={fileInput} type="file" accept={`${imageTypes},application/pdf,text/plain`} className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { void uploadAll(e.target.files, "attachment"); e.target.value = ""; }} />
      <DialogContent showCloseButton={false} style={viewport} aria-describedby={undefined} data-discard-guard="" dirty={seed && !initial ? false : undefined}
        className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl max-sm:top-[var(--composer-top,0px)] max-sm:left-0 max-sm:h-[var(--composer-vh,100dvh)] max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0">
        {/* Phone: close at the top left, Post at the top right. Desktop: the title with close at the right; Post stays at the bottom. */}
        <div className="flex shrink-0 items-center gap-2 border-b px-2 py-1 sm:px-4 sm:py-2">
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full sm:order-last" aria-label={t("close")} data-sheet-dismiss=""><X aria-hidden="true" /></Button>
          </DialogClose>
          <DialogTitle className="min-w-0 flex-1 truncate text-base">{t(initial ? "editPost" : "newPost")}</DialogTitle>
          <Button type="button" className="min-h-11 rounded-full px-5 sm:hidden" disabled={!canSubmit} onClick={() => void submit()}>{submitLabel}</Button>
        </div>

        <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {error && <Alert variant="destructive" role="alert"><AlertDescription className="whitespace-pre-line [overflow-wrap:anywhere]">{error}
            {waiting.length > 0 && !uploading && <Button type="button" variant="outline" className="mt-2 min-h-11 text-foreground" onClick={retry}>{uploads("tryAgain")}</Button>}</AlertDescription></Alert>}
          {/* User Header */}
          <div className="flex items-center gap-3">
            <Avatar className="size-10">
              <AvatarFallback aria-hidden="true"><MemberInitials name={unnamed ? "" : author} /></AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-1">
              <p className="truncate font-semibold">{author}</p>
              {/* Category */}
              <Label htmlFor="post-category" className="sr-only">{t("category")}</Label>
              <Select value={form.categoryId} onValueChange={(value) => set("categoryId", value)}>
                <SelectTrigger
                  id="post-category"
                  size="sm"
                  className="text-muted-foreground max-w-full gap-1 rounded-full bg-transparent px-3 text-xs shadow-none data-[size=sm]:h-11 lg:data-[size=sm]:h-7 dark:bg-transparent [&_svg:not([class*='size-'])]:size-3.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {usable.map((c) => <SelectItem key={c.id} value={c.id}>{c.emoji ? `${c.emoji} ` : ""}{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {(form.feeling || form.mentions.length > 0 || (form.location.trim() && panel !== "location")) &&
            <ul aria-label={t("toolbar")} className="flex flex-wrap gap-2">
              {form.feeling && <li className={chip}><Smile className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{t("feelingLine", { feeling: t(`feelings.${form.feeling}`) })}</span>
                <Button type="button" variant="ghost" size="icon" className={removeChip} aria-label={t("removeFeeling")} onClick={() => set("feeling", null)}><X aria-hidden="true" /></Button></li>}
              {form.location.trim() && panel !== "location" && <li className={chip}><MapPin className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{form.location.trim()}</span>
                <Button type="button" variant="ghost" size="icon" className={removeChip} aria-label={t("removeLocation")} onClick={() => set("location", "")}><X aria-hidden="true" /></Button></li>}
              {form.mentions.map((m) => <li key={m.id} className={chip}><UserPlus className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{m.name.trim() || t("unnamed")}</span>
                <Button type="button" variant="ghost" size="icon" className={removeChip} aria-label={t("removeMention", { name: m.name.trim() || t("unnamed") })}
                  onClick={() => set("mentions", form.mentions.filter((x) => x.id !== m.id))}><X aria-hidden="true" /></Button></li>)}
            </ul>}

          <div className="space-y-2">
            <Label htmlFor="post-title">{t("title")}</Label>
            <Input id="post-title" className="min-h-11" value={form.title} maxLength={forumLimits.title} placeholder={t("titlePlaceholder")} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="space-y-2">
            <span className="text-sm font-medium">{t("post")}</span>
            <RichTextEditor value={form.body} onChange={(doc) => set("body", doc)} label={t("post")} />
          </div>

          {form.photos.length > 0 && <section aria-label={t("photos")} className="space-y-2">
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">{form.photos.map((p, i) => <li key={p.id} className="relative overflow-hidden rounded-md ring-1 ring-foreground/10">
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated redirect to a short-lived signed URL; not optimisable */}
              <img src={`/api/communities/${slug}/files/${p.id}`} alt={t("photoAlt", { n: i + 1, total: form.photos.length })} className="aspect-square w-full bg-muted object-cover" />
              <Button type="button" variant="secondary" size="icon" className="absolute top-1 right-1 size-11 rounded-full lg:size-8" aria-label={t("removePhoto", { n: i + 1 })}
                onClick={() => set("photos", form.photos.filter((x) => x.id !== p.id))}><X aria-hidden="true" /></Button></li>)}</ul>
            {form.photos.length >= photoLimit && <p className="text-muted-foreground text-xs">{t("photoLimit")}</p>}
          </section>}

          {form.cover && <div className="flex min-h-11 items-center gap-3 rounded-md border px-3"><ImageIcon className="size-4" aria-hidden="true" /><span className="min-w-0 flex-1 truncate text-sm">{form.cover.name}</span>
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removeCover")} onClick={() => set("cover", null)}><X aria-hidden="true" /></Button></div>}

          {(panel === "video" || form.videoUrl) && <div id={panel === "video" ? "post-panel" : undefined} className="space-y-2">
            <Label htmlFor="post-video">{t("video")}</Label>
            <Input id="post-video" type="url" className="min-h-11" value={form.videoUrl} maxLength={500} placeholder={t("videoPlaceholder")} aria-invalid={!videoValid}
              onChange={(e) => set("videoUrl", e.target.value)} />
            {!videoValid && <p className="text-sm text-destructive">{t("videoInvalid")}</p>}
          </div>}

          {form.attachments.length > 0 && <ul className="space-y-2" aria-label={t("attachments")}>{form.attachments.map((a) => <li key={a.id} className="flex min-h-11 items-center gap-3 rounded-md border px-3">
            <FileText className="size-4" aria-hidden="true" /><span className="min-w-0 flex-1 truncate text-sm">{a.name}</span>
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removeAttachment", { name: a.name })}
              onClick={() => set("attachments", form.attachments.filter((x) => x.id !== a.id))}><X aria-hidden="true" /></Button></li>)}</ul>}

          {form.linked.length > 0 && <ul className="space-y-2" aria-label={t("linkedItems")}>{form.linked.map((item) => <li key={`${item.kind}:${item.id}`}>
            <LinkedItemCard item={item} action={<Button type="button" variant="ghost" size="icon" className="size-11 lg:size-9" aria-label={t("removeLinked", { name: item.title })}
              onClick={() => toggleLinked(item)}><X aria-hidden="true" /></Button>} /></li>)}</ul>}

          {uploading && <p className="text-muted-foreground text-sm" role="status">{t("uploading")}</p>}

          {panel === "location" && <div id="post-panel" className="space-y-2">
            <Label htmlFor="post-location">{t("location")}</Label>
            <Input id="post-location" className="min-h-11" value={form.location} maxLength={240} autoComplete="street-address" placeholder={t("locationPlaceholder")}
              onChange={(e) => set("location", e.target.value)} />
            {mapLink && <a href={mapLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline">
              <MapPin className="size-4" aria-hidden="true" />{t("openInMaps")}</a>}
          </div>}

          {panel === "feeling" && <section id="post-panel" aria-label={t("feeling")} className="space-y-2">
            <h3 className="text-sm font-semibold">{t("feeling")}</h3>
            <ToggleGroup type="single" variant="outline" value={form.feeling ?? ""} onValueChange={(value) => { set("feeling", (value || null) as Feeling | null); if (value) setPanel(null); }}
              aria-label={t("feeling")} spacing={2} className="grid w-full grid-cols-2 sm:grid-cols-3">
              {forumFeelings.map((f) => <ToggleGroupItem key={f} value={f} className="min-h-11 justify-start px-3 capitalize lg:min-h-9">{t(`feelings.${f}`)}</ToggleGroupItem>)}
            </ToggleGroup>
          </section>}

          {panel === "people" && <section id="post-panel" aria-label={t("people")} className="space-y-2">
            <h3 className="text-sm font-semibold">{t("people")}</h3>
            <InputGroup className="h-11 lg:h-9">
              <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
              <InputGroupInput className="h-11 lg:h-9" type="search" aria-label={t("searchPeople")} placeholder={t("searchPeople")} value={personQuery} maxLength={80} onChange={(e) => setPersonQuery(e.target.value)} />
            </InputGroup>
            {form.mentions.length >= mentionLimit && <p className="text-muted-foreground text-xs">{t("mentionLimit")}</p>}
            {matches.length === 0 ? <p className="text-muted-foreground text-sm">{t("noPeople")}</p>
              : <ul className="space-y-1">{matches.map((p) => { const checked = form.mentions.some((m) => m.id === p.id), name = p.name.trim() || t("unnamed");
                return <li key={p.id}><Label htmlFor={`mention-${p.id}`} className="flex min-h-11 items-center gap-3 rounded-md px-2 font-normal hover:bg-muted">
                  <Checkbox id={`mention-${p.id}`} checked={checked} disabled={!checked && form.mentions.length >= mentionLimit}
                    onCheckedChange={(on) => set("mentions", on === true ? [...form.mentions, p] : form.mentions.filter((m) => m.id !== p.id))} />
                  <Avatar className="size-8"><AvatarFallback aria-hidden="true" className="text-xs">{memberInitials(p.name)}</AvatarFallback></Avatar>
                  <span className="min-w-0 truncate">{name}</span></Label></li>; })}</ul>}
          </section>}

          {panel === "attach" && <section id="post-panel" aria-label={t("attachTitle")} className="space-y-2">
            <h3 className="text-sm font-semibold">{t("attachTitle")}</h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <li><Button type="button" variant="outline" className="min-h-11 w-full justify-start" disabled={uploading || form.photos.length >= photoLimit} onClick={() => photoInput.current?.click()}>
                <ImageIcon className="text-primary" aria-hidden="true" />{t("attachKinds.photo")}</Button></li>
              <li><Button type="button" variant="outline" className="min-h-11 w-full justify-start" onClick={() => setPanel("video")}>
                <Video className="text-primary" aria-hidden="true" />{t("attachKinds.video")}</Button></li>
              <li><Button type="button" variant="outline" className="min-h-11 w-full justify-start" disabled={uploading || form.attachments.length >= forumLimits.attachments} onClick={() => fileInput.current?.click()}>
                <FileText className="text-primary" aria-hidden="true" />{t("attachKinds.file")}</Button></li>
              {canLink && forumItemKinds.map((kind) => { const Icon = itemKindIcon[kind]; return <li key={kind}>
                <Button type="button" variant="outline" className="min-h-11 w-full justify-start" onClick={() => pick(kind)}><Icon className="text-primary" aria-hidden="true" />{t(`attachKinds.${kind}`)}</Button></li>; })}
            </ul>
          </section>}

          {panel === "pick" && canLink && <div id="post-panel" className="space-y-3">
            <ItemPicker key={pickKind} slug={slug} kind={pickKind} onKind={setPickKind} isSelected={isLinked} onToggle={toggleLinked} full={form.linked.length >= itemLimit} />
            <Button type="button" variant="secondary" className="min-h-11 w-full" onClick={() => setPanel(null)}>{t("pickerDone")}</Button>
          </div>}

          <Label htmlFor="post-comments-off" className="flex min-h-11 items-center justify-between gap-3 font-normal">{t("commentsOff")}
            <Switch id="post-comments-off" checked={form.commentsOff} onCheckedChange={(v) => set("commentsOff", v)} /></Label>
          <Label htmlFor="post-likes-off" className="flex min-h-11 items-center justify-between gap-3 font-normal">{t("likesOff")}
            <Switch id="post-likes-off" checked={form.likesOff} onCheckedChange={(v) => set("likesOff", v)} /></Label>
        </div>

        {/* Action Icons: pinned at the bottom (above the keyboard on phones); Post on the right from 640px. */}
        <div className="flex shrink-0 items-center gap-1 border-t bg-popover px-2 py-1 sm:px-4 sm:py-3">
          <div role="group" aria-label={t("toolbar")} className="flex min-w-0 flex-1 items-center gap-0.5">
            {tools.map(([tool, Icon, label]) => tool === "photo"
              ? <Button key={tool} type="button" variant="ghost" size="icon" className="text-primary size-11 rounded-full" aria-label={t(label)} disabled={uploading || form.photos.length >= photoLimit}
                onClick={() => photoInput.current?.click()}><Icon aria-hidden="true" /></Button>
              : <Button key={tool} type="button" variant="ghost" size="icon" aria-label={t(label)} aria-expanded={tool === "attach" ? attachOpen : panel === tool}
                className={cn("text-primary size-11 rounded-full", (tool === "attach" ? attachOpen : panel === tool) && "bg-accent")} onClick={() => toggle(tool)}><Icon aria-hidden="true" /></Button>)}
          </div>
          <Button type="button" className="hidden min-h-11 sm:inline-flex lg:min-h-9" disabled={!canSubmit} onClick={() => void submit()}>{submitLabel}</Button>
        </div>
      </DialogContent>
      {seed && <NamesQuestion open={asking} onOpenChange={setAsking} confirm={names("post")} notYet={names("back")} onConfirm={async () => { await submit(true); setAsking(false); }} />}
      {seed && <NamesQuestion open={leaving} onOpenChange={setLeaving} title={names("discardTitle")} loses confirm={names("discard")} notYet={names("keepWriting")} onConfirm={async () => close(false)} />}
    </Dialog>
  );
}
