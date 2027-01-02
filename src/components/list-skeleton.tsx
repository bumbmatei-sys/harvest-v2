import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";

/**
 * Page shapes while loading. They read no messages, so the shell can draw them without sending any section's catalog to the browser.
 *
 * A list page while it loads: heading, toolbar and eight rows (shadcn Skeleton and Card). Shared by the CRM list loading screens
 * (src/components/crm/record-skeletons.tsx re-exports it) and the phone section placeholder; the route outline draws it too.
 */
export function ListSkeleton({ label, tiles = false }: { label: string; /** Tasks: four number cards above the rows. */ tiles?: boolean }) {
  return <div role="status" aria-label={label}>
    {/* Phones: the real list header's own places (search and round buttons, then chips), so nothing moves when the page arrives; flat rows. */}
    <div className="lg:hidden">
      <PhoneListHead className="flex flex-wrap gap-x-1 gap-y-3">
        <div {...phoneListSlot("lead")} className="-mt-1.5 flex-1">{/* The ministry shell draws the real search pill around this; elsewhere it draws its own. */}
          <div data-slot="input-group" className="flex h-11 items-center rounded-full border bg-card px-4 [[data-phone-shell=list]_&]:border-0 [[data-phone-shell=list]_&]:bg-transparent"><Skeleton className="h-3 w-24" /></div></div>
        <div {...phoneListSlot("actions")} className="-mt-[5px] flex gap-[7px]"><Skeleton className="size-11 rounded-full" /><Skeleton className="size-11 rounded-full" /></div>
        <div {...phoneListSlot("chips")} className="mt-[17px] basis-full">
          {tiles && <div className="mb-[14px] grid grid-cols-2 gap-[9px]">{[0, 1, 2, 3].map((tile) => <Card key={tile} className="h-[89px] justify-between gap-0 p-3"><Skeleton className="size-6 rounded-md" /><Skeleton className="h-3 w-16" /></Card>)}</div>}
          <div className="flex gap-2"><Skeleton className="h-[31px] w-11 rounded-full" /><Skeleton className="h-[31px] w-16 rounded-full" /><Skeleton className="h-[31px] w-20 rounded-full" /></div>
        </div>
      </PhoneListHead>
      {/* In the ministry shell the list header's rules already leave this gap. */}
      <div className="mt-[18px] [[data-phone-shell=list]_&]:mt-0">{Array.from({ length: 11 }, (_, row) => <div key={row} className="flex h-[57px] items-center gap-3 border-b"><Skeleton className="size-8 rounded-full" /><div className="space-y-2"><Skeleton className="h-3 w-40" /><Skeleton className="h-2.5 w-24" /></div></div>)}</div>
    </div>
    <div className="space-y-4 max-lg:hidden">
      <div className="space-y-2"><Skeleton className="h-3 w-12" /><Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-72 max-w-full" /></div>
      <div className="flex gap-2"><Skeleton className="h-9 flex-1" /><Skeleton className="h-9 w-20" /><Skeleton className="h-9 w-24" /></div>
      <Card className="gap-0 py-0">{Array.from({ length: 8 }, (_, row) => <div key={row} className="flex h-12 items-center gap-3 border-b px-4 last:border-b-0"><Skeleton className="size-8 rounded-full" /><Skeleton className="h-3 w-40" /><Skeleton className="ml-auto hidden h-3 w-32 sm:block" /><Skeleton className="hidden h-3 w-24 lg:block" /></div>)}</Card>
    </div>
  </div>;
}
export function RecordSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label} className="space-y-4">
    <div className="space-y-2"><Skeleton className="h-7 w-24" /><div className="flex items-center gap-3.5"><Skeleton className="size-12 rounded-full" /><div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-3 w-32" /></div></div></div>
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]"><div className="space-y-4"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-32 rounded-xl" /></div><div className="space-y-4"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-36 rounded-xl" /></div><Skeleton className="h-72 rounded-xl lg:col-span-2 2xl:col-span-1" /></div>
  </div>;
}
export function BoardSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label} className="space-y-4">
    <div className="space-y-2 max-lg:hidden"><Skeleton className="h-3 w-12" /><Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-72 max-w-full" /></div>
    <div className="flex gap-2"><Skeleton className="h-9 w-40" /><Skeleton className="h-9 flex-1" /><Skeleton className="h-9 w-24" /></div>
    <div className="flex gap-3">{Array.from({ length: 5 }, (_, column) => <div key={column} className={`min-w-0 flex-1 space-y-2 rounded-xl border p-2 ${column > 0 ? "hidden sm:block" : ""} ${column > 2 ? "sm:hidden lg:block" : ""}`}><Skeleton className="h-5 w-24" />{Array.from({ length: 3 - (column % 3) }, (_, card) => <Skeleton key={card} className="h-20 rounded-lg" />)}</div>)}</div>
  </div>;
}
