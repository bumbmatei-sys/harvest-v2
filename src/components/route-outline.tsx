"use client";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BoardSkeleton, ListSkeleton, RecordSkeleton } from "@/components/list-skeleton";
import type { OutlineKind } from "@/lib/route-outline";

/** A page's title block. Phones keep the title in their header bar, so only wider screens draw it. */
function Title() {
  return <div className="space-y-2 max-lg:hidden"><Skeleton className="h-3 w-16" /><Skeleton className="h-8 w-48 max-w-full" /></div>;
}
const bars = (count: number) => Array.from({ length: count }, (_, at) => at);

/** Lines of writing inside a card. */
function Lines({ count, className }: { count: number; className?: string }) {
  return <Card className={cn("gap-3 p-4", className)}>{bars(count).map((at) => <Skeleton key={at} className={at % 3 === 2 ? "h-3 w-2/3" : "h-3 w-full"} />)}</Card>;
}

// Every block is a card or sits on one: a bare gray block cannot be seen on the phone's page color.
function Shape({ kind, label }: { kind: OutlineKind; label: string }) {
  if (kind === "list" || kind === "tasks") return <ListSkeleton label={label} tiles={kind === "tasks"} />;
  if (kind === "record") return <RecordSkeleton label={label} />;
  // A phone shows a grid, a month or a board as chips and rows, so its outline does too.
  if (kind === "cards" || kind === "calendar" || kind === "board") return <>
    <div className="lg:hidden"><ListSkeleton label={label} /></div>
    <div className="max-lg:hidden">{kind === "board" ? <BoardSkeleton label={label} /> : <div role="status" aria-label={label} className="min-w-0 space-y-4">
      <Title /><Skeleton className="h-9 w-full max-w-md" />
      {kind === "cards" ? <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">{bars(6).map((at) => <Lines key={at} count={5} />)}</div>
        : <Card className="grid grid-cols-7 gap-1 p-2">{bars(35).map((at) => <Skeleton key={at} className="h-24" />)}</Card>}
    </div>}</div>
  </>;
  return <div role="status" aria-label={label} className="min-w-0 space-y-4">
    {kind === "overview" && <><Title /><div className="grid grid-cols-4 gap-2 lg:gap-4">{bars(4).map((at) => <Card key={at} className="gap-2 p-2 lg:p-4"><Skeleton className="size-6 rounded-md" /><Skeleton className="h-3 w-full" /></Card>)}</div><div className="grid gap-4 lg:grid-cols-2"><Lines count={5} /><Lines count={5} /></div></>}
    {kind === "editor" && <><div className="flex items-center justify-between gap-3"><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-20" /></div><Skeleton className="h-9 w-3/4" /><Lines count={12} /></>}
    {kind === "form" && <><Title /><Card className="max-w-xl gap-5 p-4">{bars(4).map((at) => <div key={at} className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-9 w-full" /></div>)}</Card></>}
    {kind === "article" && <div className="mx-auto max-w-2xl space-y-3"><Card className="p-2"><Skeleton className="h-36" /></Card><Lines count={9} /></div>}
    {kind === "chat" && <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]"><Card className="gap-4 p-3">{bars(7).map((at) => <div key={at} className="flex items-center gap-3"><Skeleton className="size-11 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3 w-32" /><Skeleton className="h-3 w-full" /></div></div>)}</Card>
      <Card className="gap-3 p-4 max-lg:hidden">{bars(5).map((at) => <Skeleton key={at} className={at % 2 ? "ml-auto h-12 w-1/2" : "h-12 w-2/3"} />)}</Card></div>}
  </div>;
}

export function RouteOutline({ kind, at }: { kind: OutlineKind; /** Where it lies over the old page, in its box. */ at: { top: number; left: number; right: number } }) {
  const t = useTranslations("ComponentsAppShell");
  // Stronger than the shared skeleton's gray, which all but disappears on a phone: the person must see that something is coming.
  return <div data-route-skeleton="" data-outline={kind} style={at} className="absolute min-w-0 [&_[data-slot=skeleton]]:bg-foreground/10"><Shape kind={kind} label={t("loadingSection")} /></div>;
}
