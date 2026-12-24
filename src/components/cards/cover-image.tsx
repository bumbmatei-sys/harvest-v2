/** Harvest-owned: a picture that gives way to the calm landscape when it cannot be read, so a card never shows an empty grey box. No kit code. */
/* eslint-disable @next/next/no-img-element -- same-origin file routes and signed redirects: no optimizer */
"use client";
import { useState, type ComponentProps } from "react";
import { CalmCover } from "@/components/cards/calm-cover";

export function CoverImage({ src, seed, alt = "", className, ...rest }: Omit<ComponentProps<"img">, "src"> & { src: string; /** The item's address: it picks the landscape. */ seed: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <CalmCover seed={seed} className="absolute inset-0" />;
  // A picture that failed before the page woke up fires no event any more, so it is looked at once when it appears.
  return <img {...rest} src={src} alt={alt} className={className} onError={() => setFailed(src)} ref={(node) => { if (node?.complete && node.naturalWidth === 0) setFailed(src); }} />;
}
