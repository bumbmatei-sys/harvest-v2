/** Harvest-owned composition of the installed shadcn Button. Notes: docs/ui-sources.md. */
"use client";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestCustomizeHome } from "./customize-home-event";

/** Customize Home on the desktop title line; phones keep the button at the end of the Home. */
export function CustomizeHomeButton({ label }: { label: string }) {
  return <Button type="button" variant="outline" className="h-11 rounded-full px-4 max-lg:hidden" data-home-customize-button="" onClick={requestCustomizeHome}>
    <SlidersHorizontal aria-hidden="true" />{label}</Button>;
}
