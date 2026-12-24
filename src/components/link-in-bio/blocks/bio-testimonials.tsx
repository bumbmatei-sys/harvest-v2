/** Harvest-owned, from the public page drawings: a person's words on the shared quote card, with their initials, name and role. No photos, no animation. */
"use client";
import { useTranslations } from "next-intl";
import { QuoteCard } from "@/components/cards/word-cards";
import { initialsOf } from "@/lib/public-ministry";

export function BioTestimonials({ items }: { items: { id: string; quote: string; name: string; role: string }[] }) {
  const t = useTranslations("LinkInBio.public");
  return <section aria-label={t("testimonialsLabel")} className="grid gap-3" data-bio-testimonials>
    {items.map((item) => <QuoteCard key={item.id} quote={item.quote} by={<span className="flex items-center gap-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground" aria-hidden="true">{initialsOf(item.name)}</span>
      <span className="min-w-0 break-words"><span className="font-semibold text-foreground">{item.name}</span>{item.role && <span className="before:mx-1.5 before:content-['\00b7']">{item.role}</span>}</span></span>} />)}
  </section>;
}
