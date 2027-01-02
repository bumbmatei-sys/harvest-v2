/** Harvest-owned composition of the shared phone round button and dropdown menu: the Directory's Plus. No kit code. */
"use client";
import Link from "next/link";
import { Church, Plus, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Where each entry leads. An entry without a flow that works for this person is left out; with none there is no button. */
export type DirectoryAdds = { church?: string; minister?: string };

export function DirectoryAdd({ church, minister }: DirectoryAdds) {
  const t = useTranslations("Directories");
  if (!church && !minister) return null;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("add")} data-directory-add=""><Plus aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64">
      {church && <DropdownMenuItem asChild className="min-h-11"><Link href={church} prefetch={false}><Church aria-hidden="true" />{t("addChurch")}</Link></DropdownMenuItem>}
      {minister && <DropdownMenuItem asChild className="min-h-11"><Link href={minister} prefetch={false}><UserRound aria-hidden="true" />{t("addMinister")}</Link></DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
