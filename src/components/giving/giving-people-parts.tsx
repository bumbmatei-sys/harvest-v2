/** Harvest-owned: the frame the pledges and givers screens share (their own header up to a computer's width, one column, the line between rows). No kit code. */
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { Button } from "@/components/ui/button";

export const line = "relative not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border not-last:after:content-['']";
export const rowClass = "flex min-h-16 w-full min-w-0 items-center gap-3 px-4 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

export function MoneyScreen({ title, status, back, backLabel, phoneAction, action, children, ...props }: {
  title: string; status?: string; back: string; backLabel: string; phoneAction?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode;
} & Record<`data-${string}`, string>) {
  return <div className="mx-auto flex w-full min-w-0 flex-col gap-3.5 pb-28 lg:max-w-3xl lg:pb-6" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list" {...props}>
    <div className="contents lg:hidden"><BuilderHeader title={title} status={status} backHref={back} menu={phoneAction} /></div>
    <div className="max-lg:hidden"><Button asChild variant="ghost" className="-ms-3 min-h-11"><Link href={back} prefetch={false}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" />{backLabel}</Link></Button></div>
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden"><div className="min-w-0"><h1 className="text-2xl font-semibold">{title}</h1>{status && <p data-phone-keep="" className="text-sm text-muted-foreground">{status}</p>}</div>{action}</header>
    {children}
  </div>;
}
