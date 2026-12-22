/** Derived from Shadcn UI Kit item image-popup1 (premium), registry retrieved 2026-12-12, approved 2026-12-12 (FA-9 in-app only files). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Dialog as DialogPrimitive } from "radix-ui";
import { XIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { cn } from "@/lib/utils";

type ImagePopupImage = {
  src: string;
  alt: string;
};

const zooms = [1, 1.5, 2, 3];

/**
 * One image of a course or product file, full screen with zoom (FA-9): the kit's thumbnail trigger (`cursor-zoom-in`, hover fade) opens a blurred
 * full-screen backdrop with the image fitted, the round Close button top right and, at the bottom, zoom out and zoom in as a ButtonGroup (the
 * button-group15 pattern); a zoomed image scrolls inside the screen. Kit changes: the kit's `@ui-sdk` dialog and carousel (not installed in Harvest)
 * become the radix Dialog with one image (Harvest shows one file at a time), so the carousel, its arrows and counter and the thumbnail-to-full-screen
 * flight are left out; zoom buttons are added. The image cannot be dragged out and has no context menu: the file stays inside Harvest.
 */
function ImagePopup({ image, className, imageClassName, children }: { image: ImagePopupImage; className?: string; imageClassName?: string; children?: React.ReactNode }) {
  const t = useTranslations("FileViewer");
  const [zoom, setZoom] = React.useState(0);
  const scale = zooms[zoom];
  return (
    <DialogPrimitive.Root onOpenChange={(open) => { if (!open) setZoom(0); }}>
      <DialogPrimitive.Trigger
        aria-label={t("viewImage", { name: image.alt })}
        data-image-popup-trigger=""
        className={cn(
          "group/trigger relative block overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 cursor-zoom-in",
          className,
        )}
      >
        {children ??
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image.src}
            alt=""
            draggable={false}
            onContextMenu={(event) => event.preventDefault()}
            className={cn(
              "size-full object-contain transition-opacity duration-300 group-hover/trigger:opacity-85 motion-reduce:transition-none",
              imageClassName,
            )}
          />}
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 m-0 bg-background/70 backdrop-blur-xl transition-[opacity,backdrop-filter] duration-400 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:transition-none" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-image-popup=""
          className="group/popup fixed inset-0 z-50 m-0 flex size-full max-h-none max-w-none flex-col overflow-hidden bg-transparent p-0 text-foreground outline-none data-[state=open]:animate-in data-[state=open]:zoom-in-95 data-[state=open]:fade-in-0"
        >
          <DialogPrimitive.Title className="sr-only">{image.alt}</DialogPrimitive.Title>
          <div tabIndex={0} role="region" aria-label={image.alt} className="min-h-0 flex-1 overflow-auto overscroll-contain outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-image-popup-stage="">
            <div className={cn("flex min-h-full min-w-full items-center-safe justify-center-safe px-4 pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-20 sm:py-16", scale > 1 && "w-max")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.src}
                alt={image.alt}
                draggable={false}
                onContextMenu={(event) => event.preventDefault()}
                data-image-popup-image=""
                data-zoom={scale}
                style={scale > 1 ? { width: `${scale * 100}vw`, maxWidth: "none" } : undefined}
                className={cn("max-w-full rounded-xl bg-muted object-contain shadow-2xl select-none", scale === 1 && "max-h-[calc(100dvh-10rem)]")}
              />
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-end gap-4 p-4 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-6">
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="secondary" size="icon-lg" aria-label={t("close")} className="pointer-events-auto size-11 rounded-full shadow-sm">
                <XIcon aria-hidden="true" />
              </Button>
            </DialogPrimitive.Close>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <ButtonGroup className="pointer-events-auto rounded-full shadow-sm" aria-label={t("zoom")}>
              <Button type="button" variant="secondary" className="size-11 rounded-l-[22px]" aria-label={t("zoomOut")} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
                <ZoomOutIcon aria-hidden="true" />
              </Button>
              <Button type="button" variant="secondary" className="size-11 rounded-r-[22px]" aria-label={t("zoomIn")} disabled={zoom === zooms.length - 1} onClick={() => setZoom(zoom + 1)}>
                <ZoomInIcon aria-hidden="true" />
              </Button>
            </ButtonGroup>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export { ImagePopup, type ImagePopupImage };
