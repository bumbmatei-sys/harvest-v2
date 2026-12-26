/** The one screen for a page that failed or does not exist: the existing error illustration, a short message and a next step. */
"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";

/**
 * A file the open app still asks for is gone: a new version is on the server. Drawing the screen again asks for the same file, so only loading the
 * page again gets out, and an installed app has no reload button of its own.
 */
export const fileGone = (error?: Error) => error?.name === "ChunkLoadError" || /Loading (CSS )?chunk|Failed to load chunk|dynamically imported module/i.test(error?.message ?? "");

export function ScreenError({ title, body, retry, error, home = false, level = 2 }: { title: string; body: string; retry: () => void; error?: Error & { digest?: string }; home?: boolean; level?: 1 | 2 }) {
  const t = useTranslations("AppWorkspacesError");
  useEffect(() => { if (error) console.error("screen_failed", { digest: error.digest }); }, [error]);
  const Heading = level === 1 ? "h1" : "h2";
  return <div className="flex flex-col items-center gap-4 py-6 text-center">
    <Illustration name="error" className="block" />
    <div role="alert" className="space-y-1"><Heading className="text-lg font-semibold">{title}</Heading><p className="text-sm text-muted-foreground">{body}</p></div>
    <Button className="min-h-11" onClick={fileGone(error) ? () => window.location.reload() : retry}>{t("tryAgain")}</Button>
    {home && <Button asChild variant="ghost" className="min-h-11"><Link href="/">{t("goHome")}</Link></Button>}
  </div>;
}
