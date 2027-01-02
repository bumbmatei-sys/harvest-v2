"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DropZone } from "@/components/forms/kit-drop-zone";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { QuickSheet } from "@/components/quick-create/quick-form";
import { phoneRadioTap } from "@/lib/phone-form";
import { CSV_MAX_BYTES } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { sharedMessage } from "@/i18n/errors";
import { useCrmRequest } from "../request";
import { useOrganizationsOn } from "@/components/crm/people-features";

/**
 * Step 1: choose People or Companies and a CSV file, in the shared drawer (a window on a computer). The file is read in the browser and sent once; a key
 * generated per chosen file makes a repeated submit return the same import. The file field is the kit drop area (form-layout15) around the same file
 * input; `phoneTrigger` adds the phone list header's round add button. With `open` it has no button of its own (the import screen's file row).
 */
export function NewImportDialog({ tenantId, entity: initial = "person", defaultOpen = false, phoneTrigger = false, plain = false, open: controlled, onOpenChange }: { tenantId: string; entity?: "person" | "company"; defaultOpen?: boolean; phoneTrigger?: boolean; plain?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const t = useTranslations("Imports");
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const organizations = useOrganizationsOn();
  const [own, setOwn] = useState(defaultOpen), [picked, setEntity] = useState(initial), entity = organizations ? picked : "person", [file, setFile] = useState<{ file: File; key: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const open = controlled ?? own;
  const change = (value: boolean) => { setOwn(value); onOpenChange?.(value); setError(""); setFile(null); };
  async function submit() {
    setError("");
    if (!file) { setError(t("chooseAFile")); return; }
    if (file.file.size > CSV_MAX_BYTES) { setError(sharedMessage("Errors.theFileIsLargerThan5Mb")); return; }
    setBusy(true);
    const csv = await file.file.text();
    const result = await crmRequest<{ id: string }>(`/api/workspaces/${tenantId}/crm/imports`, { method: "POST", body: { entity, onMatch: "fill", clientKey: file.key, fileName: file.file.name.slice(0, 200) || "import.csv", csv } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    change(false);
    router.push(`/workspaces/${tenantId}/crm/imports/${result.data.id}`);
  }
  return <>
    {controlled === undefined && <Button type="button" variant={plain ? "outline" : "default"} className={cn("min-h-11", phoneTrigger && "phone-list:hidden")} onClick={() => change(true)}><FileUp aria-hidden="true" />{t("newImport")}</Button>}
    {phoneTrigger && <PhoneRoundButton label={t("newImport")} className="hidden phone-list:inline-flex" data-list-add="" onClick={() => change(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>}
    {open && <QuickSheet formId="import" title={t("newImportTitle")} submitLabel={t("next")} focusWindow busyLabel={t("uploading")} busy={busy} submitDisabled={!file} error={error} onClose={() => change(false)} onSubmit={() => void submit()} marker={{ "data-new-import-dialog": "" }}>
      {organizations && <FieldSet><FieldLegend variant="label">{t("importInto")}</FieldLegend>
        <RadioGroup value={entity} onValueChange={(value) => setEntity(value as "person" | "company")} className="flex gap-6">
          {(["person", "company"] as const).map((value) => <Label key={value} htmlFor={`import-entity-${value}`} className="flex min-h-11 items-center gap-2"><RadioGroupItem id={`import-entity-${value}`} value={value} className={phoneRadioTap} />{value === "person" ? t("people") : t("companies")}</Label>)}
        </RadioGroup>
      </FieldSet>}
      <Field className="gap-2"><FieldLabel htmlFor="import-file">{t("file")}</FieldLabel>
        <Input className="sr-only" id="import-file" type="file" accept=".csv,text/csv" aria-describedby="import-file-help"
          onChange={(event) => { const chosen = event.currentTarget.files?.[0]; setFile(chosen ? { file: chosen, key: crypto.randomUUID() } : null); setError(""); }} />
        <DropZone htmlFor="import-file" title={file ? file.file.name : t("phone.chooseCsv")} hint={t("fileHelp")} />
        <FieldDescription id="import-file-help" className="sr-only">{t("fileHelp")}</FieldDescription></Field>
    </QuickSheet>}
  </>;
}
