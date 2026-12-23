/** The one screen for a page that failed or does not exist: the existing error illustration, a short message and a next step. */
"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";

export function ScreenError({ title, body, retry, error, home = false, level = 2 }: { title: string; body: string; retry: () => void; error?: Error & { digest?: string }; home?: boolean; level?: 1 | 2 }) {
  const t = useTranslations("AppWorkspacesError");
  useEffect(() => { if (error) console.error("screen_failed", { digest: error.digest }); }, [error]);
  const Heading = level === 1 ? "h1" : "h2";
  return <div className="flex flex-col items-center gap-4 py-6 text-center">
    <Illustration name="error" className="block" />
    <div role="alert" className="space-y-1"><Heading className="text-lg font-semibold">{title}</Heading><p className="text-sm text-muted-foreground">{body}</p></div>
    <Button className="min-h-11" onClick={retry}>{t("tryAgain")}</Button>
    {home && <Button asChild variant="ghost" className="min-h-11"><Link href="/">{t("goHome")}</Link></Button>}
  </div>;
}
