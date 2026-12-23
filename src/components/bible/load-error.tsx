"use client";
import { useTranslations } from "next-intl";
import { CloudOff } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** The text could not be read (offline or a server fault): the shared empty state with a way to try again. */
export function BibleLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("Bible");
  return <div role="alert" className="font-sans text-sm" data-bible-load-error="">
    <EmptyState icon={CloudOff} headingLevel={2} title={t("loadFailed")} action={<Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>{t("tryAgain")}</Button>} />
  </div>;
}

/** While a list is on its way: rows of the shared skeleton, so no empty list is announced. */
export function BibleListLoading() {
  const t = useTranslations("Bible");
  return <div role="status" aria-busy="true" className="space-y-3 pt-2" data-bible-loading="">
    <span className="sr-only">{t("loading")}</span>
    {[0, 1, 2, 3].map((row) => <Skeleton key={row} aria-hidden="true" className="h-11 w-full" />)}
  </div>;
}
