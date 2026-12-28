"use client";
/* eslint-disable @next/next/no-img-element -- signed redirects from the server, not optimisable */
import { createContext, useContext } from "react";
import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useTranslations } from "next-intl";
import { Images } from "lucide-react";
import { onDark } from "@/components/shared/photo-viewer";
import { useFileUrl } from "@/components/blog/use-file-url";
import type { AlbumState } from "@/components/blog/use-album";

export const AlbumContext = createContext<{ tenantId: string; state: AlbumState; open: () => void } | null>(null);

/** The album's place in an article. It holds no data: the photos are the article's album. */
export const blogAlbumNode = Node.create({
  name: "blogAlbum", group: "block", atom: true, selectable: true, draggable: true,
  parseHTML() { return [{ tag: "figure[data-blog-album]" }]; },
  renderHTML({ HTMLAttributes }) { return ["figure", mergeAttributes(HTMLAttributes, { "data-blog-album": "" })]; },
  // A tap on the block opens the album: the editor must not also try to place a cursor there.
  addNodeView() { return ReactNodeViewRenderer((props: ReactNodeViewProps) => <AlbumView {...props} />, { stopEvent: ({ event }) => /^(mouse|pointer|touch|click)/.test(event.type) }); },
});

function AlbumView({ selected }: ReactNodeViewProps) {
  const context = useContext(AlbumContext), t = useTranslations("Blog.album");
  const photos = context?.state.album?.photos ?? [];
  return <NodeViewWrapper className={`my-4 rounded-2xl ${selected ? "ring-2 ring-ring" : ""}`}>
    <button type="button" contentEditable={false} onClick={() => context?.open()} aria-label={t("edit", { count: photos.length })}
      className="block w-full overflow-hidden rounded-2xl text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-album-block>
      {photos.length === 0 ? <AlbumRow hint={t("choose_many")} title={t("addAlbum")} />
        : <AlbumGrid tenantId={context!.tenantId} fileIds={photos.map((photo) => photo.fileId)} />}
    </button>
  </NodeViewWrapper>;
}

/** Compact grid of up to 6 album thumbnails with an overflow count badge. */
export function AlbumGrid({ tenantId, fileIds }: { tenantId: string; fileIds: readonly string[] }) {
  const shown = fileIds.slice(0, 6), more = fileIds.length - shown.length;
  return <span className="grid grid-cols-3 gap-1.5">{shown.map((fileId, index) => <Thumb key={fileId} tenantId={tenantId} fileId={fileId} more={index === shown.length - 1 ? more : 0} />)}</span>;
}

function Thumb({ tenantId, fileId, more }: { tenantId: string; fileId: string; more: number }) {
  const t = useTranslations("Blog.album"), { url } = useFileUrl(tenantId, fileId);
  return <span className="relative block aspect-square overflow-hidden bg-muted">{url && <img src={url} alt="" className="size-full object-cover" />}
    {more > 0 && <span {...onDark} className="theme-preview absolute inset-0 flex items-center justify-center bg-background/65 text-xl font-bold text-foreground">{t("more", { count: more })}</span>}</span>;
}

export function AlbumRow({ title, hint }: { title: string; hint: string }) {
  return <span className="flex min-h-16 items-center gap-3 rounded-2xl bg-card px-4 shadow-soft">
    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Images aria-hidden="true" className="size-5" /></span>
    <span className="min-w-0"><span className="block font-semibold">{title}</span><span className="block text-sm text-muted-foreground">{hint}</span></span></span>;
}
