import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Illustration } from "@/components/illustration/illustration";
import { Button } from "@/components/ui/button";

/** Any address without a page, and anything the person may not see (`notFound()`): say so and give a way back. */
export default async function NotFound() {
  const t = await getTranslations("AppNotFound"), errors = await getTranslations("AppWorkspacesError");
  return <main className="mx-auto flex min-h-svh max-w-xl flex-col items-center justify-center gap-4 p-6 text-center">
    <Illustration name="notFound" className="block" />
    <div className="space-y-1"><h1 className="text-lg font-semibold">{t("title")}</h1><p className="text-sm text-muted-foreground">{t("body")}</p></div>
    <Button asChild className="min-h-11"><Link href="/">{errors("goHome")}</Link></Button>
  </main>;
}
