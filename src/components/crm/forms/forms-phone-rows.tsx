/** Harvest-owned unified phone row list for Ministry Forms, composing existing shadcn Item and shared phone-nav components (`AppTile`, `StatusBadge`, `DropdownMenu`, `Button`) in the same flat divided-row layout as `LedgerPhoneRows` (`src/components/giving/ledger-phone-rows.tsx`). No new upstream kit code copied; notes in docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Copy, MoreHorizontal, Star } from "lucide-react";

import { AppTile } from "@/components/phone-nav/app-dock";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { defineStatusTones } from "@/lib/status-tone";
import type { FormSummary } from "@/server/crm-forms";

export const formStateTone = defineStatusTones({ published: "success", retired: "warning", draft: "neutral" });
const formsApp = phoneAppPresentation("forms");

/**
 * Unified phone Forms rows (`[data-unified-phone]`): flat hairline-divided `Item` rows (no outer card) with the Forms `AppTile`,
 * the form title as a stretched whole-row link, its `StatusBadge` and field/response counts, and 44px favorite and row-menu actions.
 */
export function FormsPhoneRows({
  forms,
  base,
  favorites,
  onFavorite,
  onOpen,
  onDuplicate,
}: {
  forms: readonly FormSummary[];
  base: string;
  favorites: readonly string[];
  onFavorite: (id: string) => void;
  onOpen: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const t = useTranslations("CrmForms");
  const tb = useTranslations("CrmForms.bar");
  const tp = useTranslations("CrmForms.phone");
  const router = useRouter();
  const stateLabel = (form: FormSummary) => form.state === "published" ? tb("published") : form.state === "retired" ? tb("retired") : tb("draft");

  return (
    <ItemGroup className="gap-0" role="list" aria-label={t("tableLabel")} data-phone-rows="" data-forms-phone-rows="">
      {forms.map((form) => {
        const starred = favorites.includes(form.id);
        return (
          <div key={form.id} role="listitem" data-form-row={form.id} className="border-b last:border-b-0">
            <Item size="sm" variant="outline" className="relative min-h-16 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 text-start hover:bg-accent/40">
              <AppTile app={formsApp} className="size-10 rounded-xl [&>svg]:size-[18px]" />
              <ItemContent className="min-w-0 flex-1 gap-0.5">
                <ItemTitle className="w-full min-w-0 flex-nowrap gap-2 font-semibold">
                  <Link
                    href={`${base}/${form.id}`}
                    onClick={() => onOpen(form.id)}
                    className="min-w-0 truncate outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
                  >
                    {form.title}
                  </Link>
                </ItemTitle>
                <ItemDescription className="flex min-w-0 items-center gap-2 text-xs line-clamp-none">
                  <span className="shrink-0">
                    <StatusBadge tone={formStateTone(form.state)} label={stateLabel(form)} dot />
                  </span>
                  <span className="min-w-0 truncate">{tp("meta", { fields: form.blocks, responses: form.responses })}</span>
                </ItemDescription>
              </ItemContent>
              <ItemActions className="relative z-10 gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-pressed={starred}
                  aria-label={starred ? t("row.unfavorite", { title: form.title }) : t("row.favorite", { title: form.title })}
                  onClick={() => onFavorite(form.id)}
                >
                  <Star className={starred ? "fill-primary text-primary" : undefined} aria-hidden="true" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("row.menu", { title: form.title })}>
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem className="min-h-11" onSelect={() => { onOpen(form.id); router.push(`${base}/${form.id}`); }}>
                      {t("row.open")}
                    </DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11" onSelect={() => onDuplicate(form.id)}>
                      <Copy aria-hidden="true" />
                      {t("row.duplicate")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </ItemActions>
            </Item>
          </div>
        );
      })}
    </ItemGroup>
  );
}
