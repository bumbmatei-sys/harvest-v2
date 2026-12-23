/** Harvest-owned composition of the installed shadcn Button and Tooltip. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { Bell, Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PersonalNotificationsSheet } from "@/components/notifications/personal-notifications-sheet";
import { requestCustomizeHome } from "./customize-home-event";

const action = "size-11 rounded-full";

/** Desktop Home's header line: the greeting, then Customize Home and the bell as two buttons of one size, each named by its tooltip. */
export function DesktopHomeHeader({ title, description, bellLabel, unread }: { title: string; description: string; bellLabel: string; unread: number }) {
  const t = useTranslations("PersonalHome.body");
  const [notices, setNotices] = useState(false), [dot, setDot] = useState(unread);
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
        <TooltipTrigger asChild><Button type="button" variant="outline" size="icon" className={action} aria-label={bellLabel} aria-haspopup="dialog" data-home-header-bell="" onClick={() => setNotices(true)}>
          <Indicator shape="circle"><Bell aria-hidden="true" /><IndicatorBadge dot size="sm" tone="default" show={dot > 0} position="top-right" data-unread-dot="" /></Indicator>
        </Button></TooltipTrigger>
        <TooltipContent>{bellLabel}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
    <PersonalNotificationsSheet open={notices} onOpenChange={setNotices} onUnread={setDot} />
  </div>;
}
