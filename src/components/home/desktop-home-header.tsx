/** Harvest-owned composition of the installed shadcn Button and Tooltip. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { Bell, Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { requestCustomizeHome } from "./customize-home-event";

const action = "size-11 rounded-full";

/** Desktop Home's header line: the greeting, then Customize Home and the bell as two buttons of one size, each named by its tooltip. */
export function DesktopHomeHeader({ title, description, bellLabel, unread }: { title: string; description: string; bellLabel: string; unread: number }) {
  const t = useTranslations("PersonalHome.body");
  return <div data-home-header="" className="hidden items-center gap-2 lg:flex">
    <div className="min-w-0 flex-1">
      <h2 className="text-xl font-medium tracking-tight break-words">{title}</h2>
      <p className="text-muted-foreground text-sm">{description}</p>
    </div>
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild><Button type="button" variant="outline" size="icon" className={action} aria-label={t("customizeHome")} data-home-customize-button="" onClick={requestCustomizeHome}><Settings2 aria-hidden="true" /></Button></TooltipTrigger>
        <TooltipContent>{t("customizeHome")}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild><Button asChild variant="outline" size="icon" className={action}><Link href="/account/notifications" prefetch={false} aria-label={bellLabel} data-home-header-bell="">
          <Indicator shape="circle"><Bell aria-hidden="true" /><IndicatorBadge dot size="sm" tone="default" show={unread > 0} position="top-right" data-unread-dot="" /></Indicator>
        </Link></Button></TooltipTrigger>
        <TooltipContent>{bellLabel}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  </div>;
}
