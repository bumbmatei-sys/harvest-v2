"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { qrExportColors } from "@/lib/theme-registry";
import { qrDestination } from "@/lib/quick-qr";
import { QuickField, QuickSheet } from "./quick-form";

const options = { errorCorrectionLevel: "Q", margin: 4, color: { dark: qrExportColors.standardInk, light: qrExportColors.background } } as const;
function save(href: string, name: string) { const link = document.createElement("a"); link.href = href; link.download = name; document.body.append(link); link.click(); link.remove(); }

/**
 * QR code (navigation reference `form()`): a standalone code for any public HTTPS link, made in the browser (the `qrcode` package the check-in pass already uses),
 * kept in memory only and downloaded as PNG or SVG. No route and no storage; the code points straight at the address, so nothing of ours redirects. Dark on white in
 * every theme, as a scanner needs (the HC-03 export colours). Campaign QR codes stay in Connect.
 */
export function QuickQr({ onClose }: { tenantId: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate");
  const [code, setCode] = useState<{ url: string; label: string; svg: string } | null>(null), [error, setError] = useState("");
  async function make(form: FormData) {
    const url = qrDestination(String(form.get("url") ?? ""));
    if (!url) { setError(t("qrInvalid")); return; }
    setError("");
    setCode({ url, label: String(form.get("label") ?? "").trim() || t("qrTitle"), svg: await QRCode.toString(url, { ...options, type: "svg" }) });
  }
  const name = () => `qr-${code ? new URL(code.url).hostname.replace(/[^a-z0-9.-]/gi, "") : "code"}`;
  async function png() { if (code) save(await QRCode.toDataURL(code.url, { ...options, width: 1024 }), `${name()}.png`); }
  function svg() { if (!code) return; const href = URL.createObjectURL(new Blob([code.svg], { type: "image/svg+xml" })); save(href, `${name()}.svg`); URL.revokeObjectURL(href); }
  if (code) return <QuickSheet formId="qr-result" title={code.label} submitLabel={t("done")} busyLabel={t("done")} busy={false} error="" onClose={onClose} onSubmit={onClose}>
    <div className="flex flex-col items-center gap-3" data-qr-result="">
      {/* The code's own SVG (dark on white); its address is the accessible name. */}
      <div role="img" aria-label={t("qrFor", { url: code.url })} className="w-[245px] max-w-full overflow-hidden rounded-xl [&>svg]:block [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: code.svg }} />
      <p className="text-muted-foreground max-w-full truncate text-xs">{code.url}</p>
      <div className="grid w-full grid-cols-2 gap-3">
        <Button type="button" variant="outline" className="h-11" onClick={() => void png()}><Download aria-hidden="true" />{t("downloadPng")}</Button>
        <Button type="button" variant="outline" className="h-11" onClick={svg}><Download aria-hidden="true" />{t("downloadSvg")}</Button>
      </div>
    </div>
  </QuickSheet>;
  return <QuickSheet formId="qr" context={t("qrContext")} title={t("qrTitle")} submitLabel={t("createCode")} busyLabel={t("createCode")} busy={false} error={error} onClose={onClose} onSubmit={(form) => void make(form)}>
    <QuickField id="qq-url" label={t("destination")}><Input id="qq-url" name="url" type="url" required maxLength={200} defaultValue="https://" autoComplete="off" inputMode="url" /></QuickField>
    <QuickField id="qq-label" label={t("qrLabel")}><Input id="qq-label" name="label" maxLength={60} autoComplete="off" placeholder={t("qrLabelPlaceholder")} /></QuickField>
  </QuickSheet>;
}
