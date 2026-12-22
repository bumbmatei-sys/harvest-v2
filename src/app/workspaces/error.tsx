"use client";
import { useTranslations } from "next-intl";
import { ScreenError } from "@/components/screen-error";
export default function WorkspaceError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("AppWorkspacesError");
  return <main className="mx-auto max-w-xl p-6"><ScreenError error={error} retry={retry} level={1} title={t("couldNotLoadWorkspaces")} body={t("pleaseTryAgainInAMoment")} /></main>;
}
