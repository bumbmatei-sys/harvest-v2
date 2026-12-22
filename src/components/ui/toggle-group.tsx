"use client"
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"
import { GlassSelection } from "@/components/ui/glass-selection"

// Each item is its own chip (founder, 22 Dec 2026; chip-look.ts). The visible pill is the ::before: 32px inside a 44px target below 1024px, 36px
// from 1024px. An item with only an icon is a round button.
const toggleGroupItemVariants = cva(
  "relative isolate inline-flex shrink-0 items-center justify-center gap-2 rounded-full border-0 bg-transparent text-sm font-medium whitespace-nowrap text-foreground outline-none transition-colors before:absolute before:inset-x-0 before:inset-y-1.5 before:-z-10 before:rounded-full before:border before:border-border before:transition-colors hover:before:bg-muted focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 data-[state=on]:before:bg-foreground/10 lg:before:inset-y-0 has-[>svg:only-child]:px-0 has-[>svg:only-child]:before:inset-x-1.5 lg:has-[>svg:only-child]:before:inset-x-0 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      // `outline` looks the same as the default (every option row is one chip look). `filled` (5 Dec 2026) fills the chosen chip in the primary colour, for a
      // choice that must read at a glance in light and dark (Settings > Members access levels, a minister's roles).
      variant: { default: "", outline: "", filled: "data-[state=on]:text-primary-foreground data-[state=on]:before:border-primary data-[state=on]:before:bg-primary hover:data-[state=on]:before:bg-primary" },
      // 44px targets below 1024px, the same rule as Button's responsive sizes.
      size: {
        default: "h-11 min-w-11 px-3 lg:h-9 lg:min-w-9",
        sm: "h-11 min-w-11 px-2.5 lg:h-8 lg:min-w-8",
        lg: "h-11 min-w-11 px-4 lg:h-10 lg:min-w-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

type ItemVariants = VariantProps<typeof toggleGroupItemVariants>
const ToggleGroupContext = React.createContext<ItemVariants & { spacing: number }>({ size: "default", variant: "default", spacing: 0 })

function ToggleGroup({
  className, variant, size, spacing = 0, children, ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root> & ItemVariants & { spacing?: number }) {
  return (
    <ToggleGroupPrimitive.Root
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-spacing={spacing}
      className={cn("group/toggle-group relative flex w-fit max-w-full flex-wrap items-center", className)}
      {...props}
      // Items are never joined: there is always room between them.
      style={{ gap: `${Math.max(spacing, 1.5) * 0.25}rem`, ...props.style }}
    >
      <ToggleGroupContext.Provider value={{ variant, size, spacing }}>
        {/* One glides between single choices; several chosen, or a filled choice, keep their own fill. */}
        {props.type === "single" && variant !== "filled" && <GlassSelection className="bg-foreground/10" />}
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive.Root>
  )
}

function ToggleGroupItem({
  className, children, variant, size, ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item> & ItemVariants) {
  const context = React.useContext(ToggleGroupContext)
  const resolvedVariant = context.variant ?? variant, resolvedSize = context.size ?? size
  return (
    <ToggleGroupPrimitive.Item
      data-slot="toggle-group-item"
      data-variant={resolvedVariant}
      data-size={resolvedSize}
      data-spacing={context.spacing}
      className={cn(toggleGroupItemVariants({ variant: resolvedVariant, size: resolvedSize }), className)}
      {...props}
    >
      {children}
    </ToggleGroupPrimitive.Item>
  )
}

export { ToggleGroup, ToggleGroupItem, toggleGroupItemVariants }
