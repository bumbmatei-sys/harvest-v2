/** Harvest-owned composition, no kit code of its own: the round button is button-group15's PhoneRoundButton (approved 2026-12-01), the unread dot is indicator1 (approved 2026-12-03), the sheet is the shared NotificationSheet. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { BellIcon } from "@/lib/phone-icons";
import { useTranslations } from "next-intl";
import { useMinistryBell } from "@/components/notifications/ministry-notifications";
import { PhoneRoundButton } from "./create-button";

// The bell's animated dot needs motion, which nothing else in the shell does: it loads as its own chunk (Phase 8 speed), still rendered on the server.
// Until it arrives the plain bell, which comes with the header, stands in, so the round button is never empty.
const NotificationsBell = dynamic(() => import("./notifications-bell").then((module) => module.NotificationsBell), {
  loading: () => <BellIcon aria-hidden="true" className="size-[18px] [[data-unified-phone]_&]:size-[21px] [[data-unified-phone]_&]:stroke-[1.75]" />,
});

const OPEN_NOTIFICATIONS = "hv:open-notifications";
/** Opens the member's notifications from elsewhere in the shell (the account sheet's Notifications row). */
export function requestNotifications() { window.dispatchEvent(new Event(OPEN_NOTIFICATIONS)); }

/** The phone header's bell: a dot when something is unread, opening the shared notifications sheet. Phones only; desktop has its own button. */
export function PhoneNotifications({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Tasks");
  const [open, setOpen] = useState(false);
  useEffect(() => { const show = () => setOpen(true); window.addEventListener(OPEN_NOTIFICATIONS, show); return () => window.removeEventListener(OPEN_NOTIFICATIONS, show); }, []);
  const bell = useMinistryBell(tenantId, open, setOpen);
  return <>
    <PhoneRoundButton plain label={bell.unread ? t("notificationsUnread", { count: bell.unread }) : t("notifications")} data-phone-notifications="" className="ms-auto lg:hidden"
      onClick={() => { setOpen(true); void bell.load(); }}>
      <NotificationsBell unread={bell.unread > 0} />
    </PhoneRoundButton>
    {bell.sheet}
  </>;
}
