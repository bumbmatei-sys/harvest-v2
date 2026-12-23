"use client";

import { useTranslations } from "next-intl";
import { ScreenError } from "@/components/screen-error";

/** Every page outside the ministry shell that fails to load (personal, Discover, communities, Bible, public pages). */
export default function RootError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("AppWorkspacesError");
  return <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center p-6"><ScreenError error={error} retry={retry} level={1} home title={t("couldnTLoadThisPage")} body={t("pleaseTryAgainInAMoment")} /></main>;
}
