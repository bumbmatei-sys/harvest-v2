/** Harvest-owned drawing (founder, offline-reader): a file as a small book. The picture is the item's cover or the PDF's first page; without one, the title on a quiet ground. */
"use client";
import { ResourceIcon } from "@/components/library/resource-parts";
import type { MyResource } from "@/lib/my-resources";
import { cn } from "@/lib/utils";

export function FileCover({ resource, cover, size }: { resource: Pick<MyResource, "mime" | "name">; cover?: string; size: "small" | "big" }) {
  const big = size === "big";
  if (cover) return <span aria-hidden="true" className={cn("block shrink-0 overflow-hidden rounded-[5px_9px_9px_5px] bg-card shadow-soft", big ? "h-[238px] w-44" : "h-[62px] w-[46px]")} data-file-cover="picture">
    {/* eslint-disable-next-line @next/next/no-img-element -- a picture drawn on the device (or kept with the copy): next/image cannot load it */}
    <img src={cover} alt="" draggable={false} className="size-full object-cover object-top" /></span>;
  return <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center bg-[var(--initials-blue-bg)] text-[var(--initials-blue)]", big ? "h-[238px] w-44 rounded-[5px_9px_9px_5px] shadow-soft" : "size-[46px] rounded-2xl")} data-file-cover="icon">
    <ResourceIcon resource={resource} className={big ? "size-12" : "size-5"} /></span>;
}
