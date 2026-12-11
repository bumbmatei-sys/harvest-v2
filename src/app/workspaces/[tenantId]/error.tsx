"use client";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";
export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("AppWorkspacesError");
  useEffect(() => { console.error("workspace_screen_failed", { digest: error.digest }); }, [error]);
  return <div className="flex flex-col items-center gap-4 py-6 text-center">
    <Illustration name="error" className="block" />
    <div role="alert" className="space-y-1"><h2 className="text-lg font-semibold">{t("couldnTLoadThisPage")}</h2><p className="text-sm text-muted-foreground">{t("yourChangesMayNotHaveBeenSavedTry")}</p></div>
    <Button variant="outline" className="min-h-11" onClick={reset}>{t("tryAgain")}</Button>
  </div>;
}
