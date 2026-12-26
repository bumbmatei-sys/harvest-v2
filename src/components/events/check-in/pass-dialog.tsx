"use client";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useTakesPlace } from "@/components/reader-zone";
import { QrCode } from "lucide-react";
import QRCode from "qrcode";
import { getCheckInPass } from "@/lib/event-checkin/client";
import { qrExportColors } from "@/lib/theme-registry";
import type { CheckInPass } from "@/lib/event-checkin/contract";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Skeleton } from "@/components/ui/skeleton";

/** The pass as one SVG path (quiet zone of four modules). Dark on white in every theme (the HC-03 QR export colours): a scanner needs the contrast, so no theme colour applies here. */
export function PassCode({ token, label }: { token: string; label: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(token, { errorCorrectionLevel: "Q" });
    let d = "";
    for (let row = 0; row < modules.size; row += 1) for (let column = 0; column < modules.size; column += 1) if (modules.get(row, column)) d += `M${column + 4} ${row + 4}h1v1h-1z`;
    return { size: modules.size + 8, path: d };
  }, [token]);
  return <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto aspect-square w-full max-w-72 rounded-xl" style={{ background: qrExportColors.background }} data-pass-code="">
    <path d={path} fill={qrExportColors.standardInk} />
  </svg>;
}

/**
 * "My pass" on an event the member is going to: the signed pass from GET .../pass, read when the dialog opens and kept in memory only
 * (never stored on the device). Staff scan it at the door.
 */
export function PassButton({ tenantId, eventId, title, timeZone }: { tenantId: string; eventId: string; title: string; /** Where the event takes place. */ timeZone: string }) {
  const t = useTranslations("CheckIn"), common = useTranslations("ComponentsAppShell"), takesPlace = useTakesPlace();
  const [open, setOpen] = useState(false);
  const [pass, setPass] = useState<CheckInPass | null>(null);
  const [failure, setFailure] = useState<"offline" | "unavailable" | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getCheckInPass(tenantId, eventId).then((result) => {
      if (!live) return;
      if (result.ok) setPass(result.data); else { setPass(null); setFailure(result.status === 0 ? "offline" : "unavailable"); }
    });
    return () => { live = false; };
  }, [eventId, open, tenantId]);
  return <>
    <Button type="button" variant="outline" className="min-h-11" onClick={() => { setPass(null); setFailure(null); setOpen(true); }}><QrCode aria-hidden="true" />{t("myPass")}</Button>
    <PhoneSheet open={open} onOpenChange={(next) => { setOpen(next); if (!next) setPass(null); }}>
      {open && <PhoneSheetContent title={t("passTitle")} closeLabel={common("phoneBack")} className="overflow-y-auto" data-pass-dialog="">
        <div className="flex flex-col gap-3">
          {pass && <p className="text-center text-sm text-muted-foreground">{t("passValid", { time: takesPlace(pass.expiresAt, timeZone) })}</p>}
          {pass && <PassCode token={pass.token} label={t("passQr", { title })} />}
          {!pass && !failure && <Skeleton className="mx-auto aspect-square w-full max-w-72 rounded-xl" />}
          {failure && <Alert role="alert"><AlertDescription>{t(failure === "offline" ? "passOffline" : "passUnavailable")}</AlertDescription></Alert>}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </>;
}
