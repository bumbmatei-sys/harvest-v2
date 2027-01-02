/** Harvest-owned composition of the shared phone round button and dropdown menu: the Directory's Plus. No kit code. */
"use client";
import Link from "next/link";
import { Church, Plus, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Where each entry leads. An entry without a flow that works for this person is left out; with none there is no button. */
export type DirectoryAdds = { church?: string; minister?: string };

export function DirectoryAdd({ church, minister, labelled = false }: DirectoryAdds & { /** The computer list header's button carries its word. */ labelled?: boolean }) {
  const t = useTranslations("Directories");
  if (!church && !minister) return null;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>{labelled
      ? <Button type="button" data-directory-add=""><Plus aria-hidden="true" />{t("addTitle")}</Button>
      : /* The lists' own blue Plus (the shared header styles a `data-list-add` button). */ <PhoneRoundButton label={t("add")} data-directory-add="" data-list-add=""><Plus aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}</DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64" sheetTitle={t("addTitle")}>
      {church && <DropdownMenuItem asChild className="min-h-11"><Link href={church} prefetch={false}><Church aria-hidden="true" />{t("addChurch")}</Link></DropdownMenuItem>}
      {minister && <DropdownMenuItem asChild className="min-h-11"><Link href={minister} prefetch={false}><UserRound aria-hidden="true" />{t("addMinister")}</Link></DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
