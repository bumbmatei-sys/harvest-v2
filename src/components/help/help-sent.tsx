"use client";
import { useTranslations } from "next-intl";
import { Illustration } from "@/components/illustration/illustration";
import { Button } from "@/components/ui/button";

/** "Thank you, we have it", and what happens next. */
export function HelpSentScreen({ onReports, onDone }: { onReports: () => void; onDone: () => void }) {
  const t = useTranslations("Help");
  return <div className="mx-auto flex min-h-full max-w-sm flex-col items-center justify-center gap-3 py-6 text-center" data-help-sent="">
    <Illustration name="helpSent" size="lg" />
    <h3 className="text-2xl font-semibold">{t("thanks")}</h3>
    <p className="text-muted-foreground">{t("thanksBody")}</p>
    <Button type="button" className="mt-2 h-12 w-full rounded-full" onClick={onReports}>{t("yourReports")}</Button>
    <Button type="button" variant="secondary" className="h-12 w-full rounded-full" onClick={onDone}>{t("done")}</Button>
  </div>;
}
