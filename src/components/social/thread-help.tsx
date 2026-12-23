/** Harvest-owned help under the post text, for both composers: the strictest network the text is over on, "Split into a thread" shown before it is applied (with Undo), and what a network without threads receives. Installed Button and ToggleGroup, and the shared phone sheet (a centred dialog on a computer); no kit code. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Sheet } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { hasOwnText } from "@/lib/social/phone-composer";
import type { ComposerState } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { supportsThread, type SocialPlatform } from "@/lib/social/platforms";
import { applyThread, chooseWhole, cutsLink, getsWhole, splitIntoThread, strictestOver, undoSplit, wholeFor } from "@/lib/social/thread-split";

export function ThreadHelp({ state, platforms, onChange, onOpenNetwork }: {
  state: ComposerState; platforms: readonly SocialPlatform[]; onChange: (next: ComposerState) => void; /** Opens that network's own version. */ onOpenNetwork?: (platform: SocialPlatform) => void;
}) {
  const t = useTranslations("SocialPublish.thread"), phone = useTranslations("SocialPublish.phone");
  const [preview, setPreview] = useState<string[] | null>(null), [undo, setUndo] = useState<{ before: ComposerState; count: number } | null>(null), [tooMany, setTooMany] = useState(false);
  const unique = [...new Set(platforms)], over = strictestOver(state, unique), post = state.type === "post";
  const splittable = post && over !== null && supportsThread(over.platform) && !hasOwnText(state, over.platform) && state.thread.length === 0;
  // A network with its own text gets that text, so there is nothing to choose for it.
  const without = post && state.thread.length > 0 ? unique.filter((platform) => !supportsThread(platform) && !hasOwnText(state, platform)) : [];
  function split() {
    const parts = splitIntoThread(state.content, unique);
    setTooMany(parts === null);
    if (parts) setPreview(parts);
  }
  return <div className="space-y-2 empty:hidden" data-testid="thread-help">
    {over && <div className="flex flex-wrap items-center justify-between gap-2" data-testid="over-line">
      <p role="status" className="text-sm font-medium text-destructive">{t("tooLong", { platform: platformLabels[over.platform], over: over.over })}</p>
      <div className="flex flex-wrap gap-2">
        {splittable && <Button type="button" variant="secondary" size="responsive" className="rounded-full" onClick={split}>{t("split")}</Button>}
        {onOpenNetwork && <Button type="button" variant="ghost" size="responsive" onClick={() => onOpenNetwork(over.platform)}>{t("open", { platform: platformLabels[over.platform] })}</Button>}
      </div>
    </div>}
    {tooMany && <p role="status" className="text-sm text-destructive">{t("cannotSplit")}</p>}
    {undo && state.thread.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2" data-testid="split-undo">
      <p className="text-sm text-muted-foreground">{t("splitDone", { count: undo.count })}</p>
      <Button type="button" variant="ghost" size="responsive" onClick={() => { onChange(undoSplit(state, undo.before)); setUndo(null); }}>{t("undo")}</Button></div>}
    {without.map((platform) => { const whole = wholeFor(state, platform), everything = getsWhole(state, platform), label = platformLabels[platform];
      return <div key={platform} className="space-y-1 rounded-xl bg-muted/50 px-3 py-2" data-testid="no-threads" data-platform={platform}>
        <p className="text-sm">{t("noThreads", { platform: label })}</p>
        <ToggleGroup type="single" variant="outline" value={everything ? "whole" : "first"} aria-label={t("choice", { platform: label })} className="flex-wrap"
          onValueChange={(value) => { if (value) onChange(chooseWhole(state, platform, value === "whole")); }}>
          {(["first", "whole"] as const).map((value) => <ToggleGroupItem key={value} value={value} disabled={value === "whole" && whole === null && !everything} className="min-h-11 flex-none px-3">{t(value === "first" ? "firstOnly" : "everything")}</ToggleGroupItem>)}
        </ToggleGroup>
        {state.thread.some((part) => part.media?.length) && <p className="text-xs text-muted-foreground" data-testid="no-threads-pictures">{t("picturesLeftOut", { platform: label })}</p>}
        {whole === null && <p className="text-xs text-muted-foreground">{t("tooLongWhole", { platform: label })}</p>}
      </div>; })}
    <Sheet open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <PhoneSheetContent title={t("splitTitle", { count: preview?.length ?? 0 })} closeLabel={phone("close")} className="overflow-y-auto" data-testid="split-preview">
        {preview && cutsLink(state.content, unique) && <p role="status" className="pb-2 text-sm text-muted-foreground" data-testid="split-cuts-link">{t("cutsLink")}</p>}
        <ol className="m-0 list-none space-y-2 p-0">{preview?.map((part, index) => <li key={index} className="rounded-2xl bg-muted px-3 py-2">
          <p className="text-xs text-muted-foreground">{t("part", { index: index + 1, total: preview.length })}</p><p className="whitespace-pre-wrap break-words text-sm">{part}</p></li>)}</ol>
        <div className="sticky bottom-[calc(-24px-env(safe-area-inset-bottom))] -mx-4 flex flex-col gap-1 bg-[var(--hv-sheet)] px-4 pt-3 pb-1 lg:bottom-[-1.25rem] lg:-mx-5 lg:px-5">
          <Button type="button" size="lg" className="h-12 w-full rounded-full" onClick={() => { if (preview) { setUndo({ before: state, count: preview.length }); onChange(applyThread(state, preview)); setPreview(null); } }}>{t("apply")}</Button>
          <Button type="button" variant="ghost" size="responsive" className="rounded-full" onClick={() => setPreview(null)}>{t("cancel")}</Button></div>
      </PhoneSheetContent>
    </Sheet>
  </div>;
}
