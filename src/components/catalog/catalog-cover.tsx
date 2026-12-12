/* eslint-disable @next/next/no-img-element -- the cover comes from the catalogue's own private cover route; not optimisable */
"use client";
import { useState } from "react";
import { CatalogTypeArt } from "@/components/catalog/catalog-type-art";
import type { CatalogKind } from "@/lib/catalog";
import { cn } from "@/lib/utils";

/**
 * A course or download cover where items are shown: the image when the item has one (`src`), otherwise, or when the image cannot be read, the type art
 * that stood in before covers existed. Decorative by default: the item's title is always next to it.
 */
export function CatalogCover({ src, kind, className, alt = "", fallback }: { src: string | null; kind: CatalogKind; className?: string; alt?: string;
  /** Drawn instead of the type art when there is no cover (the free app Home's tinted tile, FA-8). */ fallback?: React.ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return fallback ?? <CatalogTypeArt kind={kind} variant="cover" className={className} />;
  return <img src={src} alt={alt} loading="lazy" data-catalog-cover-image="" className={cn("block object-cover", className)} onError={() => setFailed(src)} />;
}
