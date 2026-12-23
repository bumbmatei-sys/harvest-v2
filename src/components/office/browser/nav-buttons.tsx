/** Derived from Shadcn UI Kit item button-group15 (free), registry retrieved 2026-12-11, approved 2026-12-01 (Harvest Mobile M1; reuse for the Office browser approved 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useTranslations } from "next-intl";
import { ArrowLeftIcon, ArrowRightIcon, RotateCwIcon } from "lucide-react";
import { ButtonGroup } from "@/components/ui/button-group";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** Back, forward and reload: button-group15's outline icon buttons with tooltips, joined as one group; 44px on phones. */
export function BrowserNavButtons({ canBack, canForward, canReload, onBack, onForward, onReload, className }: {
  canBack: boolean; canForward: boolean; canReload: boolean; onBack: () => void; onForward: () => void; onReload: () => void; className?: string;
}) {
  const t = useTranslations("OfficeBrowser");
  const buttons = [
    { label: t("back"), icon: ArrowLeftIcon, enabled: canBack, run: onBack, id: "back" },
    { label: t("forward"), icon: ArrowRightIcon, enabled: canForward, run: onForward, id: "forward" },
    { label: t("reload"), icon: RotateCwIcon, enabled: canReload, run: onReload, id: "reload" },
  ];
  return (
    <ButtonGroup aria-label={t("title")} className={cn("shrink-0", className)}>
      {buttons.map(({ label, icon: Icon, enabled, run, id }) => (
        <Tooltip key={id}>
          <TooltipTrigger asChild>
            <Button type="button" variant="outline" size="icon" aria-label={label} disabled={!enabled} onClick={run} className="max-lg:size-11" data-testid={`browser-${id}`}>
              <Icon aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>{label}</p>
          </TooltipContent>
        </Tooltip>
      ))}
    </ButtonGroup>
  );
}
