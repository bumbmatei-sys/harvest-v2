"use client"

import * as React from "react"
import { useHydrated } from "@/hooks/use-hydrated"
import { cn } from "@/lib/utils"

function Input({ className, type, readOnly, ...props }: React.ComponentProps<"input">) {
  const hydrated = useHydrated()
  // The page is seen before it is ready, and then the box takes the app's own value: words typed early would be lost, so a search the app controls
  // waits. A form's own search (no value) keeps its words and is left alone.
  const early = !hydrated && type === "search" && props.value !== undefined
  return (
    <input
      type={type}
      readOnly={readOnly || early}
      data-slot="input"
      className={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
        type === "search" ? "shadow-search" : "shadow-xs",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...props}
    />
  )
}

export { Input }
