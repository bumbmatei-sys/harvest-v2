"use client";
import * as React from "react";
import { SidebarProvider } from "@/components/ui/sidebar";

/**
 * The one desktop frame of both apps (founder, 22 Dec 2026): the sidebar or rail straight on the frame colour, the page as one rounded sheet; the styling is
 * `data-app-frame` in globals.css. `scroll`: the ministry shell's sheet scrolls inside itself ("pane"), the personal and community shells scroll the
 * document ("page"); `false` leaves a shell unframed (the community chat, which sizes itself to the screen). Layout reference: docs/ui-sources/desktop-frame.md.
 */
export function AppFrame({ scroll, ...props }: React.ComponentProps<typeof SidebarProvider> & { scroll: "pane" | "page" | false }) {
  return <SidebarProvider data-app-frame={scroll || undefined} {...props} />;
}
