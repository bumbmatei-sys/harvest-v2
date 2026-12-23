/** Harvest-owned composition of the installed shadcn DropdownMenu and the shared round ••• button. Notes: docs/ui-sources.md. */
"use client";
import { Ellipsis, Pin, PinOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useHomePin } from "@/components/home/use-home-pin";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { HomePinKind } from "@/lib/home-pins";

/** A record's ••• in the header, on phone and desktop: Pin to Home, after the record's own actions (`children`, menu items). */
export function RecordPinMenu({ tenantId, kind, id, pinned, children }: { tenantId: string; kind: HomePinKind; id: string; pinned: boolean; children?: React.ReactNode }) {
  const shell = useTranslations("ComponentsAppShell"), pin = useHomePin(tenantId, kind, id, pinned);
  return <ShellHeaderPortal><div className="ms-auto flex">
    <DropdownMenu modal={false}><DropdownMenuTrigger asChild><PhoneRoundButton label={shell("phoneMoreActions")} data-record-more=""><Ellipsis aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">{children}
        <DropdownMenuItem className="min-h-11" data-pin-home="" disabled={pin.busy} onSelect={pin.toggle}>{pin.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pin.label}</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>
  </div></ShellHeaderPortal>;
}
