/** Harvest-owned composition, no kit code: PhoneDetailHeader (button-group15 back button), ChipRow (product-list5) for Preview and Details, the shared Button, Alert, Skeleton and the list-block13 icon tile; the image preview is image-popup1 and Open shows the FA-9 in-app FileViewer. Notes: docs/ui-sources.md, Harvest Mobile FA-7 and FA-9. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Eye, Trash2 } from "lucide-react";

import { ChipRow } from "@/components/discover/discover-chips";
import { FileViewer } from "@/components/files/file-viewer";
import { ImagePopup } from "@/components/files/image-popup";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { offlineCapable, previewable, resourceSourceHref, type MyResource } from "@/lib/my-resources";
import { resolveFileSource } from "@/lib/in-app-files";
import { forgetOtherPeople, listOfflineFiles, readOfflineFile, removeOfflineFile, saveOfflineFile, type OfflineFile } from "@/lib/offline-files";
import { ResourceIcon, useOfflineSupported, useResourceAddress, useSizeText } from "./resource-parts";

/** The phone top bar of the resource screen: back to Resources and the screen's name. */
export function ResourceDetailHeader() {
  const t = useTranslations("Library"), router = useRouter();
  return <div className="phone-header-curve phone-header-pin w-full lg:hidden"><PhoneDetailHeader title={t("resource")} backLabel={t("back")} onBack={() => router.push("/account/resources")} testId="resource-detail-header" /></div>;
}

type Preview = { kind: "image"; url: string } | { kind: "text"; text: string } | { kind: "none" } | { kind: "failed" };
const textLimit = 20_000;

/** The file drawn in the page when it is a small image or text file; read from the device copy when there is one, else through its signed link. */
function ResourcePreview({ resource, user, saved }: { resource: MyResource; user: string; saved: boolean }) {
  const t = useTranslations("Library"), address = useResourceAddress();
  const [preview, setPreview] = useState<Preview | null>(previewable(resource) ? null : { kind: "none" });
  useEffect(() => {
    if (!previewable(resource)) return;
    let live = true, url: string | null = null;
    (async () => {
      let body = saved ? await readOfflineFile(user, resource.key).catch(() => null) : null;
      if (!body) {
        const href = await address(resource);
        const response = href ? await fetch(href, { credentials: "same-origin" }).catch(() => null) : null;
        body = response?.ok ? await response.blob() : null;
      }
      if (!live) return;
      if (!body) { setPreview({ kind: "failed" }); return; }
      if (resource.mime?.startsWith("image/")) { url = URL.createObjectURL(new Blob([body], { type: resource.mime })); setPreview({ kind: "image", url }); }
      else setPreview({ kind: "text", text: (await body.text()).slice(0, textLimit) });
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
    // The preview is read once per resource; a later save does not need to read it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource.key, user]);
  if (!preview) return <div role="status" aria-busy="true" aria-label={t("loadingPreview")} className="space-y-3 rounded-2xl bg-muted p-5"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></div>;
  if (preview.kind === "image") {
    // A blob address of the person's own file: next/image cannot load it. Tapping it opens the picture full screen with zoom (image-popup1).
    return <ImagePopup image={{ src: preview.url, alt: resource.name }} className="w-full rounded-2xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview.url} alt="" draggable={false} onContextMenu={(event) => event.preventDefault()} className="max-h-[60vh] w-full rounded-2xl bg-muted object-contain" data-resource-preview="image" />
    </ImagePopup>;
  }
  if (preview.kind === "text") return <pre className="max-h-[60vh] overflow-y-auto rounded-2xl bg-muted p-5 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap" data-resource-preview="text">{preview.text}</pre>;
  return <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted px-5 py-10 text-center text-sm text-muted-foreground" data-resource-preview={preview.kind}>
    <ResourceIcon resource={resource} className="size-8" />
    <p role={preview.kind === "failed" ? "alert" : undefined}>{t(preview.kind === "failed" ? "previewFailed" : "noPreview")}</p>
  </div>;
}

/**
 * One resource full screen (Harvest Mobile FA-7): its icon, name and where it is from, Preview or Details, then Open and Save offline at the bottom.
 * Open shows the file inside Harvest (FA-9 in-app viewer, no download), read from the device copy when there is one, else through the existing
 * authorised file route; Save keeps the copy in the app's own storage (Cache Storage, src/lib/offline-files.ts), never in the phone's files. Removing
 * the copy keeps the resource in the Library. Product files keep their current behaviour (the browser opens their storage address) until their
 * same-origin route lands: `resolveFileSource` in src/lib/in-app-files.ts is the one switch.
 */
export function ResourceDetail({ resource, user }: { resource: MyResource; user: string }) {
  const t = useTranslations("Library"), size = useSizeText(), address = useResourceAddress();
  const [view, setView] = useState<"preview" | "details">("preview");
  const [copy, setCopy] = useState<OfflineFile | null>(null), [busy, setBusy] = useState<"open" | "save" | null>(null), [error, setError] = useState("");
  const [viewing, setViewing] = useState(false);
  const inApp = resolveFileSource(resource) === "harvest";
  const canSave = useOfflineSupported() === true && offlineCapable(resource);
  useEffect(() => {
    let live = true;
    forgetOtherPeople(user).then(() => listOfflineFiles(user)).then((files) => { if (live) setCopy(files.find((file) => file.key === resource.key) ?? null); }).catch(() => {});
    return () => { live = false; };
  }, [resource, user]);

  /** The file's bytes for the in-app viewer: the device copy when there is one (works offline), else Harvest's own authorised address. */
  async function bytes() {
    const local = copy ? await readOfflineFile(user, resource.key).catch(() => null) : null;
    if (local) return local;
    const href = await address(resource);
    const response = href ? await fetch(href, { credentials: "same-origin" }).catch(() => null) : null;
    return response?.ok ? response.blob() : null;
  }
  async function open() {
    setError("");
    if (inApp) { setViewing(true); return; }
    // External product files (see resolveFileSource): unchanged until their same-origin route lands.
    setBusy("open");
    const href = await address(resource);
    setBusy(null);
    if (href) window.location.assign(href); else setError(t("openFailed"));
  }
  async function save() {
    setBusy("save"); setError("");
    try {
      const href = await address(resource);
      const response = href ? await fetch(href, { credentials: "same-origin" }) : null;
      if (response?.ok) setCopy(await saveOfflineFile(user, resource, await response.blob()));
      else setError(t("saveFailed"));
    } catch { setError(t("saveFailed")); }
    setBusy(null);
  }
  async function remove() { await removeOfflineFile(user, resource.key).catch(() => {}); setCopy(null); }

  const meta = resource.size === null ? resource.itemTitle : t("line", { item: resource.itemTitle, size: size(resource.size) });
  const details: [string, React.ReactNode][] = [
    [t("detailName"), resource.name],
    [t("detailType"), resource.mime ?? t("unknown")],
    [t("detailSize"), resource.size === null ? t("unknown") : size(resource.size)],
    [t("detailFrom"), <Link key="from" href={resourceSourceHref(resource)} prefetch={false} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0">{resource.itemTitle}</Link>],
    ...(resource.lessonTitle ? [[t("detailLesson"), resource.lessonTitle] as [string, React.ReactNode]] : []),
    ...(canSave ? [[t("detailOffline"), copy ? t("detailOfflineSaved", { date: new Date(copy.savedAt) }) : t("detailOfflineNo")] as [string, React.ReactNode]] : []),
  ];
  return <div className="space-y-5 pb-28 lg:pb-0" data-resource-detail={resource.key} data-unified-phone="">
    <div className="space-y-3">
      <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-xl border bg-muted text-muted-foreground"><ResourceIcon resource={resource} className="size-5" /></span>
      <h1 className="text-page-title font-semibold tracking-tight break-words">{resource.name}</h1>
      <p className="text-sm text-muted-foreground">{meta}</p>
    </div>
    <div className="mb-3"><ChipRow label={t("views")} labelHidden chips={[
      { id: "preview", label: t("preview"), active: view === "preview", onSelect: () => setView("preview") },
      { id: "details", label: t("details"), active: view === "details", onSelect: () => setView("details") },
    ]} /></div>
    {view === "preview" ? <ResourcePreview resource={resource} user={user} saved={copy !== null} />
      : <dl className="divide-y rounded-2xl border bg-card px-4 shadow-soft" data-resource-details="">
        {details.map(([label, value]) => <div key={label} className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm">
          <dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 text-end break-words">{value}</dd>
        </div>)}
      </dl>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0" data-resource-actions="">
      <Button type="button" variant="outline" className="min-h-11 flex-1 rounded-full lg:flex-none" onClick={() => void open()} disabled={busy !== null}>
        {busy === "open" ? <Spinner decorative size="sm" /> : <Eye aria-hidden="true" />}{t("open")}</Button>
      {canSave && (copy
        ? <Button type="button" variant="outline" className="min-h-11 flex-1 rounded-full lg:flex-none" onClick={() => void remove()} disabled={busy !== null}>
          <Trash2 aria-hidden="true" />{t("removeOffline")}</Button>
        : <Button type="button" className="min-h-11 flex-1 rounded-full lg:flex-none" onClick={() => void save()} disabled={busy !== null} aria-busy={busy === "save" || undefined}>
          {busy === "save" ? <Spinner decorative size="sm" /> : <Download aria-hidden="true" />}{busy === "save" ? t("saving") : t("saveOffline")}</Button>)}
    </div>
    {inApp && <FileViewer open={viewing} onOpenChange={setViewing} file={resource} load={bytes} />}
    <p className="sr-only" aria-live="polite">{copy ? t("savedBadge") : ""}</p>
  </div>;
}
