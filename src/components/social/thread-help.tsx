/** Harvest-owned help under the post text, for both composers: the strictest network the text is over on, "Split into a thread" shown before it is applied (with Undo), and what a network without threads receives. Installed Button, Dialog and RadioGroup; no kit code. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { hasOwnText, resetToShared } from "@/lib/social/phone-composer";
import type { ComposerState } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { supportsThread, type SocialPlatform } from "@/lib/social/platforms";
import { applyThread, getsWhole, splitIntoThread, strictestOver, wholeFor } from "@/lib/social/thread-split";

export function ThreadHelp({ state, platforms, onChange, onOpenNetwork }: {
  state: ComposerState; platforms: readonly SocialPlatform[]; onChange: (next: ComposerState) => void; /** Opens that network's own version. */ onOpenNetwork?: (platform: SocialPlatform) => void;
}) {
  const t = useTranslations("SocialPublish.thread");
  const [preview, setPreview] = useState<string[] | null>(null), [undo, setUndo] = useState<{ before: ComposerState; count: number } | null>(null), [tooMany, setTooMany] = useState(false);
  const unique = [...new Set(platforms)], over = strictestOver(state, unique), post = state.type === "post";
  const splittable = post && over !== null && supportsThread(over.platform) && !hasOwnText(state, over.platform) && state.thread.length === 0;
  const without = post && state.thread.length > 0 ? unique.filter((platform) => !supportsThread(platform)) : [];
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
      <Button type="button" variant="ghost" size="responsive" onClick={() => { onChange(undo.before); setUndo(null); }}>{t("undo")}</Button></div>}
    {without.map((platform) => { const whole = wholeFor(state, platform), everything = getsWhole(state, platform), label = platformLabels[platform];
      return <div key={platform} className="space-y-1 rounded-xl bg-muted/50 px-3 py-2" data-testid="no-threads" data-platform={platform}>
        <p className="text-sm">{t("noThreads", { platform: label })}</p>
        <RadioGroup value={everything ? "whole" : "first"} aria-label={t("choice", { platform: label })} className="gap-0"
          onValueChange={(value) => { const base = resetToShared(state, platform); if (value === "first" || whole === null) { onChange(base); return; }
            const own = base.destinations[platform]!; onChange({ ...base, destinations: { ...base.destinations, [platform]: { ...own, custom: true, content: whole, thread: [] } } }); }}>
          {(["first", "whole"] as const).map((value) => <Label key={value} className="flex min-h-11 items-center gap-2 font-normal"><RadioGroupItem value={value} disabled={value === "whole" && whole === null} />{t(value === "first" ? "firstOnly" : "everything")}</Label>)}
        </RadioGroup>
        {whole === null && <p className="text-xs text-muted-foreground">{t("tooLongWhole", { platform: label })}</p>}
      </div>; })}
    <Dialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto" data-testid="split-preview">
        <DialogHeader><DialogTitle>{t("splitTitle", { count: preview?.length ?? 0 })}</DialogTitle><DialogDescription className="sr-only">{t("split")}</DialogDescription></DialogHeader>
        <ol className="m-0 list-none space-y-2 p-0">{preview?.map((part, index) => <li key={index} className="rounded-xl border p-3">
          <p className="text-xs text-muted-foreground">{t("part", { index: index + 1, total: preview.length })}</p><p className="whitespace-pre-wrap break-words text-sm">{part}</p></li>)}</ol>
        <DialogFooter className="gap-2 sm:gap-2"><Button type="button" variant="outline" size="responsive" onClick={() => setPreview(null)}>{t("cancel")}</Button>
          <Button type="button" size="responsive" onClick={() => { if (preview) { setUndo({ before: state, count: preview.length }); onChange(applyThread(state, preview)); setPreview(null); } }}>{t("apply")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
