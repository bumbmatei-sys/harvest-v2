/** Derived from Shadcn UI Kit item form-layout15 (premium), registry retrieved 2026-11-21, approved 2026-11-21 (CRM forms builder). Local changes: docs/ui-sources.md. */
"use client";
import { CloudUploadIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The kit's dashed upload button look (icon in a circle, title, hint). Without `htmlFor` it is inert and only shows where a file would go; with `htmlFor`
 * it is the label of that file input, so tapping it opens the file picker (the CRM import on a phone). The input keeps its own name and focus ring.
 */
export function DropZone({ title, hint, htmlFor, className }: { title: string; hint: string; htmlFor?: string; className?: string }) {
  const Root = htmlFor ? "label" : "div";
  return (
    <Root {...(htmlFor ? { htmlFor, "aria-hidden": true } : { "aria-disabled": true })} data-drop-zone=""
      className={cn("flex h-auto flex-col items-center gap-3 rounded-2xl border border-dashed bg-transparent px-4 py-6 text-center font-normal lg:flex-row lg:gap-3 lg:rounded-[12px] lg:py-3 lg:text-start", htmlFor ? "min-h-11 cursor-pointer hover:bg-accent/40 [:focus-visible+&]:ring-[3px] [:focus-visible+&]:ring-ring/50" : "opacity-80", className)}>
      <span className="bg-muted flex size-10 items-center justify-center rounded-full border">
        <CloudUploadIcon className="size-4" aria-hidden="true" />
      </span>
      <span className="space-y-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="text-muted-foreground block text-xs">{hint}</span>
      </span>
    </Root>
  );
}
