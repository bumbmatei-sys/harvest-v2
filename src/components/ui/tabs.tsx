"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { GlassSelection } from "@/components/ui/glass-selection"
import { Tabs as TabsPrimitive } from "radix-ui"

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-[orientation=horizontal]:flex-col",
        className
      )}
      {...props}
    />
  )
}

// A row of tabs is a row of separate chips (founder, 22 Dec 2026; chip-look.ts): no box around it and no underline. Below 1024px each trigger is a
// 44px tap target around a 32px pill (negative margin, so the row stays 32px tall); from 1024px the pill is 36px.
const tabsListClass =
  "group/tabs-list relative inline-flex w-fit max-w-full items-center justify-start gap-1 overflow-x-auto bg-transparent text-muted-foreground [scrollbar-width:none] lg:gap-1.5 [&::-webkit-scrollbar]:hidden group-data-[orientation=horizontal]/tabs:h-9 group-data-[orientation=horizontal]/tabs:flex-nowrap group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col group-data-[orientation=vertical]/tabs:overflow-visible max-lg:group-data-[orientation=horizontal]/tabs:-my-1.5 max-lg:group-data-[orientation=horizontal]/tabs:h-11"

function TabsList({ className, children, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn(tabsListClass, className)} {...props}>
    <GlassSelection target='[data-slot="tabs-trigger-pill"]' className="bg-foreground/10" />
    {children}
  </TabsPrimitive.List>
}

function TabsTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  // The trigger is the touch target; the inner pill is what you see.
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "group/tab relative inline-flex flex-none items-stretch justify-center gap-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground dark:text-muted-foreground dark:hover:text-foreground dark:data-[state=active]:text-foreground",
        "group-data-[orientation=horizontal]/tabs:h-9 max-lg:group-data-[orientation=horizontal]/tabs:-my-1.5 max-lg:group-data-[orientation=horizontal]/tabs:h-11 max-lg:group-data-[orientation=horizontal]/tabs:py-1.5 max-lg:group-data-[orientation=horizontal]/tabs:text-xs",
        "group-data-[orientation=vertical]/tabs:min-h-9 group-data-[orientation=vertical]/tabs:w-full",
        className
      )}
      {...props}
    >
      <span
        data-slot="tabs-trigger-pill"
        className={cn(
          "relative inline-flex w-full items-center justify-center gap-[inherit] rounded-full border border-border bg-transparent px-[11px] transition-colors group-data-[orientation=vertical]/tabs:justify-start group-data-[orientation=vertical]/tabs:py-1 lg:px-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
          // The focus ring is drawn inside the pill, so a row that scrolls sideways never cuts it off.
          "group-focus-visible/tab:ring-2 group-focus-visible/tab:ring-ring group-focus-visible/tab:ring-inset",
          "group-hover/tab:bg-muted group-data-[state=active]/tab:bg-foreground/10"
        )}
      >
        {children}
      </span>
    </TabsPrimitive.Trigger>
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring/50", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
