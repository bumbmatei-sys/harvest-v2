/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { Check, ChevronRight, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SettingsLink } from "@/components/settings/settings-link";
import { PlatformLogo } from "@/components/social/platform-logo";
import type { ConnectionView } from "@/lib/social/api";
import type { ComposerState } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { cn } from "@/lib/utils";

/**
 * "Select accounts" (prototype accounts sheet, Eden 15 rows): the post type (the desktop's Post, Article, Story toggle with its notes), then one card of
 * account rows with a round check, the reason an account cannot take this post, "Connect another account", and Done.
 */
export function PhoneAccountSheet({ open, onOpenChange, tenantId, connections, selected, onToggle, type, onType, typeSupported, reasonFor }: {
  open: boolean; onOpenChange: (open: boolean) => void; tenantId: string; connections: readonly ConnectionView[]; selected: readonly string[]; onToggle: (id: string) => void;
  type: ComposerState["type"]; onType: (type: ComposerState["type"]) => void; typeSupported: (type: ComposerState["type"]) => boolean; reasonFor: (connection: ConnectionView) => string | undefined;
}) {
  const t = useTranslations("SocialPublish.phone"), composer = useTranslations("SocialPublish.composer");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent fit side="bottom" className="rounded-t-[25px]" data-testid="phone-account-sheet">
        <SheetHeader>
          <SheetTitle className="text-[17px]">{t("accountSheet")}</SheetTitle>
          <SheetDescription>{t("accountSheetNote")}</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4">
          <div className="space-y-1">
            <ToggleGroup type="single" variant="outline" value={type} aria-label={composer("postType")} onValueChange={(value) => { if (value) onType(value as ComposerState["type"]); }}>
              <ToggleGroupItem value="post" className="px-4">{composer("types.post")}</ToggleGroupItem>
              <ToggleGroupItem value="article" disabled className="px-4">{composer("types.article")}</ToggleGroupItem>
              <ToggleGroupItem value="story" disabled={!typeSupported("story")} className="px-4">{composer("types.story")}</ToggleGroupItem>
            </ToggleGroup>
            <p className="text-xs text-muted-foreground" data-testid="phone-type-note">{composer("articleNote")}{!typeSupported("story") && ` ${composer("storyNote")}`}</p>
          </div>
          <ul className="m-0 list-none divide-y overflow-hidden rounded-2xl border p-0" aria-label={composer("postTo")}>
            {connections.map((connection) => {
              const on = selected.includes(connection.id), reason = reasonFor(connection);
              return <li key={connection.id}>
                <button type="button" role="checkbox" aria-checked={on} aria-disabled={reason ? true : undefined} data-testid="phone-account-row" data-platform={connection.platform}
                  onClick={() => { if (!reason) onToggle(connection.id); }}
                  className={cn("flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50", reason && "opacity-60")}>
                  <PlatformLogo colored platform={connection.platform} className="size-5 shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-base">{platformLabels[connection.platform]}</span>
                    <span className="block truncate text-sm text-muted-foreground">{reason ?? connection.displayName ?? platformLabels[connection.platform]}</span></span>
                  <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-foreground bg-foreground text-background" : "border-muted-foreground/50")}>{on && <Check className="size-4" />}</span>
                </button>
              </li>;
            })}
            <li><SettingsLink section="connections" data-testid="connect-account" href={`/workspaces/${tenantId}/social/accounts`} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
              <Plus className="size-5 shrink-0" aria-hidden="true" /><span className="flex-1">{composer("connectAnother")}</span><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </SettingsLink></li>
          </ul>
        </div>
        <div className="border-t p-4">
          <Button type="button" size="responsive" className="w-full rounded-full" onClick={() => onOpenChange(false)}>{t("done")}</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
