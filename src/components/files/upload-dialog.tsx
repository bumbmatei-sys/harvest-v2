"use client";
import { Upload } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { UploadControl } from "@/components/files/upload-control";
import { phoneFormDialog } from "@/lib/phone-form";
import { useCreateIntent } from "@/hooks/use-create-intent";

/** Upload to Harvest only: the existing upload path and scan rules, unchanged, in a dialog. Nothing is ever uploaded to a connected drive. */
export function UploadDialog({ tenantId, canUpload }: { tenantId: string; canUpload: boolean }) {
  const t = useTranslations("FilesScreen.upload");
  const [open, setOpen] = useState(false);
  useCreateIntent("upload", () => setOpen(true), canUpload);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" size="responsive" data-testid="upload-open"><Upload aria-hidden="true" />{t("open")}</Button></DialogTrigger>
    <DialogContent className={`max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md ${phoneFormDialog}`} data-phone-form="">
      <DialogHeader><DialogTitle>{t("title")}</DialogTitle><DialogDescription>{t("subtitle")}</DialogDescription></DialogHeader>
      {/* Phones: the file field, the visibility choice and the buttons are 44px targets (the dialog sits outside the compact content region). */}
      <div className="max-lg:[&_input]:h-11 max-lg:[&_select]:h-11 max-lg:[&_button]:min-h-11"><UploadControl tenantId={tenantId} canUpload={canUpload} /></div>
    </DialogContent>
  </Dialog>;
}
