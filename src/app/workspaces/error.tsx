"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";
export default function WorkspaceError({ reset }: { reset: () => void }) {
  const t = useTranslations("AppWorkspacesError");
  return <main className="mx-auto flex max-w-xl flex-col items-center gap-4 p-6 text-center">
    <Illustration name="error" className="block" />
    <div role="alert" className="space-y-1"><h1 className="text-lg font-semibold">{t("couldNotLoadWorkspaces")}</h1><p className="text-sm text-muted-foreground">{t("pleaseTryAgainInAMoment")}</p></div>
    <Button className="min-h-11" onClick={reset}>{t("tryAgain")}</Button>
  </main>;
}
