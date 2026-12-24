import type { ReactNode } from "react";
import { Hash, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** The one look of a channel in the community editor, for posts and chat: a soft card of rows, each with its menu, and "New" as the last row. */
export const channelCard = "rounded-[20px] bg-card px-3 shadow-soft";
export const rowLine = "flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] py-1.5 last:border-b-0";

export function ChannelRow({ emoji, name, sub, menu, children, ...props }: Omit<React.ComponentProps<"li">, "children"> & { emoji: string | null; name: ReactNode; sub?: ReactNode; menu?: ReactNode; /** Takes the place of the name while it is being renamed. */ children?: ReactNode }) {
  return <li {...props} className={rowLine}>
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-muted text-base">{emoji || <Hash className="size-4 text-muted-foreground" />}</span>
    {children ?? <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{name}</span>{sub && <span className="block truncate text-[13px] text-muted-foreground">{sub}</span>}</span>}
    {menu}
  </li>;
}

export function NewChannelRow({ label, className, ...props }: Omit<React.ComponentProps<"button">, "children"> & { label: string }) {
  return <button type="button" {...props} className={cn(rowLine, "w-full text-start text-[15px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50", className)}>
    <span className="grid size-9 shrink-0 place-items-center text-[var(--hv-blue)]"><Plus aria-hidden="true" className="size-4" /></span>{label}</button>;
}
