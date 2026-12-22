"use client";
import { BellIcon } from "@/lib/phone-icons";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";

/**
 * The phone header's bell with its unread dot (kit indicator1). Loaded as its own chunk by the notifications button: the dot animates with
 * motion (about 120 kB unpacked), which nothing else in the ministry shell needs (Phase 8 speed). It still renders on the server.
 */
export function NotificationsBell({ unread }: { unread: boolean }) {
  return <Indicator shape="circle"><BellIcon aria-hidden="true" className="size-[18px] [[data-unified-phone]_&]:size-[21px] [[data-unified-phone]_&]:stroke-[1.75]" /><IndicatorBadge dot size="sm" tone="default" show={unread} position="top-right" data-unread-dot="" /></Indicator>;
}
