/* eslint-disable @next/next/no-img-element -- the cover comes from the catalogue's own private cover route; not optimisable */
"use client";
import { useState } from "react";
import { CalmCover } from "@/components/cards/calm-cover";
import type { CatalogKind } from "@/lib/catalog";
import { cn } from "@/lib/utils";

/**
 * A course or download cover where items are shown: the image when the item has one (`src`), otherwise, or when the image cannot be read, the shared
 * calm landscape, the same one for the same item everywhere (`seed` is its address). Decorative by default: the item's title is always next to it.
 */
export function CatalogCover({ src, kind, seed, className, alt = "", fallback }: { src: string | null; kind: CatalogKind; /** The item's address; without one (a new item) the kind picks the landscape. */ seed?: string; className?: string; alt?: string;
  /** Drawn instead of the landscape when there is no cover (the free app Home's tinted tile, FA-8). */ fallback?: React.ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return fallback ?? <CalmCover seed={seed || kind} className={cn("overflow-hidden", className)} />;
  return <img src={src} alt={alt} loading="lazy" data-catalog-cover-image="" className={cn("block object-cover", className)} onError={() => setFailed(src)} />;
}
