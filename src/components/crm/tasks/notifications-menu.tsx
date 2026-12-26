"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { useMinistryBell } from "@/components/notifications/ministry-notifications";
import { Button } from "@/components/ui/button";

/** The desktop header's bell: a dot when something is unread, opening the same notifications sheet as the phone (a centred dialog here). */
export function NotificationsMenu({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Tasks");
  const [open, setOpen] = useState(false);
  const bell = useMinistryBell(tenantId, open, setOpen);
  const label = bell.unread ? t("notificationsUnread", { count: bell.unread }) : t("notifications");
  return <>
    <Button variant="ghost" size="icon-responsive" className="relative" aria-label={label} aria-haspopup="dialog" onClick={() => { setOpen(true); void bell.load(); }}>
      <Bell aria-hidden="true" />{bell.unread > 0 && <span aria-hidden="true" data-unread-dot="" className="absolute top-1 right-1 size-2 rounded-full bg-primary" />}
    </Button>
    {bell.sheet}
  </>;
}
