"use client";
/** Writing block editor: directly reuses the stabilized Newsletter EmailCanvas, BlockSettings, ImagePicker, and AddParts
 *  without duplicating any block schema, picker, settings form, or editing engine (Point 40). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { COVER, EmailCanvas } from "@/components/newsletter/editor/canvas";
import { BlockSettings } from "@/components/newsletter/block-settings";
import { ImagePicker } from "@/components/newsletter/image-picker";
import { AddParts, type AddView } from "@/components/newsletter/editor/add-drawer";
import { moveBlock, newId, type EmailBlock, type EmailDocument } from "@/lib/email/blocks";

const copyKeys = [
  "linkOne", "linkTwo", "before", "after", "courseBadge", "courseButton", "ebookBadge", "ebookButton",
  "communityBadge", "communityButton", "readingsHeading", "readingsButton", "comingButton", "saveDateButton",
  "placeButton", "declineButton", "liveBadge", "liveButton", "serveHeading", "serveButton", "questionButton",
] as const;

export function ArticleBlocksEditor({
  origin,
  tenantId,
  ministryName,
  doc,
  onChange,
  disabled = false,
  suggestions = false,
  showCover = true,
}: {
  origin: string;
  tenantId: string;
  ministryName: string;
  doc: EmailDocument;
  onChange: (next: EmailDocument) => void;
  disabled?: boolean;
  suggestions?: boolean;
  showCover?: boolean;
}) {
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const d = useTranslations("NewsletterCampaigns.defaults");
  const e = useTranslations("NewsletterCampaigns.editor");
  const r = useTranslations("NewsletterCampaigns.one");
  const types = useTranslations("NewsletterCampaigns.blocks");
  const app = useTranslations("ComponentsAppShell");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addView, setAddView] = useState<AddView>("tiles");
  const [rowBack, setRowBack] = useState<{ back: () => void } | null>(null);

  const docRef = useRef(doc);
  useEffect(() => { docRef.current = doc; }, [doc]);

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
    (block: EmailBlock) => {
      updateBlocks((list) => {
        const at = list.findIndex((b) => b.id === selected);
        return at >= 0 ? [...list.slice(0, at + 1), block, ...list.slice(at + 1)] : [...list, block];
      });
      setSelected(block.id);
      setAdding(false);
      setAddView("tiles");
    },
    [selected, updateBlocks],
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
        onAdd={() => setAdding(true)}
        onOpenPart={(id) => setEditingId(id)}
        onPicture={(id) => {
          if (id === COVER) {
            if (showCover) setCoverOpen(true);
            return;
          }
          setEditingId(id);
        }}
        onReorder={reorder}
        disabled={disabled}
        grip={!phone}
        showCover={showCover}
        toolsHidden={adding || coverOpen || editingBlock !== null}
      />
      {!disabled && (
        <Button type="button" variant="outline" className="min-h-11 w-full rounded-full" onClick={() => setAdding(true)} data-article-add-block="">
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
      <PhoneSheet open={adding} onOpenChange={(open) => { if (!open) { setAdding(false); setAddView("tiles"); } }}>
        <PhoneSheetContent fit title={r("addBlock")} closeLabel={app("phoneBack")} className="overflow-y-auto" data-article-add-drawer="">
          <AddParts view={addView} onView={setAddView} origin={origin} tenantId={tenantId} copy={copy} ministryName={ministryName} onAdd={addPart} />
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
    </div>
  );
}
