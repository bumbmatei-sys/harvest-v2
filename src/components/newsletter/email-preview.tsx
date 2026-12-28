"use client";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { renderEmail } from "@/lib/email/render";
import { documentFileIds, type EmailDocument } from "@/lib/email/blocks";
import { publicFilePath } from "@/lib/files";
import { cn } from "@/lib/utils";
import { useAppDark } from "@/hooks/use-app-dark";

const sample = { unsubscribe: "https://newsletter.example.test/unsubscribe" };

/** The rendered email in a sandboxed frame (no scripts, no network access to the app). Desktop and mobile widths. */
export function EmailPreview({ tenantId, doc, preheader, ministryName, firstName }: { tenantId: string; doc: EmailDocument; preheader?: string | null; ministryName: string; firstName: string }) {
  const t = useTranslations("NewsletterCampaigns.editor");
  // On a phone the phone's own width comes first.
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const [chosen, setDevice] = useState<"desktop" | "mobile" | null>(null), device = chosen ?? (phone ? "mobile" : "desktop");
  const html = useMemo(() => renderEmail(doc, { ...sample, preheader, ministryName, firstName, preview: true,
    images: new Map(documentFileIds(doc).map((id) => [id, publicFilePath(tenantId, id)])) }).html, [doc, preheader, ministryName, firstName, tenantId]);
  return <div className="space-y-3" data-email-preview>
    <div role="group" aria-label={t("previewTitle")} className="flex gap-1">
      {(phone ? ["mobile", "desktop"] as const : ["desktop", "mobile"] as const).map((id) => <Button key={id} type="button" variant={device === id ? "secondary" : "ghost"} className="min-h-11" aria-pressed={device === id} onClick={() => setDevice(id)}>
        {id === "desktop" ? <Monitor aria-hidden="true" /> : <Smartphone aria-hidden="true" />}{t(id)}</Button>)}
    </div>
    <div className="overflow-hidden rounded-xl border bg-muted/30">
      <iframe title={t("previewTitle")} sandbox="" srcDoc={html} data-device={device} className={cn("mx-auto block h-[640px] max-w-full border-0 bg-card", device === "mobile" ? "w-[375px]" : "w-[640px]")} />
    </div>
  </div>;
}

/** A small, non-interactive rendering of a document for pickers, scaled to its frame's width (no static images). `width` is the width it is drawn at. */
export function EmailThumbnail({ doc, ministryName, title, width = 640, className }: { doc: EmailDocument; ministryName: string; title: string; width?: number; className?: string }) {
  // `preview` points Harvest's own pictures at this app, so they show here.
  const dark = useAppDark();
  const html = useMemo(() => {
    const drawn = renderEmail(doc, { ...sample, ministryName, firstName: "Ana", preview: true });
    // Hide the inner document scrollbar in scaled thumbnails and apply dark mode rules when active.
    const thumbnailCss = `html,body{overflow:hidden;scrollbar-width:none}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none}${dark ? drawn.night : ""}`;
    return drawn.html.replace("</head>", `<style>${thumbnailCss}</style></head>`);
  }, [doc, ministryName, dark]);
  const frame = useRef<HTMLDivElement>(null), [scale, setScale] = useState(0.4);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const measure = () => { if (node.clientWidth) setScale(node.clientWidth / width); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width]);
  return <div ref={frame} className={cn("relative h-56 w-full overflow-hidden rounded-lg border bg-muted/30", className)} aria-hidden="true">
    <iframe title={title} sandbox="" srcDoc={html} tabIndex={-1} loading="lazy" className="pointer-events-none absolute left-0 top-0 h-[1600px] max-w-none origin-top-left overflow-hidden border-0" style={{ width, transform: `scale(${scale})` }} />
  </div>;
}
