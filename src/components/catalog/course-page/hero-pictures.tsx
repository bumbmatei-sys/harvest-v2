/** Harvest-owned: the course page's pictures as a swipe with dots, on the installed shadcn Carousel. No kit code. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "@/components/ui/carousel";

export function HeroPictures({ images, className }: { images: string[]; className: string }) {
  const t = useTranslations("CatalogLanding.gallery");
  const [api, setApi] = useState<CarouselApi>(), [current, setCurrent] = useState(0);
  useEffect(() => {
    if (!api) return;
    const select = () => setCurrent(api.selectedScrollSnap());
    select();
    api.on("select", select);
    return () => { api.off("select", select); };
  }, [api]);
  return <div className={`relative overflow-hidden bg-muted ${className}`} data-course-pictures="">
    <Carousel setApi={setApi} opts={{ loop: true }} aria-label={t("label")} className="h-full [&>div]:h-full">
      <CarouselContent className="h-full">
        {images.map((image, index) => <CarouselItem key={image} className="relative h-full" aria-roledescription="slide" aria-label={t("slide", { index: index + 1, count: images.length })}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a signed redirect from the server, not optimisable */}
          <img src={image} alt={t(index === 0 ? "cover" : "photo")} className="size-full object-cover" {...(index === 0 ? { "data-catalog-cover-image": "" } : {})} />
        </CarouselItem>)}
      </CarouselContent>
    </Carousel>
    <div className="absolute inset-x-0 bottom-7 flex justify-center lg:bottom-2">
      {images.map((image, index) => <button key={image} type="button" data-round="" className="flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        aria-label={t("show", { index: index + 1, count: images.length })} aria-current={current === index ? "true" : undefined} onClick={() => api?.scrollTo(index)}>
        <span aria-hidden="true" className={`size-2 rounded-full shadow-soft ${current === index ? "bg-card" : "bg-card/55"}`} />
      </button>)}
    </div>
  </div>;
}
