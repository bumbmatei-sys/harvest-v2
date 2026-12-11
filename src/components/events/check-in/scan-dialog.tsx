"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ActResult } from "./use-check-in";

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
const detectorClass = () => (typeof window === "undefined" ? null : ((window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector ?? null));

/**
 * Scan a member's pass: the browser's own barcode reader on the camera picture where the browser has one (no added library), and the
 * pass code typed in otherwise. The camera stream stops when the dialog closes. The code is only sent; it is never stored except as
 * part of a check-in that waits to be sent while offline.
 */
export function ScanDialog({ open, onOpenChange, onCode }: { open: boolean; onOpenChange: (open: boolean) => void; onCode: (code: string) => Promise<ActResult> }) {
  const t = useTranslations("CheckIn");
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-md" data-scan-dialog="">
      <DialogHeader><DialogTitle>{t("scanTitle")}</DialogTitle></DialogHeader>
      <ScanPanel onCode={onCode} />
    </DialogContent>
  </Dialog>;
}

const cameraPossible = () => Boolean(detectorClass() && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia);

/** Mounted while the dialog is open, so each opening starts with an empty code and a fresh camera. */
function ScanPanel({ onCode }: { onCode: (code: string) => Promise<ActResult> }) {
  const t = useTranslations("CheckIn");
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "off">(() => (cameraPossible() ? "starting" : "off"));
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function submit(value: string) {
    const token = value.trim();
    if (!token || busyRef.current) return;
    busyRef.current = true; setBusy(true); setResult(null);
    try {
      const outcome = await onCode(token);
      if (outcome.kind === "done") setResult({ tone: "ok", text: outcome.record.name ? t("passCheckedIn", { name: outcome.record.name }) : t("passCheckedInUnnamed") });
      else if (outcome.kind === "queued") setResult({ tone: "ok", text: t("waitingCount", { count: 1 }) });
      else if (outcome.kind === "rejected") setResult({ tone: "error", text: t(`errors.${outcome.error}`) });
      else setResult(null);
      if (outcome.kind !== "rejected") setCode("");
    } finally { busyRef.current = false; setBusy(false); }
  }

  useEffect(() => {
    const Reader = detectorClass();
    if (!Reader || !cameraPossible()) return;
    let stream: MediaStream | null = null, stopped = false, timer: ReturnType<typeof setTimeout> | null = null, last = "";
    (async () => {
      try {
        const formats = (await Reader.getSupportedFormats?.()) ?? ["qr_code"];
        if (!formats.includes("qr_code")) { setCamera("off"); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.current.srcObject = stream; await video.current.play().catch(() => undefined); setCamera("on");
        const reader = new Reader({ formats: ["qr_code"] });
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const [found] = await reader.detect(video.current);
            if (found?.rawValue && found.rawValue !== last && !busyRef.current) { last = found.rawValue; await submit(found.rawValue); setTimeout(() => { last = ""; }, 3000); }
          } catch { /* no frame yet */ }
          timer = setTimeout(() => void tick(), 250);
        };
        void tick();
      } catch { setCamera("off"); }
    })();
    return () => { stopped = true; if (timer) clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
    // submit reads only refs and stable setters; restarting the camera on each render would flicker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <>
      {camera !== "off" && <div className="overflow-hidden rounded-xl border bg-muted">
        <video ref={video} muted playsInline aria-hidden="true" className="aspect-square w-full object-cover" />
      </div>}
      {camera === "off" && <p className="text-sm text-muted-foreground" data-camera-off="">{t("cameraUnavailable")}</p>}
      <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void submit(code); }}>
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor="checkin-pass-code">{t("code")}</FieldLabel>
          <Input id="checkin-pass-code" value={code} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={2048} className="max-lg:h-11"
            aria-invalid={result?.tone === "error" || undefined} aria-describedby={result ? "checkin-scan-result" : undefined} onChange={(event) => setCode(event.target.value)} />
        </Field>
        <Button type="submit" className="max-lg:min-h-11" disabled={busy || !code.trim()}>{t("codeSubmit")}</Button>
      </form>
      <p id="checkin-scan-result" role={result?.tone === "error" ? "alert" : "status"} aria-live="polite" className={result ? (result.tone === "error" ? "text-sm text-destructive" : "text-sm") : "sr-only"}>{result?.text}</p>
  </>;
}
