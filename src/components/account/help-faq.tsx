/** Derived from Shadcn UI Kit item faq7 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Product landing page; reused for FA-4, founder approval 11–12 Dec 2026). Local changes: docs/ui-sources.md. */
import { CircleHelp } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Card } from "@/components/ui/card";

export const helpQuestions = ["find", "communities", "notes", "notifications", "data"] as const;
/** The Settings reference's own questions, first inside the Settings pop-up. */
const accountQuestions = ["free", "both", "handle", "type"] as const;

/** The free app's Help answers (FA-4): faq7's accordion of questions, one open at a time, in one card of divided rows; all start closed. */
export function HelpFaq({ settings = false }: { /** Inside the Settings pop-up: a "Harvest accounts" heading and each question as a Settings row (icon tile, label, chevron) in the shared card. */ settings?: boolean }) {
  const t = useTranslations("AccountScreens.help"), s = useTranslations("SettingsScreens.help");
  if (settings) return (
    <section className="st-group" aria-labelledby="help-faq">
      <h2 id="help-faq" className="st-group-title">{s("accounts")}</h2>
      <div className="st-card">
        <Accordion type="single" collapsible>
          {[...accountQuestions.map((key) => ({ key, question: s(`q.${key}`), answer: s(`a.${key}`) })), ...helpQuestions.map((key) => ({ key, question: t(`q.${key}`), answer: t(`a.${key}`) }))].map(({ key, question, answer }) => (
            <AccordionItem key={key} value={key} data-help-question={key}>
              <AccordionTrigger className="min-h-14 items-center gap-3 px-[15px] py-2 text-[15px] font-normal hover:no-underline">
                <span className="st-tile shrink-0"><CircleHelp aria-hidden="true" className="size-[18px]" /></span>
                <span className="min-w-0 flex-1 text-start">{question}</span>
              </AccordionTrigger>
              <AccordionContent className="px-[15px] pb-4 ps-[61px]">
                <p className="text-muted-foreground text-sm text-balance whitespace-pre-line">{answer}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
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
