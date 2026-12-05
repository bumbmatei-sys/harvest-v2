/** Derived from Shadcn UI Kit item dashboard-modal3 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Check, MessagesSquare } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

export type PickerCommunity = { id: string; name: string; members: number | null | undefined };

/**
 * The kit's contact picker (a search field over a list whose rows carry a check mark when chosen), here for the communities whose members get one-click access.
 * Picking a row switches that community on or off straight away (the owner's call, as the shelf switches did); the caller reports a failed change. The member
 * figure shows only from 5 members (the small-group rule is applied by the server: `null` arrives as "no figure").
 */
export function CommunityPicker({ communities, linked, busy, disabled, onToggle }: { communities: readonly PickerCommunity[]; linked: ReadonlySet<string>; busy: string | null; disabled: boolean;
  onToggle: (community: PickerCommunity, on: boolean) => void }) {
  const t = useTranslations("Catalog.editor.access");
  return <Command className="h-auto rounded-lg border" data-community-picker="">
    <CommandInput placeholder={t("find")} aria-label={t("find")} className="max-lg:min-h-11" />
    <CommandList className="max-h-64">
      <CommandEmpty>{t("noMatch")}</CommandEmpty>
      <CommandGroup>
        {communities.map((community) => {
          const on = linked.has(community.id);
          return <CommandItem key={community.id} value={community.name} data-checked={on} disabled={disabled || busy === community.id} className="min-h-11 lg:min-h-9"
            aria-checked={on} onSelect={() => onToggle(community, !on)}>
            <Avatar aria-hidden="true"><AvatarFallback><MessagesSquare className="size-4" /></AvatarFallback></Avatar>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium break-words">{community.name}</span>
              {typeof community.members === "number" && <span className="text-xs text-muted-foreground">{t("members", { count: community.members })}</span>}
            </span>
            <Check aria-hidden="true" className={cn("size-4 text-foreground", !on && "invisible")} />
            <span className="sr-only">{on ? t("shown") : t("notShown")}</span>
          </CommandItem>;
        })}
      </CommandGroup>
    </CommandList>
  </Command>;
}
