/** "Leave course" in a course's "…" (founder, 25 Dec 2026): the stock DropdownMenu and AlertDialog, the phone round button (button-group15). No new kit code. */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ellipsis, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { removeCourseOfflineFiles } from "@/lib/offline-files";

export function LeaveCourse({ slug, userId, phone = false, closed = false }: { slug: string; userId: string; phone?: boolean; /** It has a price now, so it cannot be joined again. */ closed?: boolean }) {
  const t = useTranslations("CatalogPublic.leave"), router = useRouter();
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const leave = async () => {
    setBusy(true); setFailed(false);
    const response = await fetch(`/api/catalog/${slug}/enrolment`, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) { setBusy(false); setFailed(true); return; }
    await removeCourseOfflineFiles(userId, slug);
    router.replace("/account/learning");
    router.refresh();
  };
  const trigger = phone
    ? <PhoneRoundButton label={t("more")} data-course-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>
    : <Button variant="outline" size="sm" className="size-11" aria-label={t("more")} data-course-more=""><Ellipsis aria-hidden="true" /></Button>;
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => { setFailed(false); setAsking(true); }}><LogOut aria-hidden="true" />{t("action")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <AlertDialog open={asking} onOpenChange={(open) => { if (!busy) setAsking(open); }}>
      <AlertDialogContent data-leave-course="">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("question")}</AlertDialogTitle>
          <AlertDialogDescription>{t(closed ? "keptClosed" : "kept")}</AlertDialogDescription>
        </AlertDialogHeader>
        {failed && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={busy}>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11" disabled={busy} onClick={(event) => { event.preventDefault(); void leave(); }}>{t("action")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
