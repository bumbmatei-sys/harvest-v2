/** Harvest-owned: a file's ••• (the shared dropdown menu). No kit code. */
"use client";
import { useTranslations } from "next-intl";
import { Ellipsis, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function FileMenu({ name, onDelete }: { name: string; onDelete: () => void }) {
  const t = useTranslations("FilesScreen.delete");
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-responsive" className="size-11 shrink-0 rounded-full lg:size-9" aria-label={t("actions", { name })} data-file-menu=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem variant="destructive" className="min-h-11 lg:min-h-8" onSelect={onDelete}><Trash2 aria-hidden="true" />{t("confirm")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
