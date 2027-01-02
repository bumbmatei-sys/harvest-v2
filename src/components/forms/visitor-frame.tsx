/**
 * Harvest-owned: the visitor's screen of a form address (docs/design/reference/form-page). A calm landscape, on a phone a round sheet over it and on a
 * computer one white card over its edge. The drawings give the sizes: thank you and "not open" carry a picture half over the edge, the form a logo.
 */
import { MadeWithHarvest, wheat } from "@/components/brand/made-with-harvest";
import type { CSSProperties, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CalmCover, type CalmCoverVariant } from "@/components/cards/calm-cover";
import { FormCover } from "@/components/forms/public-form";
import type { FormDefinition } from "@/lib/crm-forms";
import { cn } from "@/lib/utils";

/** The height of the landscape on a phone and on a computer, and how far the card starts above its edge. */
const sizes = {
  thanks: { phone: 330, wide: 440, lift: 110, padding: "pt-24 sm:pt-33" },
  closed: { phone: 360, wide: 440, lift: 110, padding: "pt-23 sm:pt-33" },
  form: { phone: 220, wide: 300, lift: 100, padding: "pt-13 sm:pt-15" },
} as const;

export function VisitorFrame({ screen, variant = "sea", cover = "none", coverUrl = null, over, embedded = false, children }: {
  screen: keyof typeof sizes; variant?: CalmCoverVariant; /** The form's own cover, shown in the landscape's place. */ cover?: FormDefinition["cover"];
  /** An uploaded cover picture, shown in place of the preset gradient and default landscape. */ coverUrl?: string | null;
  /** What stands half over the sheet's edge: a picture or a logo. */ over?: ReactNode;
  /** Inside the editor: the phone layout in a rounded card, at any window width. */ embedded?: boolean; children: ReactNode;
}) {
  const t = useTranslations("HostedForm"), size = sizes[screen];
  const style = { "--cover": `${size.phone}px`, "--cover-wide": `${size.wide}px`, "--lift": `${size.lift}px` } as CSSProperties;
  const land = (crop: "top" | "middle", className?: string) => <CalmCover seed="" variant={variant} crop={crop} className={className} />;
  return <div className={cn("relative flex flex-col bg-background", embedded ? "overflow-hidden rounded-3xl shadow-soft" : "min-h-dvh sm:bg-muted dark:sm:bg-background")} style={style} data-visitor={screen}>
    <div className={cn("absolute inset-x-0 top-0 h-(--cover) overflow-hidden", !embedded && "sm:h-(--cover-wide)")} data-visitor-cover="">
      {coverUrl
        // eslint-disable-next-line @next/next/no-img-element -- served from our own private/public form media route
        ? <img src={coverUrl} alt="" className="size-full object-cover" data-form-cover-image="" />
        : cover !== "none" ? <FormCover cover={cover} className="h-full rounded-none sm:h-full" /> : embedded ? land("top") : <>{land("top", "sm:hidden")}{land("middle", "hidden sm:block")}</>}
    </div>
    <div className={cn("relative mt-[calc(var(--cover)-34px)] flex-1 rounded-t-[34px] bg-background px-6 pb-8", !embedded && "sm:mx-auto sm:mt-[calc(var(--cover-wide)-var(--lift))] sm:w-130 sm:flex-none sm:rounded-[34px] sm:bg-card sm:px-12 sm:pb-11 sm:shadow-xl", size.padding)}>
      {over && <div className={cn("absolute inset-x-0 flex justify-center", screen === "form" ? "-top-10" : "-top-43 sm:-top-34")}>{over}</div>}
      {children}
    </div>
    <p className="mt-auto px-4 py-6 text-center text-[13px] text-muted-foreground"><MadeWithHarvest>{t.rich("madeWith", { wheat })}</MadeWithHarvest></p>
  </div>;
}
