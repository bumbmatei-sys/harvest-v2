/** Harvest-owned control, no kit code: the shared DropdownMenu with a radio group (as the row role select of dashboard-modal4, approved 2026-11-16). Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { ChevronDown, Globe, Lock, Users } from "lucide-react";
import { visibilities, type Visibility } from "@/lib/ministry-page";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const visibilityIcon = { public: Globe, members: Users, staff: Lock } as const;

/** Who sees one field of the ministry page: a compact icon-and-word button that opens Public, Members, Staff. `publicLocked` keeps Public off (admins and a contact email or phone). */
export function VisibilityMenu({ value, onChange, field, publicLocked = false }: { value: Visibility; onChange: (next: Visibility) => void; field: string; publicLocked?: boolean }) {
  const t = useTranslations("MinistryPage.visibility"), Icon = visibilityIcon[value];
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground max-lg:min-h-11" aria-label={t("label", { field, value: t(value) })} data-visibility={value}>
        <Icon aria-hidden="true" className="size-3.5" />{t(value)}<ChevronDown aria-hidden="true" className="size-3" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-44">
      <VisibilityOptions value={value} onChange={onChange} publicLocked={publicLocked} />
    </DropdownMenuContent>
  </DropdownMenu>;
}

/** The Public, Members, Staff radio items, for this menu and for other menus that also set who sees a field (the logo and cover menus). */
export function VisibilityOptions({ value, onChange, publicLocked = false }: { value: Visibility; onChange: (next: Visibility) => void; publicLocked?: boolean }) {
  const t = useTranslations("MinistryPage.visibility");
  return <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as Visibility)}>
    {visibilities.map((option) => {
      const OptionIcon = visibilityIcon[option];
      return <DropdownMenuRadioItem key={option} value={option} disabled={option === "public" && publicLocked} className="max-lg:min-h-11"><OptionIcon aria-hidden="true" />{t(option)}</DropdownMenuRadioItem>;
    })}
  </DropdownMenuRadioGroup>;
}
