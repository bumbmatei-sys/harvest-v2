"use client"

import { AspectRatio as AspectRatioPrimitive } from "radix-ui"

// Stock shadcn aspect-ratio (the radix primitive, as published; docs/ui-sources).
function AspectRatio({ ...props }: React.ComponentProps<typeof AspectRatioPrimitive.Root>) {
  return <AspectRatioPrimitive.Root data-slot="aspect-ratio" {...props} />
}

export { AspectRatio }
