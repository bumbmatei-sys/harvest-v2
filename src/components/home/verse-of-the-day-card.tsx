import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatReference } from "@/lib/bible/reference";
import type { VerseOfTheDay } from "@/lib/bible/verse-of-the-day";

/** The personal Home's "For your day": today's verse (picked by date from the reader's own content) as one card that opens the verse in the Bible reader. */
export function VerseOfTheDayCard({ verse }: { verse: VerseOfTheDay }) {
  const t = useTranslations("PersonalHome");
  return <Card data-home-verse="" className="relative gap-2 rounded-2xl py-4 transition-colors hover:bg-muted/40">
    <CardContent className="space-y-2 px-4">
      <p className="text-muted-foreground flex items-center justify-between text-xs font-medium tracking-wide uppercase">
        <span>{t("verseLine", { reference: formatReference({ ...verse.ref, verse: verse.verse }), version: verse.version })}</span><ArrowUpRight className="size-4" aria-hidden="true" />
      </p>
      <p className="text-lg leading-relaxed">{t("verseQuote", { text: verse.text })}</p>
      <Link href={verse.href} prefetch={false} className="text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50">{t("readChapter")}</Link>
    </CardContent>
  </Card>;
}
