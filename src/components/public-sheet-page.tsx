/**
 * The shared head of a public list or personal page, as drawn (public page drawings, 24 Dec 2026): on a phone a grey band with back, title and one action,
 * and the page below as a rounded sheet; on a computer the same bar on the page itself. The round buttons are the shared phone header's.
 */
"use client";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";

export function PublicSheetPage({ title, backLabel, onBack, action, children }: {
  title: string; backLabel: string; /** Left out where there is nowhere to go back to. */ onBack?: () => void; action?: React.ReactNode; children: React.ReactNode;
}) {
  return <div data-public-sheet-page="">
    <div className="bg-border/60 pt-1 pb-6 dark:bg-border/40 lg:bg-transparent lg:dark:bg-transparent lg:pb-0 [&_p]:text-lg [&_p]:font-bold">
      <PhoneDetailHeader title={title} backLabel={backLabel} onBack={onBack} action={action} />
    </div>
    <div className="-mt-4 rounded-t-[26px] bg-background px-4 pt-4 lg:mt-0 lg:rounded-none lg:px-6 lg:pt-2">{children}</div>
  </div>;
}
