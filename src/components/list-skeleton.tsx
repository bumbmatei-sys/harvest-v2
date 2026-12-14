import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * A list page while it loads: heading, toolbar and eight rows (shadcn Skeleton and Card). Shared by the CRM list loading screens
 * (src/components/crm/record-skeletons.tsx re-exports it) and the phone section placeholder; it reads no messages, so the shell can use it
 * without sending any section's catalogue to the browser.
 */
export function ListSkeleton({ label }: { label: string }) {
  return <div role="status" aria-label={label} className="space-y-4">
    <div className="space-y-2"><Skeleton className="h-3 w-12" /><Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-72 max-w-full" /></div>
    <div className="flex gap-2"><Skeleton className="h-9 flex-1" /><Skeleton className="h-9 w-20" /><Skeleton className="h-9 w-24" /></div>
    <Card className="gap-0 py-0">{Array.from({ length: 8 }, (_, row) => <div key={row} className="flex h-12 items-center gap-3 border-b px-4 last:border-b-0"><Skeleton className="size-8 rounded-full" /><Skeleton className="h-3 w-40" /><Skeleton className="ml-auto hidden h-3 w-32 sm:block" /><Skeleton className="hidden h-3 w-24 lg:block" /></div>)}</Card>
  </div>;
}
