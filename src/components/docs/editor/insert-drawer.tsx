/** Derived from Shadcn UI Kit item command1 (premium), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Camera, File, Film, Image as ImageIcon, Images } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { PhoneDrawer } from "@/components/phone-drawer";
import { phoneInsertGroups, slashItem, type InsertMediaKind, type SlashItem } from "@/components/docs/editor/slash-items";
import { slashLabel } from "@/components/docs/editor/slash-command";

const mediaIcon = { file: File, camera: Camera, picture: ImageIcon, album: Images, video: Film } as const;

/**
 * The phone insert menu in a bottom drawer: the kit's Command (search field, empty line, groups of icon items) with the founder's groups
 * (Attachments, Text, Lists, Rich blocks, Media). Opened by the keyboard toolbar's + and by "/" on a phone. Items come from the slash menu's data;
 * an attachment or media kind the hosting editor cannot insert yet stays listed, disabled, as Coming soon.
 */
export function InsertDrawer({ open, onOpenChange, onPick, onMedia, exclude = [], noMedia = false }: {
  open: boolean; onOpenChange: (open: boolean) => void; onPick: (item: SlashItem) => void;
  onMedia: Partial<Record<InsertMediaKind, () => void>>; exclude?: readonly string[]; /** Leave the attachment and media rows out altogether. */ noMedia?: boolean;
}) {
  const t = useTranslations("Docs");
  return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={t("insertMenu.title")} expandable data-docs-insert-drawer="" onCloseAutoFocus={(e) => e.preventDefault()}>
    <Command className="bg-transparent **:data-[slot=command-input-wrapper]:h-11 **:data-[slot=input-group]:border-border **:data-[slot=input-group]:bg-background">
      <CommandInput placeholder={t("insertMenu.search")} aria-label={t("insertMenu.search")} />
      <CommandList className="max-h-none px-1 pb-3">
        <CommandEmpty>{t("slashNone")}</CommandEmpty>
        {phoneInsertGroups.map((group) => {
          const rows = group.entries.filter((e) => "slash" in e ? !exclude.includes(e.slash) && slashItem(e.slash) : e.media === "album" ? !noMedia && Boolean(onMedia.album) : !noMedia);
          if (!rows.length) return null;
          return <CommandGroup key={group.id} heading={t(`insertMenu.groups.${group.id}`)}>
            {rows.map((entry) => {
              if ("slash" in entry) {
                const item = slashItem(entry.slash)!;
                return <CommandItem key={`${group.id}-${item.id}`} value={`${group.id} ${slashLabel(t, item)} ${item.keywords}`} className="min-h-11 gap-3" onSelect={() => { onPick(item); onOpenChange(false); }} data-insert-item={item.id}>
                  <item.icon aria-hidden="true" /><span>{slashLabel(t, item)}</span></CommandItem>;
              }
              const run = onMedia[entry.media], Icon = mediaIcon[entry.media];
              return <CommandItem key={`${group.id}-${entry.media}`} value={`${group.id} ${t(`insertMenu.media.${entry.media}`)}`} className="min-h-11 gap-3" disabled={!run}
                onSelect={() => { if (!run) return; onOpenChange(false); requestAnimationFrame(run); }} data-insert-item={entry.media}>
                <Icon aria-hidden="true" /><span>{t(`insertMenu.media.${entry.media}`)}</span>{!run && <Badge variant="outline" className="ms-auto">{t("comingSoon")}</Badge>}</CommandItem>;
            })}
          </CommandGroup>;
        })}
      </CommandList>
    </Command>
  </PhoneDrawer>;
}
