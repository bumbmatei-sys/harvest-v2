/** Derived from Shadcn UI Kit item empty-state17 (premium), registry retrieved 2026-12-11, approved 2026-12-11 (Office browser). Kit code; local changes: docs/ui-sources.md. */
import { ExternalLinkIcon, LockIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/**
 * "This site can't be shown here": empty-state17's browser-window illustration with the lock, a title, one line and one action that opens the
 * address in a new browser tab (no opener, no referrer). Shown when the frame fails or does not finish loading in time.
 */
export function BrowserBlockedCard({ address, title, description, openLabel }: { address: string; title: string; description: string; openLabel: string }) {
  return (
    <section className="w-full px-4 py-12" data-testid="browser-blocked">
      <Empty className="p-6 md:p-12">
        <EmptyMedia className="mb-4">
          <div className="relative w-56 sm:w-64" aria-hidden="true">
            <div className="bg-card overflow-hidden rounded-2xl border">
              <div className="flex items-center gap-1.5 border-b px-3 py-2.5">
                <span className="bg-muted-foreground/25 size-2 rounded-full" />
                <span className="bg-muted-foreground/25 size-2 rounded-full" />
                <span className="bg-muted-foreground/25 size-2 rounded-full" />
                <span className="bg-muted ms-2 h-2 flex-1 rounded-full" />
              </div>
              <div className="flex flex-col gap-2 p-4 opacity-60 blur-[1.5px]">
                <div className="bg-muted-foreground/20 h-2.5 w-2/3 rounded-full" />
                <div className="bg-muted h-2 w-full rounded-full" />
                <div className="bg-muted h-2 w-5/6 rounded-full" />
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div className="bg-muted h-10 rounded-lg" />
                  <div className="bg-muted h-10 rounded-lg" />
                  <div className="bg-muted h-10 rounded-lg" />
                </div>
              </div>
            </div>
            <div className="bg-background absolute inset-x-0 top-1/2 mx-auto size-14 -translate-y-1/4 rounded-full p-1">
              <div className="bg-destructive/10 text-destructive flex size-full items-center justify-center rounded-full">
                <LockIcon className="size-5" />
              </div>
            </div>
          </div>
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle className="text-base font-semibold" role="heading" aria-level={2}>
            {title}
          </EmptyTitle>
          <EmptyDescription>
            {description}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">
          <Button size="sm" asChild className="max-lg:h-11">
            <a href={address} target="_blank" rel="noopener noreferrer" data-testid="browser-open-external">
              <ExternalLinkIcon aria-hidden="true" />
              {openLabel}
            </a>
          </Button>
        </EmptyContent>
      </Empty>
    </section>
  );
}
