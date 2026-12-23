import Link from "next/link";
import { ChevronRight, Church } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item";

/** Home's way to the churches: the person's own church with its picture once chosen, "Find a church" until then. */
export async function HomeChurchLink({ church }: { church: { id: string; name: string; logo: string | null } | null }) {
  const t = await getTranslations("Directories");
  return <Item asChild variant="outline" size="sm" className="min-h-14 flex-nowrap rounded-2xl bg-card shadow-soft">
    <Link href={church ? `/account/churches/${church.id}` : "/account/churches"} prefetch={false} data-home-church="">
      <ItemMedia><Avatar aria-hidden="true" className="size-9">{church?.logo && <AvatarImage src={church.logo} alt="" className="object-cover" />}<AvatarFallback><Church className="size-4" /></AvatarFallback></Avatar></ItemMedia>
      <ItemContent className="min-w-0"><ItemTitle className="w-full truncate">{church?.name ?? t("findChurch")}</ItemTitle></ItemContent>
      <ItemActions><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></ItemActions>
    </Link>
  </Item>;
}
