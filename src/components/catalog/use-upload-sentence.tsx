import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MAX_FILE_SIZE } from "@/lib/files";
import { pictureSourceMaxBytes, uploadProblemKey } from "@/lib/media-upload";
import type { StoredUploadOutcome } from "@/lib/stored-upload";

const megabytes = (bytes: number) => bytes / (1024 * 1024);

/** Why a file for the ministry's Files could not be used, in one sentence. `picture` says the screen only takes pictures. */
export function useUploadSentence(picture: boolean) {
  const files = useTranslations("Uploads.files"), pictures = useTranslations("Uploads.problems");
  const stored = useTranslations("Catalog.files.problems"), cover = useTranslations("Catalog.cover.problems");
  return useCallback((outcome: Extract<StoredUploadOutcome, { ok: false }>) => {
    if (outcome.error) return outcome.error;
    const problem = uploadProblemKey(outcome.problem);
    if (problem) {
      const mb = megabytes(picture && problem === "sourceTooLarge" ? pictureSourceMaxBytes : MAX_FILE_SIZE);
      return (picture ? pictures : files)(problem, { mb });
    }
    const words = picture ? cover : stored;
    if (outcome.problem === "blocked" || outcome.problem === "rejected") return words("rejected");
    return words(outcome.problem === "scanning" ? "scanning" : outcome.problem === "interrupted" ? "interrupted" : "failed");
  }, [picture, files, pictures, stored, cover]);
}

/** The reason an upload failed and, where part of it can be repeated, the way to do so. */
export function UploadAlert({ message, onRetry, disabled }: { message: string; onRetry?: (() => void) | null; disabled?: boolean }) {
  const t = useTranslations("Uploads");
  return <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center justify-between gap-2">{message}
    {onRetry && <Button type="button" variant="outline" className="min-h-11 text-foreground" disabled={disabled} onClick={onRetry}>{t("tryAgain")}</Button>}</AlertDescription></Alert>;
}
