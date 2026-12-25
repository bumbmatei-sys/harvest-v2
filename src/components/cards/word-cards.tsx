/** Harvest-owned, from the approved public-page drawings: a person's words, and a countdown. No kit code of its own. */
import type { ReactNode } from "react";
import { Quote } from "lucide-react";
import { Card } from "@/components/ui/card";

export function QuoteCard({ quote, by }: { quote: string; by: ReactNode }) {
  return <Card className="gap-3 border-0 px-4 py-4">
    <blockquote className="space-y-2"><Quote className="size-6 text-primary" aria-hidden="true" /><p className="whitespace-pre-line break-words text-base leading-relaxed">{quote}</p></blockquote>
    <p className="text-sm text-muted-foreground">{by}</p>
  </Card>;
}

/** The numbers are the caller's (they change every minute on a live page); `label` says the whole time left to a screen reader. */
export function CountdownCard({ title, parts, label, children }: { title: ReactNode; parts: { value: string; unit: string }[]; label?: string; children?: ReactNode }) {
  return <Card className="gap-3 border-0 px-4 py-4">
    <h3 className="line-clamp-2 text-base font-semibold">{title}</h3>
    {parts.length > 0 && <div role="img" aria-label={label} className="grid grid-cols-3 gap-2">
      {parts.map((part) => <div key={part.unit} className="rounded-xl bg-muted py-2 text-center"><p className="text-xl font-bold tabular-nums">{part.value}</p><p className="text-xs text-muted-foreground">{part.unit}</p></div>)}
    </div>}
    {children}
  </Card>;
}
