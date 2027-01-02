"use client";
/** Writing block editor: directly reuses the stabilized Newsletter EmailCanvas, BlockSettings, ImagePicker, and AddParts
 *  without duplicating any block schema, picker, settings form, or editing engine (Point 40). */
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { Heading2, Heading3, Images, List, ListOrdered, Pilcrow, Plus, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { COVER, EmailCanvas } from "@/components/newsletter/editor/canvas";
import { BlockSettings } from "@/components/newsletter/block-settings";
import { ImagePicker } from "@/components/newsletter/image-picker";
import { AddParts, type AddView } from "@/components/newsletter/editor/add-drawer";
import { adjacentTextBlockId, stripBareSlashAt } from "@/lib/article-blocks";
import { moveBlock, newId, type EmailBlock, type EmailDocument } from "@/lib/email/blocks";
import type { RichDoc } from "@/lib/rich-text";
import { notify } from "@/lib/toast";

const copyKeys = [
  "linkOne", "linkTwo", "before", "after", "courseBadge", "courseButton", "ebookBadge", "ebookButton",
  "communityBadge", "communityButton", "readingsHeading", "readingsButton", "comingButton", "saveDateButton",
  "placeButton", "declineButton", "liveBadge", "liveButton", "serveHeading", "serveButton", "questionButton",
] as const;

const docPresets: readonly { id: string; labelKey: "h2" | "h3" | "bullet" | "ordered" | "quote" | "text"; Icon: typeof Pilcrow; doc: RichDoc }[] = [
  { id: "paragraph", labelKey: "text", Icon: Pilcrow, doc: { type: "doc", content: [{ type: "paragraph" }] } },
  { id: "h2", labelKey: "h2", Icon: Heading2, doc: { type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] } },
  { id: "h3", labelKey: "h3", Icon: Heading3, doc: { type: "doc", content: [{ type: "heading", attrs: { level: 3 } }] } },
  { id: "bullet", labelKey: "bullet", Icon: List, doc: { type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] } },
  { id: "ordered", labelKey: "ordered", Icon: ListOrdered, doc: { type: "doc", content: [{ type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] } },
  { id: "quote", labelKey: "quote", Icon: Quote, doc: { type: "doc", content: [{ type: "blockquote", content: [{ type: "paragraph" }] }] } },
];

export type ArticleBlocksEditorHandle = {
  focusStart: () => void;
};

export function ArticleBlocksEditor({
  origin,
  tenantId,
  ministryName,
  doc,
  onChange,
  disabled = false,
  suggestions = false,
  showCover = true,
  handleRef,
  onAddAlbum,
}: {
  origin: string;
  tenantId: string;
  ministryName: string;
  doc: EmailDocument;
  onChange: (next: EmailDocument) => void;
  disabled?: boolean;
  suggestions?: boolean;
  showCover?: boolean;
  handleRef?: RefObject<ArticleBlocksEditorHandle | null>;
  onAddAlbum?: () => void;
}) {
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const d = useTranslations("NewsletterCampaigns.defaults");
  const e = useTranslations("NewsletterCampaigns.editor");
  const r = useTranslations("NewsletterCampaigns.one");
  const types = useTranslations("NewsletterCampaigns.blocks");
  const rt = useTranslations("RichText");
  const blog = useTranslations("Blog");
  const app = useTranslations("ComponentsAppShell");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addView, setAddView] = useState<AddView>("tiles");
  const [rowBack, setRowBack] = useState<{ back: () => void } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [focusRequest, setFocusRequest] = useState<{ blockId: string; where: "start" | "end"; seq: number } | null>(null);
  const focusSeqRef = useRef(0);
  const focusInsertedRef = useRef(false);
  const slashTargetRef = useRef<{ blockId: string; paragraphIndex: number } | null>(null);

  const docRef = useRef(doc);
  useEffect(() => { docRef.current = doc; }, [doc]);

  const requestFocus = useCallback((blockId: string, where: "start" | "end") => {
    focusSeqRef.current += 1;
    setSelected(blockId);
    setFocusRequest({ blockId, where, seq: focusSeqRef.current });
  }, []);

  const handleFocusRequestHandled = useCallback((seq: number) => {
    setFocusRequest((current) => (current?.seq === seq ? null : current));
  }, []);

  const copy = useCallback(() => Object.fromEntries(copyKeys.map((k) => [k, d(k)])), [d]);
  const editingBlock = useMemo(
    () => (editingId ? doc.blocks.find((b) => b.id === editingId) ?? null : null),
    [doc.blocks, editingId],
  );

  const updateBlocks = useCallback(
    (fn: (blocks: EmailBlock[]) => EmailBlock[]) => {
      const current = docRef.current;
      const next = { ...current, blocks: fn(current.blocks) };
      docRef.current = next;
      onChange(next);
    },
    [onChange],
  );

  useImperativeHandle(handleRef, () => ({
    focusStart() {
      if (disabled) return;
      const firstText = docRef.current.blocks.find((block) => block.type === "text");
      if (firstText) {
        requestFocus(firstText.id, "start");
        return;
      }
      const created: EmailBlock = { id: newId(), type: "text", doc: { type: "doc", content: [{ type: "paragraph" }] } };
      updateBlocks((list) => [created, ...list]);
      requestFocus(created.id, "start");
    },
  }), [disabled, requestFocus, updateBlocks]);

  const changeCover = useCallback(
    (patch: Record<string, unknown>) => {
      const current = docRef.current;
      const cover = { imageUrl: "", alt: "", ...current.cover, ...patch };
      const next: EmailDocument = { ...current, cover: cover.fileId || cover.imageUrl ? cover : undefined };
      docRef.current = next;
      onChange(next);
    },
    [onChange],
  );

  const patchPart = useCallback(
    (id: string, patch: Record<string, unknown>) => {
      updateBlocks((list) => list.map((b) => (b.id === id ? ({ ...b, ...patch } as EmailBlock) : b)));
    },
    [updateBlocks],
  );

  const addPart = useCallback(
    (block: EmailBlock, write = false) => {
      if (adding) focusInsertedRef.current = true;
      const slashTarget = slashTargetRef.current;
      slashTargetRef.current = null;
      const anchorId = slashTarget?.blockId ?? selected;
      updateBlocks((list) => {
        const cleaned = slashTarget
          ? list.map((b) => (b.id === slashTarget.blockId && b.type === "text" ? { ...b, doc: stripBareSlashAt(b.doc, slashTarget.paragraphIndex) } : b))
          : list;
        const at = cleaned.findIndex((b) => b.id === anchorId);
        return at >= 0 ? [...cleaned.slice(0, at + 1), block, ...cleaned.slice(at + 1)] : [...cleaned, block];
      });
      setSelected(block.id);
      if (write) setEditingId(block.id);
      setAdding(false);
      setAddView("tiles");
    },
    [adding, selected, updateBlocks],
  );

  const removePart = useCallback(
    (id: string) => {
      if (docRef.current.blocks.length <= 1) return;
      updateBlocks((list) => list.filter((b) => b.id !== id));
      if (selected === id) setSelected(null);
      if (editingId === id) setEditingId(null);
    },
    [selected, editingId, updateBlocks],
  );

  const handleRemoveEmpty = useCallback(
    (id: string): boolean => {
      const list = docRef.current.blocks;
      if (list.length <= 1) return false;
      const removedIndex = list.findIndex((b) => b.id === id);
      if (removedIndex < 0) return false;
      const removedBlock = list[removedIndex]!;
      const previousTextId = adjacentTextBlockId(list, id, -1);
      updateBlocks((blocks) => blocks.filter((b) => b.id !== id));
      if (editingId === id) setEditingId(null);
      if (previousTextId) requestFocus(previousTextId, "end");
      else if (selected === id) setSelected(null);
      const message = e("removed", { label: blog("paragraph") });
      setAnnouncement((current) => current === message ? `${message}\u00A0` : message);
      notify.success(message, {
        action: {
          label: e("undo"),
          onClick: () => {
            updateBlocks((blocks) => {
              if (blocks.some((b) => b.id === removedBlock.id)) return blocks;
              const at = Math.min(removedIndex, blocks.length);
              return [...blocks.slice(0, at), removedBlock, ...blocks.slice(at)];
            });
            requestFocus(removedBlock.id, "start");
          },
        },
      });
      return true;
    },
    [blog, e, editingId, requestFocus, selected, updateBlocks],
  );

  const handleArrowEdge = useCallback(
    (id: string, direction: -1 | 1): boolean => {
      const nextTextId = adjacentTextBlockId(docRef.current.blocks, id, direction);
      if (!nextTextId) return false;
      requestFocus(nextTextId, direction === -1 ? "end" : "start");
      return true;
    },
    [requestFocus],
  );

  const handleSlashInsert = useCallback((blockId: string, paragraphIndex: number) => {
    if (disabled) return;
    slashTargetRef.current = { blockId, paragraphIndex };
    setSelected(blockId);
    setAdding(true);
  }, [disabled]);

  const movePart = useCallback(
    (id: string, by: number) => {
      updateBlocks((list) => {
        const from = list.findIndex((b) => b.id === id);
        return from < 0 ? list : moveBlock(list, from, from + by);
      });
    },
    [updateBlocks],
  );

  const copyPart = useCallback(
    (id: string) => {
      const cloneId = newId();
      updateBlocks((list) => list.flatMap((b) => (b.id === id ? [b, { ...structuredClone(b), id: cloneId }] : [b])));
      setSelected(cloneId);
    },
    [updateBlocks],
  );

  const reorder = useCallback(
    (from: number, to: number) => {
      updateBlocks((list) => moveBlock(list, from, to));
    },
    [updateBlocks],
  );

  return (
    <div className="min-w-0 space-y-3" data-article-blocks-editor="">
      <EmailCanvas
        mode="article"
        tenantId={tenantId}
        doc={doc}
        firstName=""
        ministryName={ministryName}
        selected={selected}
        onSelect={setSelected}
        onPatch={patchPart}
        onRemove={removePart}
        onMove={movePart}
        onCopy={copyPart}
        onAdd={() => { slashTargetRef.current = null; setAdding(true); }}
        onOpenPart={(id) => setEditingId(id)}
        onPicture={(id) => {
          if (id === COVER) {
            if (showCover) setCoverOpen(true);
            return;
          }
          setEditingId(id);
        }}
        onReorder={reorder}
        onRemoveEmpty={handleRemoveEmpty}
        onArrowEdge={handleArrowEdge}
        onSlashInsert={handleSlashInsert}
        focusRequest={focusRequest}
        onFocusRequestHandled={handleFocusRequestHandled}
        disabled={disabled}
        grip={!phone}
        showCover={showCover}
        toolsHidden={adding || coverOpen || editingBlock !== null}
      />
      {!disabled && (
        <Button type="button" variant="outline" className="min-h-11 w-full rounded-full" onClick={() => { slashTargetRef.current = null; setAdding(true); }} data-article-add-block="">
          <Plus aria-hidden="true" />
          {r("add")}
        </Button>
      )}
      {showCover && (
        <PhoneSheet open={coverOpen} onOpenChange={setCoverOpen}>
          <PhoneSheetContent fit title={e("coverTitle")} closeLabel={app("phoneBack")} className="overflow-y-auto" data-article-cover-drawer="">
            <ImagePicker tenantId={tenantId} id="article-cover" label={e("coverTitle")} fileId={doc.cover?.fileId} url={doc.cover?.imageUrl ?? ""} alt={doc.cover?.alt ?? ""} decorative={doc.cover?.decorative} requireAlt={false} onChange={changeCover} />
          </PhoneSheetContent>
        </PhoneSheet>
      )}
      <PhoneSheet open={adding} onOpenChange={(open) => { if (!open) { slashTargetRef.current = null; setAdding(false); setAddView("tiles"); } }}>
        <PhoneSheetContent
          fit
          title={r("addBlock")}
          closeLabel={app("phoneBack")}
          className="overflow-y-auto"
          data-article-add-drawer=""
          onCloseAutoFocus={(event) => {
            if (focusInsertedRef.current) {
              focusInsertedRef.current = false;
              event.preventDefault();
            }
          }}
        >
          <div className="flex flex-col gap-4">
            {addView === "tiles" && (
              <section aria-label={blog("docBlocks")} data-article-doc-presets="">
                <h3 className="mb-2 px-1 text-[15px] font-semibold">{blog("docBlocks")}</h3>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {docPresets.map(({ id, labelKey, Icon, doc: starter }) => {
                    const label = labelKey === "text" ? blog("paragraph") : rt(labelKey);
                    return (
                      <li key={id}>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 w-full justify-start gap-2 rounded-xl"
                          data-add-doc={id}
                          onClick={() => {
                            focusInsertedRef.current = true;
                            const blockId = newId();
                            addPart({ id: blockId, type: "text", doc: structuredClone(starter) });
                            requestFocus(blockId, "start");
                          }}
                        >
                          <Icon aria-hidden="true" className="size-4 shrink-0" />
                          <span className="truncate">{label}</span>
                        </Button>
                      </li>
                    );
                  })}
                  {onAddAlbum && (
                    <li>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full justify-start gap-2 rounded-xl"
                        data-add-album=""
                        onClick={() => {
                          const slashTarget = slashTargetRef.current;
                          slashTargetRef.current = null;
                          if (slashTarget) {
                            updateBlocks((list) =>
                              list.map((b) =>
                                b.id === slashTarget.blockId && b.type === "text"
                                  ? { ...b, doc: stripBareSlashAt(b.doc, slashTarget.paragraphIndex) }
                                  : b,
                              ),
                            );
                          }
                          setAdding(false);
                          setAddView("tiles");
                          requestAnimationFrame(onAddAlbum);
                        }}
                      >
                        <Images aria-hidden="true" className="size-4 shrink-0" />
                        <span className="truncate">{blog("album.addAlbum")}</span>
                      </Button>
                    </li>
                  )}
                </ul>
              </section>
            )}
            <AddParts view={addView} onView={setAddView} origin={origin} tenantId={tenantId} copy={copy} ministryName={ministryName} onAdd={addPart} />
          </div>
        </PhoneSheetContent>
      </PhoneSheet>
      <PhoneSheet open={editingBlock !== null} onOpenChange={(open) => { if (!open) { setEditingId(null); setRowBack(null); } }}>
        {editingBlock && (
          <PhoneSheetContent fit title={rowBack ? r("rowTitle") : types(editingBlock.type)} closeLabel={app("phoneBack")} back={rowBack ? { label: r("allRows"), onBack: rowBack.back } : undefined} className="overflow-y-auto" data-article-part-drawer="">
            <BlockSettings
              key={editingBlock.id}
              bare
              origin={origin}
              ministryName={ministryName}
              block={editingBlock}
              onChange={(patch) => patchPart(editingBlock.id, patch)}
              tenantId={tenantId}
              suggestions={suggestions}
              onRowOpen={(back) => setRowBack(back ? { back } : null)}
            />
          </PhoneSheetContent>
        )}
      </PhoneSheet>
      <div role="status" aria-live="polite" className="sr-only">{announcement}</div>
    </div>
  );
}
