"use client";

import dynamic from "next/dynamic";

/** The map library loads only on a church page that has a pin to show. */
export const LazyChurchMap = dynamic(() => import("./church-map-preview"), { ssr: false });
