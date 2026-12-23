"use client"

// The segmented tab strip the shared Tabs drew before every option row became chips (22 Dec 2026), kept only for the earlier menus' mode switcher,
// which keeps its look while those menus exist (HARVEST_UNIFIED_NAV=disabled). Delete with them. New screens use `ui/tabs`.
import * as React from "react"
import { cn } from "@/lib/utils"
import { Tabs as TabsPrimitive } from "radix-ui"

function SegmentedTabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" data-variant="default" className={cn(
    "group/tabs-list inline-flex w-fit max-w-full items-center justify-start overflow-x-auto rounded-lg p-0.5 text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden group-data-[orientation=horizontal]/tabs:h-8 group-data-[orientation=horizontal]/tabs:flex-nowrap group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col group-data-[orientation=vertical]/tabs:overflow-visible max-lg:group-data-[orientation=horizontal]/tabs:-my-1.5 max-lg:group-data-[orientation=horizontal]/tabs:h-11 max-lg:group-data-[orientation=horizontal]/tabs:py-1.5 max-lg:group-data-[orientation=horizontal]/tabs:rounded-[0.875rem] max-lg:group-data-[orientation=horizontal]/tabs:bg-clip-content max-lg:group-data-[orientation=horizontal]/tabs:px-0.5 bg-muted", className)} {...props} />
}

function SegmentedTabsTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  // The trigger is the touch target; the inner pill is what you see. Horizontal tabs show a compact 28px pill, and below 1024px the trigger
  // itself is 44px tall (negative margin, so the bar stays compact) so every tab keeps a full touch height.
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "group/tab relative inline-flex flex-none items-stretch justify-center gap-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground dark:text-muted-foreground dark:hover:text-foreground dark:data-[state=active]:text-foreground",
        "group-data-[orientation=horizontal]/tabs:h-7 max-lg:group-data-[orientation=horizontal]/tabs:-my-2 max-lg:group-data-[orientation=horizontal]/tabs:h-11 max-lg:group-data-[orientation=horizontal]/tabs:py-2",
        "group-data-[orientation=vertical]/tabs:min-h-7 group-data-[orientation=vertical]/tabs:w-full",
        className
      )}
      {...props}
    >
      <span
        data-slot="tabs-trigger-pill"
        className={cn(
          "relative inline-flex w-full items-center justify-center gap-[inherit] rounded-md border border-transparent px-2.5 transition-all group-data-[orientation=vertical]/tabs:justify-start group-data-[orientation=vertical]/tabs:py-1 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
          "group-focus-visible/tab:border-ring group-focus-visible/tab:ring-[3px] group-focus-visible/tab:ring-ring/50 group-focus-visible/tab:outline-1 group-focus-visible/tab:outline-ring",
          "group-data-[state=active]/tab:bg-background group-data-[state=active]/tab:shadow-sm dark:group-data-[state=active]/tab:border-input dark:group-data-[state=active]/tab:bg-input/30",
          "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:-bottom-px group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5"
        )}
      >
        {children}
      </span>
    </TabsPrimitive.Trigger>
  )
}

export { SegmentedTabsList, SegmentedTabsTrigger }
