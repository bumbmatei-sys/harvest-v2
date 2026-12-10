/** Derived from Shadcn UI Kit item banner1 (free), registry retrieved 2026-12-09, approved 2026-12-09 (event check-in offline bar). Kit code; local changes: docs/ui-sources.md. */
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const bannerVariants = cva(
  "group/banner flex w-full items-center gap-3 px-4 py-2.5 text-sm",
  {
    variants: {
      variant: {
        default: "border-b bg-background text-foreground",
        muted: "bg-muted text-foreground",
        inverted: "bg-primary text-primary-foreground",
        outline: "border bg-background text-foreground",
        success: "bg-success-tint text-foreground",
        warning: "bg-warning-tint text-foreground",
        destructive: "bg-destructive/10 text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** A full-width bar. Not dismissible here (Harvest uses it for states such as offline, which end on their own), so the kit's collapsible and stored dismissal are left out. */
function Banner({
  variant = "default",
  className,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof bannerVariants>) {
  return (
    <div
      data-slot="banner"
      data-variant={variant}
      className={cn(bannerVariants({ variant }), className)}
      {...props}
    />
  );
}

function BannerIcon({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      data-slot="banner-icon"
      className={cn(
        "text-muted-foreground flex shrink-0 items-center [&_svg]:size-4",
        "group-data-[variant=inverted]/banner:text-primary-foreground",
        "group-data-[variant=success]/banner:text-success group-data-[variant=warning]/banner:text-warning group-data-[variant=destructive]/banner:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

function BannerContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="banner-content"
      className={cn(
        "flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5",
        className,
      )}
      {...props}
    />
  );
}

function BannerTitle({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="banner-title"
      className={cn("font-medium", className)}
      {...props}
    />
  );
}

function BannerDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="banner-description"
      className={cn(
        "text-muted-foreground",
        "group-data-[variant=inverted]/banner:text-primary-foreground/70 group-data-[variant=destructive]/banner:text-destructive/80",
        className,
      )}
      {...props}
    />
  );
}

export {
  Banner,
  BannerContent,
  BannerDescription,
  BannerIcon,
  BannerTitle,
  bannerVariants,
};
