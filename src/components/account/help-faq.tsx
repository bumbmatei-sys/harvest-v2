/** Derived from Shadcn UI Kit item faq7 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Product landing page; reused for FA-4, founder approval 11–12 Dec 2026). Local changes: docs/ui-sources.md. */
import { useTranslations } from "next-intl";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Card } from "@/components/ui/card";

export const helpQuestions = ["find", "communities", "notes", "notifications", "data"] as const;

/** The free app's Help answers (FA-4): faq7's accordion of questions, one open at a time, in one card of divided rows; all start closed. */
export function HelpFaq() {
  const t = useTranslations("AccountScreens.help");
  return (
    <section className="w-full" aria-labelledby="help-faq">
      <h2 id="help-faq" className="sr-only">{t("questions")}</h2>
      <Card className="gap-0 py-0">
        <Accordion type="single" collapsible>
          {helpQuestions.map((key) => (
            <AccordionItem key={key} value={key} className="px-4" data-help-question={key}>
              <AccordionTrigger className="min-h-14 items-center gap-6 py-3 text-[15px] font-normal hover:no-underline">
                {t(`q.${key}`)}
              </AccordionTrigger>
              <AccordionContent className="pb-4">
                <p className="text-muted-foreground text-sm text-balance whitespace-pre-line">
                  {t(`a.${key}`)}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Card>
    </section>
  );
}
