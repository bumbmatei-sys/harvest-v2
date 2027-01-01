"use client";
import { useTranslations, useFormatter } from "next-intl";
import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FILE_MIME_TYPES } from "@/lib/files";
import { uploadCatalogFile, type StoredUploadOutcome, type UploadStage } from "@/lib/stored-upload";
import { useUploadSentence } from "@/components/catalog/use-upload-sentence";
import { useRequest } from "@/hooks/use-request";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DropZone } from "@/components/forms/kit-drop-zone";
import { readAgainIfReachable } from "@/hooks/use-once";

export function UploadControl({ tenantId, canUpload }: { tenantId: string; canUpload: boolean }) {
  const t = useTranslations("ComponentsFilesUploadControl"), common = useTranslations("Uploads");
  const format = useFormatter(), request = useRequest(), sentence = useUploadSentence(false);
  const router = useRouter();
  const [stage, setStage] = useState<UploadStage>("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [again, setAgain] = useState<{ run: () => Promise<StoredUploadOutcome>; checkOnly: boolean } | null>(null);
  const [chosen, setChosen] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const busy = stage !== "";
  const phase = stage === "preparing" ? t("preparingUpload") : stage === "uploading" ? t("uploading") : stage ? t("verifyingFile") : "";
  // Arriving from "Upload PDF" on the public page, "Public" is already chosen; everywhere else a file starts private.
  const asked = useSearchParams().get("visibility") === "public" ? "public" : "private";
  /** A stored file that is still being checked, or was blocked, is news about the file, not a failed upload. */
  async function settle(work: Promise<StoredUploadOutcome>) {
    setError(""); setMessage(""); setAgain(null);
    const outcome = await work;
    const stored = outcome.ok || outcome.problem === "scanning" || outcome.problem === "blocked";
    if (stored) {
      setMessage(t(outcome.ok ? "fileUploadedAndReady" : outcome.problem === "blocked" ? "fileQuarantinedItIsUnavailableForDownloadOr" : "fileUploadedAndBeingChecked"));
      form.current?.reset(); setChosen("");
      router.refresh();
      return;
    }
    setError(sentence(outcome));
    // What was not sent can be sent; what was sent only needs checking.
    if (outcome.again) setAgain({ run: outcome.again, checkOnly: outcome.fileSent === true });
    void readAgainIfReachable(() => router.refresh());
  }
  /** "Try again" repeats the file and the visibility it failed with, so it goes as soon as either is changed: the person sends the form afresh. */
  function changed() { setAgain(null); setError(""); }
  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File)) return;
    setProgress(0);
    void settle(uploadCatalogFile(request, tenantId, file, { visibility: data.get("visibility") === "public" ? "public" : "private", onStage: setStage, onProgress: setProgress }));
  }
  return <div className="space-y-4">
    {!canUpload && <Alert><AlertDescription>{t("yourViewerRoleCanDownloadFilesAskA")}</AlertDescription></Alert>}
    <form ref={form} onSubmit={submit}><FieldGroup>
      <Field><FieldLabel htmlFor="upload-file">{t("chooseFile")}</FieldLabel><Input id="upload-file" name="file" type="file" accept={FILE_MIME_TYPES.join(",")} required disabled={busy || !canUpload} aria-describedby="upload-help" className="sr-only"
          onChange={(event) => { setChosen(event.currentTarget.files?.[0]?.name ?? ""); changed(); }} />
        {/* Phones: the kit drop area (form-layout15) is the file field's label, so a tap opens the picker; it names the chosen file. */}
        <DropZone htmlFor="upload-file" title={chosen || t("chooseFile")} hint={t("jPEGJpgJpegPNGPngWebPWebpPDF")} />
        <FieldDescription id="upload-help" className="sr-only">{t("jPEGJpgJpegPNGPngWebPWebpPDF")}</FieldDescription>
      </Field>
      <Field><FieldLabel htmlFor="upload-visibility">{t("visibility")}</FieldLabel>
        <NativeSelect id="upload-visibility" name="visibility" defaultValue={asked} onChange={changed} disabled={busy || !canUpload} aria-describedby="visibility-help">
          <NativeSelectOption value="private">{t("privateToWorkspace")}</NativeSelectOption><NativeSelectOption value="public">{t("public")}</NativeSelectOption>
        </NativeSelect>
        <FieldDescription id="visibility-help">{t("publicUploadsStayQuarantinedUntilAMalwareCheck")}</FieldDescription>
      </Field>
      <Field orientation="horizontal"><Button className="w-full" disabled={busy || !canUpload}>{busy ? phase : t("uploadFile")}</Button></Field>
    </FieldGroup></form>
    {busy && <div className="space-y-2"><Progress value={progress} aria-label={t("uploadProgress")} /><Alert role="status"><AlertDescription>{t("progressStatus", { phase, progress: format.number(progress / 100, "percent") })}</AlertDescription></Alert></div>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {again && !busy && <Button variant="outline" onClick={() => void settle(again.run())}>{again.checkOnly ? t("retryVerification") : common("tryAgain")}</Button>}
    {message && <Alert role="status"><AlertDescription>{message}</AlertDescription></Alert>}
  </div>;
}
