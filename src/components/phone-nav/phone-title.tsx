"use client";
import { createContext, useContext } from "react";
import { SectionPageMenu, type SectionPage } from "@/components/shell/section-page-menu";

/**
 * The screen's title with the section's page dropdown (unified menu), shared between the shell and a list screen's header. The shell provides the
 * value (null where the title is not shown: no other pages, an editor or the Inbox); `PhoneListHead` draws the title in its own `title` place, on the
 * row of the round buttons, and any other screen gets the shell's inline title above its content (hidden by globals.css when a list header has one).
 */
export type PhoneTitle = { pages: readonly SectionPage[]; fallback: string };
export const PhoneTitleContext = createContext<PhoneTitle | null>(null);
export const phoneTitleClass = "text-2xl font-semibold";

/** The title's place in the phone list header: empty (and hidden) unless the unified menu provides a title. */
export function PhoneTitleSlot() {
  const title = useContext(PhoneTitleContext);
  return <div data-phone-slot="title" className="empty:hidden lg:hidden">{title && <SectionPageMenu pages={title.pages} fallback={title.fallback} className={phoneTitleClass} />}</div>;
}
