"use client";
import { useTranslations, useFormatter } from "next-intl";
import { requestError } from "@/i18n/errors";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { putFile, PutError, type PutGrant } from "@/lib/put-file";
import { FILE_MIME_TYPES, MAX_FILE_SIZE, uploadInput } from "@/lib/files";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DropZone } from "@/components/forms/kit-drop-zone";
import { readAgainIfReachable } from "@/hooks/use-once";

type Translate = (key: "requestFailedPleaseTryAgain" | "uploadFailedChooseTheFileAndTryAgain" | "uploadConnectionFailedPleaseTryAgain") => string;
async function checkedJson(response: Response, t: Translate) {
  const data = await response.json();
  if (!response.ok) throw new Error(requestError(data.error, { text: t("requestFailedPleaseTryAgain") }));
  return data;
}
async function putGrant(file: File, grant: PutGrant, onProgress: (value: number) => void, t: Translate) {
  try { await putFile(file, grant, onProgress); }
  catch (error) {
    throw new Error(error instanceof PutError && error.code === "FAILED" ? t("uploadFailedChooseTheFileAndTryAgain") : t("uploadConnectionFailedPleaseTryAgain"));
  }
}
export function UploadControl({ tenantId, canUpload }: { tenantId: string; canUpload: boolean }) {
  const t = useTranslations("ComponentsFilesUploadControl");
  const format = useFormatter();
  const router = useRouter();
  const [phase, setPhase] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [retryId, setRetryId] = useState<string | null>(null);
  const [chosen, setChosen] = useState("");
  const busy = phase !== "";
  const base = `/api/workspaces/${tenantId}/files`;
  async function confirm(id: string) {
    const result = await checkedJson(await fetch(`${base}/${id}/confirm`, { method: "POST" }), t);
    setRetryId(null);
    setMessage(result.status === "quarantined" ? t("fileQuarantinedItIsUnavailableForDownloadOr") : t(result.checking ? "fileUploadedAndBeingChecked" : "fileUploadedAndReady"));
  }
  // Arriving from "Upload PDF" on the public page, "Public" is already chosen; everywhere else a file starts private.
  const asked = useSearchParams().get("visibility") === "public" ? "public" : "private";
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size || file.size > MAX_FILE_SIZE || !FILE_MIME_TYPES.includes(file.type as typeof FILE_MIME_TYPES[number])) {
      setMessage(""); setError(t("chooseAJPEGPNGWebPPDFOrText")); return;
    }
    setPhase(t("preparingUpload")); setError(""); setMessage(""); setProgress(0); setRetryId(null);
    try {
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const checksum = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const input = uploadInput.parse({ name: file.name, mime: file.type, size: file.size, checksum, visibility: data.get("visibility") });
      const result = await checkedJson(await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }), t);
      setPhase(t("uploading"));
      await putGrant(file, result.upload, setProgress, t);
      setProgress(100); setPhase(t("verifyingFile")); setRetryId(result.file.id);
      await confirm(result.file.id); form.reset(); setChosen("");
    } catch (error) { setError(error instanceof Error ? error.message : t("couldNotUploadPleaseTryAgain")); void readAgainIfReachable(() => router.refresh()); return; }
    finally { setPhase(""); }
    router.refresh();
  }
  async function retry() {
    if (!retryId) return;
    setPhase(t("verifyingFile")); setError("");
    try { await confirm(retryId); }
    catch { setError(t("fileVerificationFailedPleaseTryAgain")); void readAgainIfReachable(() => router.refresh()); return; }
    finally { setPhase(""); }
    router.refresh();
  }
  return <div className="space-y-4">
    {!canUpload && <Alert><AlertDescription>{t("yourViewerRoleCanDownloadFilesAskA")}</AlertDescription></Alert>}
    <form onSubmit={submit}><FieldGroup>
      <Field><FieldLabel htmlFor="upload-file">{t("chooseFile")}</FieldLabel><Input id="upload-file" name="file" type="file" accept={FILE_MIME_TYPES.join(",")} required disabled={busy || !canUpload} aria-describedby="upload-help" className="sr-only"
          onChange={(event) => setChosen(event.currentTarget.files?.[0]?.name ?? "")} />
        {/* Phones: the kit drop area (form-layout15) is the file field's label, so a tap opens the picker; it names the chosen file. */}
        <DropZone htmlFor="upload-file" title={chosen || t("chooseFile")} hint={t("jPEGJpgJpegPNGPngWebPWebpPDF")} />
        <FieldDescription id="upload-help" className="sr-only">{t("jPEGJpgJpegPNGPngWebPWebpPDF")}</FieldDescription>
      </Field>
      <Field><FieldLabel htmlFor="upload-visibility">{t("visibility")}</FieldLabel>
        <NativeSelect id="upload-visibility" name="visibility" defaultValue={asked} disabled={busy || !canUpload} aria-describedby="visibility-help">
          <NativeSelectOption value="private">{t("privateToWorkspace")}</NativeSelectOption><NativeSelectOption value="public">{t("public")}</NativeSelectOption>
        </NativeSelect>
        <FieldDescription id="visibility-help">{t("publicUploadsStayQuarantinedUntilAMalwareCheck")}</FieldDescription>
      </Field>
      <Field orientation="horizontal"><Button className="w-full" disabled={busy || !canUpload}>{busy ? phase : t("uploadFile")}</Button></Field>
    </FieldGroup></form>
    {busy && <div className="space-y-2"><Progress value={progress} aria-label={t("uploadProgress")} /><Alert role="status"><AlertDescription>{t("progressStatus", { phase, progress: format.number(progress / 100, "percent") })}</AlertDescription></Alert></div>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {retryId && !busy && <Button variant="outline" onClick={() => void retry()}>{t("retryVerification")}</Button>}
    {message && <Alert role="status"><AlertDescription>{message}</AlertDescription></Alert>}
  </div>;
}
