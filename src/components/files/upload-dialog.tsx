"use client";
import { Plus, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { EarlyTap } from "@/components/early-tap";
import { Button } from "@/components/ui/button";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { UploadControl } from "@/components/files/upload-control";
import { phoneFormDialog } from "@/lib/phone-form";
import { useCreateIntent } from "@/hooks/use-create-intent";

/** Upload to Harvest only: the existing upload path and scan rules, unchanged, in a dialog. Nothing is ever uploaded to a connected drive. */
export function UploadDialog({ tenantId, canUpload, open, onOpenChange: setOpen }: { tenantId: string; canUpload: boolean; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("FilesScreen.upload");
  useCreateIntent("upload", () => setOpen(true), canUpload);
  return <Dialog open={open} onOpenChange={setOpen}>
    <EarlyTap><DialogTrigger asChild><Button type="button" size="responsive" className="phone-list:hidden" data-testid="upload-open"><Upload aria-hidden="true" />{t("open")}</Button></DialogTrigger></EarlyTap>
    {/* The phone list header's round add button (founder rule, 5 Dec 2026). */}
    <EarlyTap><PhoneRoundButton label={t("open")} className="hidden phone-list:inline-flex" data-list-add="" data-testid="upload-open-phone" onClick={() => setOpen(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></EarlyTap>
    <DialogContent className={`max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md ${phoneFormDialog}`} data-phone-form="">
      <DialogHeader><DialogTitle>{t("title")}</DialogTitle><DialogDescription>{t("subtitle")}</DialogDescription></DialogHeader>
      {/* Phones: the file field, the visibility choice and the buttons are 44px targets (the dialog sits outside the compact content region). */}
      <div className="max-lg:[&_input]:h-11 max-lg:[&_select]:h-11 max-lg:[&_button]:min-h-11"><UploadControl tenantId={tenantId} canUpload={canUpload} /></div>
    </DialogContent>
  </Dialog>;
}
