/** Harvest-owned composition of the shared PublicSheetPage (the public pages' head) and Badge: one legal text, with its contents at the side on a computer. No kit code. */
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { PublicSheetPage } from "@/components/public-sheet-page";
import { Badge } from "@/components/ui/badge";
import { legalDocuments, legalIds, type LegalId } from "@/content/legal/documents";
import { printableDay } from "@/lib/calendar-day";

/** Text in [Gap: …] is a fact still missing; it is marked so nobody takes the page for finished. */
function words(raw: string, contact: string | null) {
  // Where the deployment has no support address, that is a missing fact too.
  const text = raw.replaceAll("{contact}", contact ?? "[Gap: contact email]");
  return text.split(/(\[Gap: [^\]]*\])/).map((part, index) => part.startsWith("[Gap:") ? <mark key={index} className="rounded bg-warning/20 px-1 text-foreground">{part}</mark> : part);
}

export function LegalPage({ id, contact }: { id: LegalId; contact: string | null }) {
  const t = useTranslations("Legal"), format = useFormatter(), router = useRouter();
  const page = legalDocuments[id];
  const [year, month, day] = page.date.split("-").map(Number);
  return <main className="mx-auto min-h-dvh max-w-5xl pb-10">
    <PublicSheetPage title={page.title} backLabel={t("back")} onBack={() => { if (window.history.length > 1) router.back(); else router.push("/"); }}>
      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12">
        <nav aria-label={t("contents")} className="hidden lg:block">
          <ul className="sticky top-6 space-y-1 text-sm text-muted-foreground">
            {page.sections.map((section) => <li key={section.id}><a href={`#${section.id}`} className="block rounded py-1.5 hover:text-foreground">{section.title}</a></li>)}
          </ul>
        </nav>
        <article className="min-w-0 max-w-2xl space-y-6 text-[15px] leading-7" data-legal-document={id}>
          <header className="space-y-1">
            <h1 className="sr-only">{page.title}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Badge variant="secondary">{t("draft")}</Badge>
              {t("versionLine", { version: page.version, date: format.dateTime(printableDay(new Date(year, month - 1, day)), { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }) })}</p>
          </header>
          {page.sections.map((section) => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-6 space-y-2">
            <h2 id={`${section.id}-title`} className="text-base font-semibold">{section.title}</h2>
            {section.paragraphs?.map((text) => <p key={text}>{words(text, contact)}</p>)}
            {section.points && <ul className="list-disc space-y-1 ps-5">{section.points.map((text) => <li key={text}>{words(text, contact)}</li>)}</ul>}
          </section>)}
          <nav aria-label={t("linksLabel")} className="flex flex-wrap gap-x-4 border-t pt-2 text-sm">
            {legalIds.filter((other) => other !== id).map((other) => <Link key={other} href={`/legal/${other}`} prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-2">{t(`short.${other}`)}</Link>)}
          </nav>
        </article>
      </div>
    </PublicSheetPage>
  </main>;
}
