/** Derived from Shadcn UI Kit item dashboard-modal2 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";
import { copyText } from "@/lib/copy-text";
import { PhoneDrawer } from "@/components/phone-drawer";
import { useFormLayout } from "@/hooks/use-form-layout";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The kit's "Share board" dialog (a title, one line about who can open the link, and a read-only link with an inline copy button that confirms in a tooltip),
 * used for a creator page and a catalog item. The caller owns `open` (a menu item opens it) and gives the finished address, which the server built from the
 * configured app address (src/lib/site-address.ts), so no host is read in the browser. The copy button is a 44px target below 1024px.
 */
export function ShareLinkDialog({ open, onOpenChange, link, title, note }: { open: boolean; onOpenChange: (open: boolean) => void; link: string; title: string; note?: string }) {
  const t = useTranslations("ShareLink");
  const phone = useFormLayout(open, useMediaQuery("(max-width: 767px)"));
  const [copied, setCopied] = useState(false), [failed, setFailed] = useState(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    const result = await copyText(link);
    setFailed(result === "failed"); setCopied(result === "copied");
    clearTimeout(timer.current); timer.current = setTimeout(() => { setCopied(false); setFailed(false); }, 1800);
  }
  const body = <>
      <Field>
        <FieldLabel htmlFor="share-link" className="sr-only">{t("label")}</FieldLabel>
        <InputGroup className="min-h-11 lg:min-h-9">
          <InputGroupInput id="share-link" dir="ltr" value={link} readOnly onFocus={(event) => event.currentTarget.select()} />
          <InputGroupAddon align="inline-end">
            <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <InputGroupButton size="icon-xs" aria-label={t("copy")} className="max-lg:size-11" onClick={() => void copy()}>
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                </InputGroupButton>
              </TooltipTrigger>
              <TooltipContent>{failed ? t("failed") : copied ? t("copied") : t("copy")}</TooltipContent>
            </Tooltip>
            </TooltipProvider>
          </InputGroupAddon>
        </InputGroup>
      </Field>
      <p role="status" className="sr-only">{failed ? t("failed") : copied ? t("copied") : ""}</p>
  </>;
  if (phone) return <PhoneDrawer open={open} onOpenChange={onOpenChange} title={title} data-share-dialog="">
    <div className="grid gap-3 px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{note && <p className="text-sm text-muted-foreground">{note}</p>}{body}</div>
  </PhoneDrawer>;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-md" data-share-dialog="">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className={note ? undefined : "sr-only"}>{note ?? t("note")}</DialogDescription>
      </DialogHeader>
      {body}
    </DialogContent>
  </Dialog>;
}
