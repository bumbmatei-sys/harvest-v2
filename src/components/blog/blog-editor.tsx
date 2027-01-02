/** Settings panel layout reference: Shadcn UI Kit item form-layout15 (premium, founder-approved 27 Nov 2026), used as a layout reference only; built on the shared EditorShell, WizardLayout, FormSection, StickySaveBar and the Docs editor surface. Notes: docs/ui-sources.md. */
"use client";
/* eslint-disable @next/next/no-img-element -- pictures are short signed redirects from the server, not optimisable */
import "@/components/docs/docs-prose.css";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { DraftOrigin } from "@/components/linked-drafts/draft-origin";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAutoGrow } from "@/hooks/use-auto-grow";
import { useFormatter, useTranslations } from "next-intl";
import { ExternalLink, ImageIcon, ImagePlus, MoreHorizontal, Send, Settings2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DocEditorSurface, type SurfaceHandle } from "@/components/docs/doc-editor-surface";
import { FilePicker } from "@/components/docs/file-picker";
import type { InsertMode } from "@/components/docs/insert-dialog";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { EditorShell } from "@/components/editor/editor-shell";
import { useEditorHosted } from "@/components/editor/editor-context";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { useProblemWords } from "@/components/newsletter/use-problem-words";
import { documentProblem } from "@/lib/email/document-problem";
import { WizardLayout } from "@/components/wizard-layout";
import type { ArticleBlocksEditorHandle } from "@/components/blog/article-blocks-editor";
import { BlogArticleCard } from "@/components/blog/blog-card";
import { blogImageNode } from "@/components/blog/blog-image-node";
import { SearchPreview } from "@/components/blog/search-preview";
import { useFileUrl } from "@/components/blog/use-file-url";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRequest } from "@/hooks/use-request";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { Images } from "lucide-react";
import { SignInAgainLine } from "@/components/sign-in-again";
import { NamesQuestion } from "@/components/names-question";
import { AlbumContext, AlbumGrid, blogAlbumNode } from "@/components/blog/blog-album-node";
import { AlbumFileInput, AlbumPanel, AlbumScreen, UnsavedCaptions } from "@/components/blog/album-panel";
import { useAlbum } from "@/components/blog/use-album";
import { articleBlocksImageIds, articleBlocksText, isArticleBlocksEnvelope } from "@/lib/article-blocks";
import { blogImageIds, blogLimits, blogPath, blogSlugProblem, derivedExcerpt, publishProblems, readingMinutes, type BlogBody, type BlogStatus } from "@/lib/blog";
import { contentStats, type DocContent } from "@/lib/docs";
import type { EmailDocument } from "@/lib/email/blocks";
import type { StatusTone } from "@/lib/status-tone";
import { notify } from "@/lib/toast";
import { useUnsavedWords } from "@/lib/unsaved-words";
import type { BlogOwnerPost, BlogOwnerSettings } from "@/server/blog";

type Step = "write" | "settings";
const steps: Step[] = ["write", "settings"];
type Fields = { title: string; slug: string; excerpt: string; seoTitle: string; seoDescription: string; coverFileId: string | null; shareFileId: string | null; harvestPage: boolean; kind: "article" | "report"; showProject: boolean; reactions: boolean };
const fieldsOf = (post: BlogOwnerPost): Fields => ({ title: post.title, slug: post.slug, excerpt: post.excerpt ?? "", seoTitle: post.seoTitle ?? "", seoDescription: post.seoDescription ?? "", coverFileId: post.coverFileId, shareFileId: post.shareFileId, harvestPage: post.harvestPage, kind: post.kind, showProject: post.showProject, reactions: post.reactions });
const same = (a: Fields, b: Fields) => JSON.stringify(a) === JSON.stringify(b);
/** The saved values, except where the person has typed since the save was sent. */
const keepTyped = (sent: Fields, now: Fields, saved: Fields): Fields => Object.fromEntries((Object.keys(saved) as (keyof Fields)[]).map((key) => [key, now[key] === sent[key] ? saved[key] : now[key]])) as Fields;
const tone: Record<BlogStatus, StatusTone> = { draft: "pending", scheduled: "info", published: "success" };
/** Slash items that make no sense in an article (pages, templates, @mentions, page outlines). */
// Only an article made of blocks needs the block editor, which brings the whole email renderer with it.
const ArticleBlocksEditor = dynamic(() => import("@/components/blog/article-blocks-editor").then((module) => module.ArticleBlocksEditor));
// Fetched when first opened: pasting Markdown brings a parser, publishing its own form.
const InsertDialog = dynamic(() => import("@/components/docs/insert-dialog").then((module) => module.InsertDialog));
const PublishDrawer = dynamic(() => import("@/components/blog/publish-drawer").then((module) => module.PublishDrawer));
const slashExclude = ["suggestSubpage", "suggestPage", "template", "mention", "toc", "stickyToc", "linkRelated"];
/** One article: Write (title and the Docs editor with pictures) and Settings and SEO (address, excerpt, pictures, search preview); publishing is the drawer. */
export function BlogEditor({ tenantId, initial, origin, still }: { /** The opened text as HTML, shown until the editor is ready. */ still?: string; tenantId: string; initial: { post: BlogOwnerPost; settings: BlogOwnerSettings }; origin: string }) {
  const again = useTranslations("SignInAgain"), names = useTranslations("NamesQuestion"), stickyText = useTranslations("ComponentsStickySaveBar"), t = useTranslations("Blog"), format = useFormatter(), request = useRequest(), hosted = useEditorHosted();
  const settings = initial.settings, api = `/api/workspaces/${tenantId}/blog/posts/${initial.post.id}`, list = `/workspaces/${tenantId}/blog`;
  const [post, setPost] = useState(initial.post), [saved, setSaved] = useState(fieldsOf(initial.post)), [fields, setFields] = useState(fieldsOf(initial.post));
  const titleField = useAutoGrow(fields.title);
  const [body, setBody] = useState<BlogBody>(initial.post.body), [bodyDirty, setBodyDirty] = useState(false), [surfaceKey, setSurfaceKey] = useState(0);
  const isBlocks = isArticleBlocksEnvelope(body);
  const problemWords = useProblemWords();
  const [step, setStep] = useState<Step>("write"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [stale, setStale] = useState(false);
  // "Schedule as blog" in Docs arrives asking for the drawer.
  const query = useSearchParams();
  const [publishing, setPublishing] = useState(() => query.get("step") === "publish");
  const [slugIssue, setSlugIssue] = useState<"taken" | null>(null), [dialog, setDialog] = useState<"picture" | "cover" | "share" | null>(null), [insertMode, setInsertMode] = useState<InsertMode | null>(null);
  // Once opened they stay, so closing still animates.
  const [opened, setOpened] = useState({ insert: false, publish: false });
  if ((insertMode !== null && !opened.insert) || (publishing && !opened.publish)) setOpened({ insert: opened.insert || insertMode !== null, publish: opened.publish || publishing });
  const surface = useRef<SurfaceHandle | null>(null), readBody = useRef<(() => DocContent) | null>(null);
  const articleBlocks = useRef<ArticleBlocksEditorHandle | null>(null);
  // Counts the changes to the text, so a save knows whether more was typed while it ran.
  const bodyEdits = useRef(0), saving = useRef(false);
  const queuedSave = useRef<{ goesOut: boolean; patch?: Partial<Fields>; waiters: Array<(post: BlogOwnerPost | null) => void> } | null>(null);
  const settleWaiters = (waiters: Array<(post: BlogOwnerPost | null) => void>, result: BlogOwnerPost | null) => {
    for (const resolve of waiters) resolve(result);
  };
  const postRef = useRef(post), savedRef = useRef(saved), fieldsRef = useRef(fields), bodyRef = useRef(body), bodyDirtyRef = useRef(bodyDirty);
  useEffect(() => {
    postRef.current = post;
    savedRef.current = saved;
    fieldsRef.current = fields;
    bodyRef.current = body;
    bodyDirtyRef.current = bodyDirty;
  }, [post, saved, fields, body, bodyDirty]);
  const extensions = useMemo(() => [blogImageNode(tenantId), blogAlbumNode], [tenantId]);
  const album = useAlbum(tenantId, initial.post.id), albumText = useTranslations("Blog.album");
  const [albumOpen, setAlbumOpen] = useState(false), albumInput = useRef<HTMLInputElement>(null);
  const [placed, setPlaced] = useState(() => !isArticleBlocksEnvelope(initial.post.body) && (initial.post.body.content ?? []).some((node) => node.type === "blogAlbum"));
  const photoCount = album.album?.photos.length ?? 0;
  /** The album screen on a phone; on a computer the panel is beside the page, so only the choosing of photos opens. */
  function openAlbum() { if (window.matchMedia("(max-width: 1023.98px)").matches) setAlbumOpen(true); else if (!photoCount) albumInput.current?.click(); }
  function addAlbum() { if (!placed && !isBlocks) surface.current?.insertContent({ type: "blogAlbum" }); setPlaced(true); openAlbum(); }
  const dirty = bodyDirty || !same(fields, saved);
  useUnsavedWords(dirty || busy);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy);
  const set = (patch: Partial<Fields>) => setFields((current) => { const next = { ...current, ...patch }; fieldsRef.current = next; return next; });
  const autoSlug = !post.slugLocked && /^draft-[a-f0-9]{8}$/.test(fields.slug);
  const slugProblem = slugIssue ?? (autoSlug ? null : blogSlugProblem(fields.slug));
  const currentBody = (): BlogBody => {
    const current = bodyRef.current;
    return isArticleBlocksEnvelope(current) ? current : (readBody.current?.() ?? current);
  };
  /** Leaving the write step takes the text off the screen: what was typed is held first, and comes back with it. */
  function goTo(next: Step) {
    if (next !== "write" && !isBlocks && readBody.current) { const held = readBody.current(); bodyRef.current = held; setBody(held); readBody.current = null; }
    setStep(next);
  }
  const blockWords = (doc: EmailDocument) => articleBlocksText(doc, settings.title).split(/\s+/).filter(Boolean).length + articleBlocksImageIds(doc).length;
  const countBodyWords = (nextBody: BlogBody) => isArticleBlocksEnvelope(nextBody) ? blockWords(nextBody.doc) : contentStats(nextBody).words + blogImageIds(nextBody).length;
  const [words, setWords] = useState(() => countBodyWords(initial.post.body));
  const missing = publishProblems({ title: fields.title, slug: autoSlug ? "ok" : fields.slug, body: words > 0 ? { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] } : null }, album.album?.photos.length ?? 0);

  function fail(result: { error: string; details?: Record<string, string | number> }) {
    if (result.details?.reason === "slug_taken") { setSlugIssue("taken"); goTo("settings"); }
    else if (result.details?.reason === "stale") setStale(true);
    setError(result.error);
  }
  /** Saves pending changes; returns the saved article, or null after showing why not. `goesOut`: it is about to be published or scheduled, which fixes
   * its address, so an address still to be made from the title must be made first. */
  async function save(goesOut = false, patch?: Partial<Fields>): Promise<BlogOwnerPost | null> {
    if (saving.current) {
      return new Promise<BlogOwnerPost | null>((resolve) => {
        const prior = queuedSave.current;
        queuedSave.current = {
          goesOut: Boolean(prior?.goesOut || goesOut),
          patch: prior?.patch || patch ? { ...prior?.patch, ...patch } : undefined,
          waiters: [...(prior?.waiters ?? []), resolve],
        };
      });
    }
    saving.current = true;
    try {
      let last = await send(goesOut, patch);
      while (queuedSave.current) {
        const next = queuedSave.current;
        queuedSave.current = null;
        if (!last) {
          settleWaiters(next.waiters, null);
          break;
        }
        last = await send(next.goesOut, next.patch);
        settleWaiters(next.waiters, last);
      }
      return last;
    } finally {
      if (queuedSave.current) {
        const pending = queuedSave.current;
        queuedSave.current = null;
        settleWaiters(pending.waiters, null);
      }
      saving.current = false;
    }
  }
  async function send(goesOut: boolean, patch?: Partial<Fields>): Promise<BlogOwnerPost | null> {
    const activePost = postRef.current, activeSaved = savedRef.current, sent = fieldsRef.current;
    const wanted = { ...sent, ...patch };
    const activeAutoSlug = !activePost.slugLocked && /^draft-[a-f0-9]{8}$/.test(sent.slug);
    const unnamed = activeAutoSlug && Boolean(sent.title.trim());
    if (!bodyDirtyRef.current && same(wanted, activeSaved) && !(unnamed && goesOut)) return activePost;
    setError(""); setStale(false); setSlugIssue(null);
    let slug = sent.slug;
    if (unnamed) {
      const suggestion = await request<{ slug: string }>(`${api}/slug?title=${encodeURIComponent(sent.title)}`, { method: "GET" });
      if (suggestion.ok) slug = suggestion.data.slug;
      else if (goesOut) { setError(t("addressUnavailable")); return null; }
    }
    const content = bodyDirtyRef.current ? currentBody() : undefined, sentEdits = bodyEdits.current;
    // The server would refuse the whole article: say which part to fix instead of sending it.
    const problem = content && isArticleBlocksEnvelope(content) ? documentProblem(content.doc) : null;
    if (problem) { setError(problemWords(problem)); return null; }
    const result = await request<BlogOwnerPost>(api, { method: "PUT", body: { version: activePost.version, title: sent.title, slug, excerpt: sent.excerpt || null, seoTitle: sent.seoTitle || null,
      seoDescription: sent.seoDescription || null, coverFileId: sent.coverFileId, shareFileId: sent.shareFileId, harvestPage: wanted.harvestPage, kind: wanted.kind, showProject: wanted.showProject, reactions: wanted.reactions, ...(content ? { body: content } : {}) } });
    if (!result.ok) { fail(result); return null; }
    const next = fieldsOf(result.data);
    postRef.current = result.data; savedRef.current = next;
    setPost(result.data); setSaved(next);
    // The answer never replaces what was typed after the request left: it stays on screen and still waits to be saved.
    setFields((current) => {
      const merged = keepTyped(sent, current, next);
      fieldsRef.current = merged;
      return merged;
    });
    if (bodyEdits.current === sentEdits) {
      bodyDirtyRef.current = false;
      bodyRef.current = result.data.body;
      setBodyDirty(false);
      setBody(result.data.body);
    } else {
      bodyDirtyRef.current = true;
      setBodyDirty(true);
    }
    return result.data;
  }
  async function saveOnly() {
    setBusy(true);
    if (await save()) notify.success(t("saved"));
    setBusy(false);
  }
  // A save that was refused while signed out ("Not now", then "Sign in") is sent now. A save still waiting for the window sends itself.
  useSignedInAgain(() => { if (saving.current) return; setError(""); if (dirty) void saveOnly(); });
  function discard() {
    if (saving.current) return;
    if (queuedSave.current) {
      const pending = queuedSave.current;
      queuedSave.current = null;
      settleWaiters(pending.waiters, null);
    }
    fieldsRef.current = savedRef.current;
    bodyRef.current = postRef.current.body;
    bodyDirtyRef.current = false;
    setFields(savedRef.current);
    setBody(postRef.current.body);
    setBodyDirty(false);
    setWords(countBodyWords(postRef.current.body));
    readBody.current = null;
    setSurfaceKey((k) => k + 1);
    setError("");
    setStale(false);
    setSlugIssue(null);
  }

  const status = <StatusBadge tone={tone[post.status]} label={t(`status.${post.status}`)} dot />;
  const title = fields.title.trim() || t("untitled");
  const publicHref = blogPath(settings.handle, post.slug);
  // Phones keep the title bar clear: publishing, scheduling, settings and the open article sit in one "..." menu (founder's layout, 4 Dec 2026).
  const phoneItem = "min-h-11";
  // "Make it a mission report" / "Make it an article": saved with the article.
  const kindItem = <DropdownMenuItem className={phoneItem} data-blog-kind="" onSelect={() => set({ kind: fields.kind === "report" ? "article" : "report" })}><Images aria-hidden="true" />{t(fields.kind === "report" ? "makeArticle" : "makeReport")}</DropdownMenuItem>;
  const actions = <>
    <DropdownMenu modal={false}><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more", { title: fields.title || t("untitled") })} className="lg:hidden" data-blog-phone-menu=""><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className={phoneItem} onSelect={() => goTo("settings")}><Settings2 aria-hidden="true" />{t("steps.settings")}</DropdownMenuItem>
        {kindItem}
        {post.status === "published" && post.harvestPage && <DropdownMenuItem asChild className={phoneItem}><Link href={publicHref} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openArticle")}</Link></DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>
    <DropdownMenu modal={false}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-8 max-lg:hidden" aria-label={t("more", { title: fields.title || t("untitled") })} data-blog-menu=""><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">{kindItem}</DropdownMenuContent></DropdownMenu>
    {post.status === "published" && post.harvestPage && <Button asChild variant="outline" size="sm" className="min-h-11 max-lg:hidden lg:min-h-8"><Link href={publicHref} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" /><span className="max-sm:sr-only">{t("openArticle")}</span></Link></Button>}
    <Button type="button" size="sm" className="min-h-11 max-lg:hidden lg:min-h-8" disabled={busy} onClick={() => { setError(""); setPublishing(true); }}><Send aria-hidden="true" />{t("publish")}</Button>
  </>;
  const done = { write: Boolean(fields.title.trim()) && !missing.includes("body"), settings: !slugProblem };
  const stepList = steps.map((id) => ({ id, label: t(`steps.${id}`), done: done[id], attention: id === "settings" && Boolean(slugProblem) }));
  const sidebar = { typeLabel: t("typeLabel"), status: { kind: post.status === "published" ? "live" as const : "draft" as const, label: t(`status.${post.status}`) }, back: { href: list, label: t("back") }, dirty,
    openPage: post.status === "published" && post.harvestPage ? { href: publicHref, label: t("openArticle") } : undefined };

  const cover = useFileUrl(tenantId, fields.coverFileId);
  const shownSlug = autoSlug ? "" : fields.slug, slugPrefix = `${blogPath(settings.handle)}/`;
  const url = `${origin}${blogPath(settings.handle, shownSlug || t("pending"))}`;
  const previewBody = bodyDirty ? null : body;
  const preview = <div className="space-y-4" data-blog-preview>
    <BlogArticleCard headingLevel={3} card={{ href: "#", title, excerpt: derivedExcerpt(fields.excerpt, previewBody ?? body), date: format.dateTime(new Date(post.publishedAt ?? post.publishAt ?? post.updatedAt), { dateStyle: "medium" }),
      dateTime: post.publishedAt ?? post.updatedAt, minutes: t("public.minutes", { count: Math.max(1, readingMinutes(previewBody ?? body)) }), coverUrl: cover.url }} />
    <p className="text-xs font-medium text-muted-foreground">{t("searchPreview")}</p>
    <SearchPreview label={t("searchPreview")} untitled={t("untitled")} title={fields.title} seoTitle={fields.seoTitle} seoDescription={fields.seoDescription} excerpt={fields.excerpt} body={previewBody ?? body} url={url} />
  </div>;

  return <EditorShell headerInShell title={title} status={status} actions={actions} steps={stepList} current={step} onStep={(id) => goTo(id as Step)}
    stepsLabel={t("stepsLabel")} previewLabel={t("preview")} sidebar={sidebar} phoneSteps={null} preview={step === "write" ? undefined : preview}>
    <DraftOrigin tenantId={tenantId} target="article" targetId={post.id} />
    <UnsavedCaptions state={album} />
    <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}{stale && <span>{again("reloadWarning")}</span>}{stale && <Button type="button" variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("reload")}</Button>}</AlertDescription></Alert>}</SignInAgainLine>
    {step === "write" && <AlbumContext.Provider value={{ tenantId, state: album, open: openAlbum }}><div className="flex min-w-0 flex-col gap-4 lg:flex-row">
      {isArticleBlocksEnvelope(body) ? (
      <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto rounded-xl border border-border/60 bg-card p-4 sm:p-6" data-blog-write data-blog-body>
        <div className="mx-auto w-full max-w-3xl space-y-3" data-blog-composer-head>
          <label htmlFor="blog-title" className="sr-only">{t("titleField")}</label>
          <textarea ref={titleField} id="blog-title" rows={1} value={fields.title} maxLength={blogLimits.title} placeholder={t("titlePlaceholder")} onChange={(e) => set({ title: e.target.value.replace(/\n/g, " ") })}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); articleBlocks.current?.focusStart(); } }}
            className="field-sizing-content block min-h-11 w-full resize-none overflow-hidden bg-transparent text-3xl font-semibold leading-tight tracking-tight outline-none placeholder:text-muted-foreground focus-visible:ring-0 sm:text-4xl" />
          {fields.coverFileId && cover.url && <div className="relative overflow-hidden rounded-lg border" data-blog-cover-preview>
            <img src={cover.url} alt="" className="aspect-[16/9] max-h-64 w-full object-cover" /></div>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" className="min-h-11 px-2 text-muted-foreground lg:min-h-9" onClick={() => setDialog("cover")}><ImageIcon aria-hidden="true" />{fields.coverFileId ? t("changeCover") : t("addCover")}</Button>
            {fields.coverFileId && <Button type="button" variant="ghost" className="min-h-11 px-2 text-muted-foreground lg:min-h-9" onClick={() => set({ coverFileId: null })}>{t("removeCover")}</Button>}
          </div>
          {album.album?.project && <Label className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-card px-4 py-2 shadow-soft" data-blog-show-project>
            <span className="min-w-0"><span className="block font-medium">{albumText("showProject")}</span><span className="block truncate text-xs font-normal text-muted-foreground">{album.album.project.name}</span></span>
            <Switch checked={fields.showProject} onCheckedChange={(on) => set({ showProject: on })} /></Label>}
        </div>
        <div className="mx-auto w-full max-w-3xl">
          <ArticleBlocksEditor
            handleRef={articleBlocks}
            origin={origin}
            tenantId={tenantId}
            ministryName={settings.title}
            doc={body.doc}
            showCover={false}
            onAddAlbum={addAlbum}
            onChange={(nextDoc) => {
              const nextBody: BlogBody = { kind: "harvest-blocks-v1", doc: nextDoc };
              bodyEdits.current++;
              bodyRef.current = nextBody;
              bodyDirtyRef.current = true;
              setBody(nextBody);
              setBodyDirty(true);
              setWords(blockWords(nextDoc));
            }}
          />
        </div>
        {photoCount > 0 && <div className="mx-auto w-full max-w-3xl"><button type="button" onClick={openAlbum} aria-label={albumText("edit", { count: photoCount })}
          className="block w-full overflow-hidden rounded-2xl text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-album-block>
          <AlbumGrid tenantId={tenantId} fileIds={album.album!.photos.map((photo) => photo.fileId)} />
        </button></div>}
      </div>
      ) : (
      <div className="flex min-w-0 flex-1 h-[calc(100dvh-8rem)] min-h-[30rem] flex-col max-lg:h-[calc(100dvh-13.5rem-env(safe-area-inset-bottom))] max-lg:min-h-[26rem] overflow-hidden rounded-xl border bg-card" data-blog-write data-blog-body>
      <DocEditorSurface key={surfaceKey} still={surfaceKey ? undefined : still} content={body} readOnly={false} showToolbar handleRef={surface} label={t("body")} bodyClassName="mx-auto w-full max-w-3xl px-4 pb-16 pt-2 sm:px-8"
        extraExtensions={extensions}
        slashExclude={slashExclude} mentions={false} insertMedia={{ picture: () => setDialog("picture"), album: addAlbum }} toolbarExtras={[{ label: t("addPicture"), icon: ImagePlus, onSelect: () => setDialog("picture") }, { label: albumText("addAlbum"), icon: Images, onSelect: addAlbum }]}
        above={<div className="mx-auto w-full max-w-3xl space-y-3 px-4 pb-3 pt-5 sm:px-8" data-blog-composer-head>
          <label htmlFor="blog-title" className="sr-only">{t("titleField")}</label>
          <textarea ref={titleField} id="blog-title" rows={1} value={fields.title} maxLength={blogLimits.title} placeholder={t("titlePlaceholder")} onChange={(e) => set({ title: e.target.value.replace(/\n/g, " ") })}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); surface.current?.focusStart(); } }}
            className="field-sizing-content block min-h-11 w-full resize-none overflow-hidden bg-transparent text-3xl font-semibold leading-tight tracking-tight outline-none placeholder:text-muted-foreground focus-visible:ring-0 sm:text-4xl" />
          {fields.coverFileId && cover.url && <div className="relative overflow-hidden rounded-lg border" data-blog-cover-preview>
            <img src={cover.url} alt="" className="aspect-[16/9] max-h-64 w-full object-cover" /></div>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" className="min-h-11 px-2 text-muted-foreground lg:min-h-9" onClick={() => setDialog("cover")}><ImageIcon aria-hidden="true" />{fields.coverFileId ? t("changeCover") : t("addCover")}</Button>
            {fields.coverFileId && <Button type="button" variant="ghost" className="min-h-11 px-2 text-muted-foreground lg:min-h-9" onClick={() => set({ coverFileId: null })}>{t("removeCover")}</Button>}
          </div>
          {album.album?.project && <Label className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-card px-4 py-2 shadow-soft" data-blog-show-project>
            <span className="min-w-0"><span className="block font-medium">{albumText("showProject")}</span><span className="block truncate text-xs font-normal text-muted-foreground">{album.album.project.name}</span></span>
            <Switch checked={fields.showProject} onCheckedChange={(on) => set({ showProject: on })} /></Label>}
        </div>}
        onChange={(read) => { readBody.current = read; bodyEdits.current++; bodyDirtyRef.current = true; setBodyDirty(true); setPlaced((read().content ?? []).some((node) => node.type === "blogAlbum")); }} onNewPage={() => {}} onInsert={(kind) => { if (kind !== "template" && kind !== "relationship") setInsertMode(kind); }}
        mentionSource={async () => []} onOutline={() => {}} onStats={(stats) => setWords(stats.words + (readBody.current ? blogImageIds(readBody.current()).length : 0))} />
      </div>
      )}
      {(placed || photoCount > 0) && <aside aria-label={albumText("title")} className="w-80 shrink-0 self-start overflow-y-auto rounded-2xl bg-card p-4 shadow-soft max-lg:hidden lg:max-h-[calc(100dvh-8rem)] xl:w-96" data-album-side>
        <h2 className="mb-3 text-sm font-semibold">{albumText("heading", { count: photoCount })}</h2>
        <AlbumPanel narrow tenantId={tenantId} postId={initial.post.id} state={album} coverId={fields.coverFileId} onCover={(fileId) => set({ coverFileId: fileId })} />
      </aside>}
    </div></AlbumContext.Provider>}
    {/* Chooses photos when the album is added on a computer. */}
    <AlbumFileInput state={album} inputRef={albumInput} />
    <AlbumScreen open={albumOpen} onOpenChange={setAlbumOpen} tenantId={tenantId} postId={initial.post.id} state={album} coverId={fields.coverFileId} onCover={(fileId) => set({ coverFileId: fileId })} />
    <NamesQuestion open={album.asking !== null} onOpenChange={(open) => { if (!open) void album.answer(false); }} confirm={names("publish")} notYet={names("back")}
      description={albumText("asks", { count: album.asking ?? 0 })} onConfirm={async () => { await album.answer(true); }} />
    {step !== "write" && <WizardLayout steps={stepList} current={step} onStepChange={(id) => goTo(id as Step)} stepsLabel={t("stepsLabel")} stepper={false} focusOnStepChange={hosted}>
      {step === "settings" && <>
        <FormSection title={<span className="text-base font-semibold">{t("address")}</span>}>
          <Field data-invalid={slugProblem ? true : undefined}><FieldLabel htmlFor="blog-slug">{t("address")}</FieldLabel>
            <div className="flex min-w-0 items-center gap-1 text-sm"><span className="min-w-0 shrink truncate text-muted-foreground" dir="ltr">{slugPrefix}</span>
              <Input id="blog-slug" dir="ltr" className="min-h-11 min-w-[8rem] flex-1" maxLength={80} value={shownSlug} placeholder={autoSlug ? t("pending") : undefined} disabled={post.slugLocked}
                aria-invalid={slugProblem ? true : undefined} aria-describedby={slugProblem ? "blog-slug-error" : post.slugLocked ? "blog-slug-locked" : undefined}
                onChange={(e) => { setSlugIssue(null); set({ slug: e.target.value.toLowerCase() || (/^draft-[a-f0-9]{8}$/.test(saved.slug) ? saved.slug : "") }); }} /></div>
            {post.slugLocked && <FieldDescription id="blog-slug-locked">{t("addressLocked")}</FieldDescription>}
            {slugProblem && <FieldError id="blog-slug-error">{t(`slugProblems.${slugProblem}`)}</FieldError>}</Field>
          <Field><FieldLabel htmlFor="blog-excerpt">{t("excerpt")}</FieldLabel>
            <Textarea id="blog-excerpt" rows={3} maxLength={blogLimits.excerpt} value={fields.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />
            <p className="text-xs text-muted-foreground" aria-live="polite">{t("count", { count: fields.excerpt.length, max: blogLimits.excerpt })}</p></Field>
          <PictureField id="cover" label={t("cover")} tenantId={tenantId} fileId={fields.coverFileId} onChoose={() => setDialog("cover")} onRemove={() => set({ coverFileId: null })} />
        </FormSection>
        <FormSection title={<span className="text-base font-semibold">{t("searchPreview")}</span>}>
          <Field><FieldLabel htmlFor="blog-seo-title">{t("seoTitle")}</FieldLabel>
            <Input id="blog-seo-title" className="min-h-11" maxLength={blogLimits.seoTitle} value={fields.seoTitle} placeholder={fields.title} onChange={(e) => set({ seoTitle: e.target.value })} />
            <p className="text-xs text-muted-foreground" aria-live="polite">{t("count", { count: fields.seoTitle.length, max: blogLimits.seoTitle })}</p></Field>
          <Field><FieldLabel htmlFor="blog-seo-description">{t("seoDescription")}</FieldLabel>
            <Textarea id="blog-seo-description" rows={3} maxLength={blogLimits.seoDescription} value={fields.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} />
            <p className="text-xs text-muted-foreground" aria-live="polite">{t("count", { count: fields.seoDescription.length, max: blogLimits.seoDescription })}</p></Field>
          <PictureField id="share" label={t("sharePicture")} hint={t("sharesCover")} tenantId={tenantId} fileId={fields.shareFileId} onChoose={() => setDialog("share")} onRemove={() => set({ shareFileId: null })} />
          <div className="xl:hidden"><SearchPreview label={t("searchPreview")} untitled={t("untitled")} title={fields.title} seoTitle={fields.seoTitle} seoDescription={fields.seoDescription} excerpt={fields.excerpt} body={previewBody ?? body} url={url} /></div>
        </FormSection>
        <LinkedRecords tenantId={tenantId} record={{ kind: "article", id: initial.post.id }} />
      </>}
    </WizardLayout>}
    {/* On a phone publishing starts here, under the text (the drawing's "Next"); the computer has it in the header. */}
    <Button type="button" data-round="" className="h-12 w-full rounded-full text-base lg:hidden" disabled={busy} onClick={() => { setError(""); setPublishing(true); }} data-blog-next="">{t("next")}</Button>
    <StickySaveBar dirty={dirty} busy={busy} guard={false} onSave={() => void saveOnly()} onDiscard={discard} saveLabel={t("save")} savingLabel={t("saving")} />
    <FilePicker open={dialog === "picture"} onOpenChange={(o) => !o && setDialog(null)} tenantId={tenantId} title={t("choosePicture")} imagesOnly
      onPick={(file) => { surface.current?.insertContent({ type: "blogImage", attrs: { fileId: file.id, alt: "" } }); }} />
    <FilePicker open={dialog === "cover" || dialog === "share"} onOpenChange={(o) => !o && setDialog(null)} tenantId={tenantId} title={t(dialog === "share" ? "sharePicture" : "cover")} imagesOnly
      onPick={(file) => { set(dialog === "share" ? { shareFileId: file.id } : { coverFileId: file.id }); }} />
    {opened.insert && <InsertDialog mode={insertMode} onClose={() => setInsertMode(null)} onInsert={(mode, v) => {
      if (mode === "markdown") surface.current?.insertContent(v.blocks);
      else if (mode === "button") surface.current?.insertContent({ type: "button", attrs: { label: v.label, href: v.href } });
      else surface.current?.insertLink(v.label, v.href);
      setInsertMode(null);
    }} />}
    {opened.publish && <PublishDrawer photos={photoCount} open={publishing} onOpenChange={setPublishing} tenantId={tenantId} post={post} timeZone={settings.timeZone} handle={settings.handle} dirty={dirty}
      missing={[...missing.map((m) => t(`missing.${m}`)), ...(slugProblem ? [t(`slugProblems.${slugProblem}`)] : [])]} blocked={missing.length > 0 || Boolean(slugProblem)}
      save={save} onPost={(next) => { const nextFields = fieldsOf(next); postRef.current = next; savedRef.current = nextFields; fieldsRef.current = nextFields; bodyRef.current = next.body; bodyDirtyRef.current = false; setPost(next); setSaved(nextFields); setFields(nextFields); setBody(next.body); setBodyDirty(false); setWords(countBodyWords(next.body)); }} error={error} onFail={fail} />}
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }}
      title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={stickyText("stay")} confirmLabel={stickyText("leave")} onConfirm={leave} />
  </EditorShell>;
}

function PictureField({ id, label, hint, tenantId, fileId, onChoose, onRemove }: { id: string; label: string; hint?: string; tenantId: string; fileId: string | null; onChoose: () => void; onRemove: () => void }) {
  const t = useTranslations("Blog"), { url, failed } = useFileUrl(tenantId, fileId);
  return <div className="space-y-2" role="group" aria-labelledby={`blog-${id}-label`} data-blog-picture={id}>
    <p id={`blog-${id}-label`} className="text-sm font-medium">{label}</p>
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex aspect-[16/9] w-40 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground">
        {fileId && url ? <img src={url} alt="" className="size-full object-cover" /> : <span className="flex items-center gap-1.5 text-xs"><ImageIcon className="size-4" aria-hidden="true" />{fileId ? (failed ? t("pictureUnavailable") : t("pictureLoading")) : t("noPicture")}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={onChoose}>{fileId ? t("change") : t("choose")}<span className="sr-only"> {label}</span></Button>
        {fileId && <Button type="button" variant="ghost" className="min-h-11 lg:min-h-9" onClick={onRemove}>{t("remove")}<span className="sr-only"> {label}</span></Button>}
      </div>
    </div>
    {hint && !fileId && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>;
}
