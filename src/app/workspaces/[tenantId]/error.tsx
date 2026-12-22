"use client";
import { useTranslations } from "next-intl";
import { ScreenError } from "@/components/screen-error";
export default function WorkspaceError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("AppWorkspacesError");
  return <ScreenError error={error} retry={retry} title={t("couldnTLoadThisPage")} body={t("yourChangesMayNotHaveBeenSavedTry")} />;
}
