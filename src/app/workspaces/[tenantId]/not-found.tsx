import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Illustration } from "@/components/illustration/illustration";
import { Button } from "@/components/ui/button";

/**
 * A missing ministry page keeps the shell (header, dock, sidebar). The same screen for a record that does not exist and one the person may not see,
 * so it gives nothing away.
 */
export default async function WorkspaceNotFound() {
  const t = await getTranslations("AppNotFound"), errors = await getTranslations("AppWorkspacesError");
  return <div className="flex flex-col items-center gap-4 py-6 text-center">
    <Illustration name="notFound" className="block" />
    <div className="space-y-1"><h1 data-phone-keep="" className="text-lg font-semibold">{t("title")}</h1><p data-phone-keep="" className="text-sm text-muted-foreground">{t("body")}</p></div>
    <Button asChild className="min-h-11"><Link href="/">{errors("goHome")}</Link></Button>
  </div>;
}
