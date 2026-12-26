"use client";
import { useTranslations } from "next-intl";
import { ImageSlot } from "@/components/image-slot";
import { useFileUrl } from "@/components/blog/use-file-url";
import { Label } from "@/components/ui/label";
import type { FormDefinition } from "@/lib/crm-forms";
import { uploadWorkspaceImage } from "@/lib/upload-workspace-image";

/** The form's own logo and cover picture, both optional: from the device or from Files. Without them the form keeps its drawn cover and the ministry's logo. */
export function FormPictures({ tenantId, form, onChange }: { tenantId: string; form: FormDefinition; onChange: (fn: (form: FormDefinition) => FormDefinition, key?: string) => void }) {
  const t = useTranslations("CrmForms.pictures");
  const logo = useFileUrl(tenantId, form.logoFileId), cover = useFileUrl(tenantId, form.coverFileId);
  const set = async (field: "logoFileId" | "coverFileId", id: string | undefined) => { onChange((f) => ({ ...f, [field]: id })); return null; };
  const upload = (field: "logoFileId" | "coverFileId") => async (file: File, onProgress: (percent: number) => void) => {
    const id = await uploadWorkspaceImage(tenantId, file, onProgress);
    return id ? set(field, id) : t("failed");
  };
  return <div className="space-y-3" data-form-pictures="">
    <ImageSlot pill shape="cover" label={t("cover")} tenantId={tenantId} url={cover.url} onFile={upload("coverFileId")} onLibrary={(id) => set("coverFileId", id)} onRemove={() => set("coverFileId", undefined)} />
    <div className="flex items-center gap-4"><ImageSlot shape="circle" label={t("logo")} tenantId={tenantId} url={logo.url} onFile={upload("logoFileId")} onLibrary={(id) => set("logoFileId", id)} onRemove={() => set("logoFileId", undefined)} />
      <Label className="font-normal text-muted-foreground">{t("logoLabel")}</Label></div>
  </div>;
}
