/** Derived from Shadcn UI Kit item onboarding-screen8 (premium), registry retrieved 2026-12-11, approved 2026-12-03 (Harvest Mobile M22, reused 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import { CheckIcon, ClockIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export type StoreStep = { id: string; title: string; description: string; state: "done" | "next" | "waiting"; href?: string };

/**
 * The seller's start steps (Eden 27 and 33): the kit's task rows (round marker, title over one line) in one card with dividers. A done step is
 * struck through with a green tick, a step to do shows its number and opens its screen, and a step that cannot be taken yet (paid selling) is
 * greyed with a clock and is not a link.
 */
export function StoreChecklist({ label, steps }: { label: string; steps: readonly StoreStep[] }) {
  return (
    <Card className="gap-0 rounded-2xl py-0" data-store-checklist="">
      <ol aria-label={label} className="flex flex-col divide-y">
        {steps.map((step, index) => {
          const isDone = step.state === "done", waiting = step.state === "waiting";
          const body = <>
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                isDone ? "bg-step-done text-primary-foreground" : "text-muted-foreground border",
              )}
              aria-hidden="true"
            >
              {isDone ? <CheckIcon className="size-3.5" /> : waiting ? <ClockIcon className="size-3.5" /> : index + 1}
            </span>
            <span className="min-w-0 flex-1 space-y-1">
              <span className={cn("block text-sm font-medium [overflow-wrap:anywhere]", isDone && "text-muted-foreground line-through")}>{step.title}</span>
              <span className="text-muted-foreground block text-xs [overflow-wrap:anywhere]">{step.description}</span>
            </span>
          </>;
          const row = "h-auto min-h-11 w-full justify-start gap-4 rounded-none p-4 text-start font-normal whitespace-normal";
          return (
            <li key={step.id} data-store-step={step.id} data-state={step.state}>
              {step.href && !waiting
                ? <Button asChild variant="ghost" className={cn(row, "hover:bg-muted/50 dark:hover:bg-muted/50")}><Link href={step.href} prefetch={false}>{body}</Link></Button>
                : <div className={cn("flex items-center", row, waiting && "opacity-60")} aria-disabled={waiting || undefined}>{body}</div>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
