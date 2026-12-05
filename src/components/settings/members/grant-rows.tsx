/** Derived from Shadcn UI Kit item list-block3 (premium), registry retrieved 2026-11-27, approved 2026-11-27 and again on the 5 Dec 2026 ministry administration list: a divided ItemGroup of rows with an icon tile, a title and a control at the row end, under a count line. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { BookUser, Briefcase, Flag, Globe, HandCoins, ListTodo, MessagesSquare, Newspaper, Package, QrCode, Settings, Share2, UserCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AccessArea, AccessGrants } from "@/lib/access-areas";
import { areaRows, setGrant, type GrantChoice } from "@/lib/member-access-ui";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const icons: Record<AccessArea, LucideIcon> = {
  crm: BookUser, giving: HandCoins, campaigns: Flag, communities: MessagesSquare, catalog: Package, social: Share2, newsletter: Newspaper,
  website: Globe, office: Briefcase, tasks: ListTodo, connect: QrCode, settings: Settings, volunteers: UserCheck,
};
const choices: GrantChoice[] = ["none", "view", "manage"];

/** What a collaborator can open, one row per area: None, View or Manage. Used by Invite and by the member sheet. */
export function GrantRows({ grants, onChange, disabled = false }: { grants: AccessGrants; onChange: (grants: AccessGrants) => void; disabled?: boolean }) {
  const t = useTranslations("MembersSettings");
  const rows = areaRows(), on = rows.filter(({ area }) => grants[area]).length;
  return <div className="space-y-2" data-grant-rows="">
    <p className="text-xs text-muted-foreground">{t("grants.summary", { on, count: rows.length })}</p>
    <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
      {rows.map(({ area, parent }) => {
        const Icon = icons[area];
        return <Item key={area} role="listitem" size="sm" variant="outline" className={cn("rounded-none border-x-0 border-t-0 px-0 last:border-b-0 max-sm:flex-wrap", parent && "ps-6")} data-grant-area={area}>
          <ItemMedia className="size-8 rounded-md border bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden="true" /></ItemMedia>
          <ItemContent className="min-w-0 gap-0.5"><ItemTitle id={`grant-${area}`}>{t(`areas.${area}`)}</ItemTitle></ItemContent>
          <ItemActions>
            <ToggleGroup type="single" variant="filled" size="sm" value={grants[area] ?? "none"} disabled={disabled} aria-labelledby={`grant-${area}`}
              onValueChange={(value) => { if (value) onChange(setGrant(grants, area, value as GrantChoice)); }}>
              {choices.map((choice) => <ToggleGroupItem key={choice} value={choice} className="px-2.5 max-lg:min-h-11">{t(`grants.${choice}`)}</ToggleGroupItem>)}
            </ToggleGroup>
          </ItemActions>
        </Item>;
      })}
    </ItemGroup>
  </div>;
}
