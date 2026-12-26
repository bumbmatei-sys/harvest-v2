"use client";
import { CountLine } from "@/components/social/count-line";
import { nearLimit } from "@/lib/social/counts";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ConnectionView, DestinationPreview } from "@/lib/social/api";
import { hasOwnMedia, hasOwnText } from "@/lib/social/phone-composer";
import { partAttachments, rootAttachments, type Attachment, destinationMedia, destinationText, destinationThread, ringFor, type ComposerState } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { MediaThumb } from "@/components/social/media-card";
import { PlatformLogo } from "@/components/social/platform-logo";
import { useReason } from "@/components/social/use-reason";
import { StatusBadge } from "@/components/status-badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { firstCharacter } from "@/lib/initials";

/** The right column's preview: a tab per selected account (and All), the post as it will be sent with that account's counter, and the server's errors and warnings. */
export function ComposerPreview({ state, connections, previews, picked: chosen, onPick, ministryName = null, bare = false }: {
  ministryName?: string | null; /** On its own screen it needs no card around the post's card. */ bare?: boolean; state: ComposerState; connections: readonly ConnectionView[]; previews: readonly DestinationPreview[];
  /** The open tab, when the composer also shows that network's version. */ picked?: string; onPick?: (id: string) => void }) {
  const t = useTranslations("SocialPublish.preview"), threadText = useTranslations("SocialPublish.thread"), reason = useReason(), [own, setOwn] = useState("all");
  const picked = chosen ?? own, setPicked = onPick ?? setOwn;
  const selected = connections.filter((connection) => state.connectionIds.includes(connection.id));
  const current = selected.find((connection) => connection.id === picked) ?? null, platform = (current ?? selected[0])?.platform ?? null;
  const preview = current ? previews.find((item) => item.account.id === current.id) : undefined;
  const text = platform ? destinationText(state, platform) : state.content, media = platform ? destinationMedia(state, platform) : rootAttachments(state).filter((item) => item.phase === "ready");
  const count = platform ? ringFor(state, platform) : null, author = (current ?? selected[0])?.displayName ?? ministryName ?? t("you");
  return <section className={bare ? "space-y-3" : "space-y-3 rounded-[20px] border border-border/60 bg-card p-4 shadow-soft"} data-testid="composer-preview" aria-label={t("title")}>
    {selected.length > 0 && <ToggleGroup type="single" value={current ? current.id : "all"} onValueChange={(value) => { if (value) setPicked(value); }} aria-label={t("tabs")} className="w-full justify-start">
      <ToggleGroupItem value="all" className="min-h-11 flex-none px-3 lg:min-h-8">{t("all")}</ToggleGroupItem>
      {selected.map((connection) => <ToggleGroupItem key={connection.id} value={connection.id} aria-label={platformLabels[connection.platform]} className="min-h-11 min-w-11 flex-none px-3 lg:min-h-8 lg:min-w-8">
        <PlatformLogo colored platform={connection.platform} className="size-4" />{(hasOwnText(state, connection.platform) || hasOwnMedia(state, connection.platform)) && <span aria-hidden="true" className="ml-1 size-1.5 rounded-full bg-primary" data-testid="own-version-dot" />}</ToggleGroupItem>)}
    </ToggleGroup>}
    <div className="flex items-center justify-between text-xs text-muted-foreground">
      <span>{current ? t("previewOn", { platform: platformLabels[current.platform] }) : t("main")}</span>
      {count && nearLimit(count) && <CountLine count={count} testId="preview-count" />}
    </div>
    <article className={bare ? "space-y-3 rounded-2xl border bg-card p-3" : "space-y-3 rounded-2xl border border-border/60 p-3"}>
      <header className="flex items-center gap-2"><span className="inline-flex size-8 items-center justify-center rounded-full bg-muted text-xs font-semibold" aria-hidden="true">{firstCharacter(author).toUpperCase()}</span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{author}</p>{platform && <PlatformLogo colored platform={platform} className="size-4 text-muted-foreground" />}</header>
      {platform && state.type === "post" && destinationThread(state, platform).length > 0 && <p className="text-xs text-muted-foreground" data-testid="preview-first-part">{threadText("part", { index: 1, total: destinationThread(state, platform).length + 1 })}</p>}
      {text ? <p className="whitespace-pre-wrap break-words text-sm" data-testid="preview-text">{text}</p> : <p className="text-sm text-muted-foreground" data-testid="preview-empty">{t("noText")}</p>}
      {platform && state.type === "post" && destinationThread(state, platform).map((part, index, all) => <div key={part.key} className="border-t pt-2" data-testid="preview-part">
        <p className="text-xs text-muted-foreground">{threadText("part", { index: index + 2, total: all.length + 1 })}</p><p className="whitespace-pre-wrap break-words text-sm">{part.text}</p><Pictures items={partAttachments(state, part).filter((item) => item.phase === "ready")} /></div>)}
      <Pictures items={media} />
      {preview && <div className="space-y-1">
        {preview.errors.filter((code) => !code.startsWith("MEDIA_")).map((code) => <p key={code} className="text-xs font-medium text-destructive" role="status">{reason(code)}</p>)}
        {preview.warnings.filter((code) => code !== "CHARACTER_COUNT_ESTIMATE").map((code) => <p key={code} className="text-xs text-muted-foreground">{reason(code)}</p>)}
        {preview.errors.length === 0 && <StatusBadge tone="success" label={t("ready")} dot />}
      </div>}
    </article>
  </section>;
}

function Pictures({ items }: { items: readonly Attachment[] }) {
  if (!items.length) return null;
  return <ul className="m-0 mt-1 grid list-none grid-cols-3 gap-1 p-0">{items.map((item) => <li key={item.key} className="relative aspect-square overflow-hidden rounded-md bg-muted">
    <MediaThumb item={item} alt={item.altText} />
  </li>)}</ul>;
}
