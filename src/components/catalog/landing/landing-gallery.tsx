/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/[id]/product-image-gallery.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";

import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import type { CatalogKind } from "@/lib/catalog";
import { cn } from "@/lib/utils";

/**
 * The landing's images: the cover, then the about photo when there is one. Two images get the kit's main slider with arrows and the thumbnail row under it
 * (on the shared embla carousel, not swiper); one image is shown plain; none shows the course or download art.
 */
export default function LandingGallery({ images, kind, seed, className }: { images: string[]; kind: CatalogKind; seed: string; className?: string }) {
  const t = useTranslations("CatalogLanding.gallery");
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(0);

  React.useEffect(() => {
    if (!api) return;
    const select = () => setCurrent(api.selectedScrollSnap());
    select();
    api.on("select", select);
    return () => { api.off("select", select); };
  }, [api]);

  if (images.length < 2) return <CatalogCover src={images[0] ?? null} kind={kind} seed={seed} className={cn("aspect-video h-auto w-full rounded-xl border", className)} />;

  return (
    <div className={cn("space-y-4", className)} data-slot="landing-gallery">
      <Carousel setApi={setApi} opts={{ loop: true }} aria-label={t("label")}>
        <CarouselContent>
          {images.map((image, key) => (
            <CarouselItem key={key} aria-roledescription="slide" aria-label={t("slide", { index: key + 1, count: images.length })}>
              <CatalogCover
                src={image}
                kind={kind}
                className="aspect-video h-auto w-full rounded-lg border"
                alt={t(key === 0 ? "cover" : "photo")}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious className="left-3" />
        <CarouselNext className="right-3" />
      </Carousel>
      <div className="mt-2 grid grid-cols-4 gap-2.5">
        {images.map((image, key) => (
          <button key={key} type="button" className="group min-h-11 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            aria-label={t("show", { index: key + 1, count: images.length })} aria-current={current === key ? "true" : undefined} onClick={() => api?.scrollTo(key)}>
            <span className={cn("block overflow-hidden rounded-lg border opacity-70", current === key && "border-primary opacity-100!")}>
              <CatalogCover src={image} kind={kind} className="aspect-video w-full" />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
