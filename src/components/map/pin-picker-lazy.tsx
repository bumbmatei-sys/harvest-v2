"use client";

import dynamic from "next/dynamic";

/** The map library loads only when a pin picker opens. */
export const LazyPinPicker = dynamic(() => import("./pin-picker"), { ssr: false });
