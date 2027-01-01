import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { coverMaxMb, type CoverUploadResult } from "@/lib/event-cover";
import { uploadProblemKey } from "@/lib/media-upload";

/** Why a picture was not added, in one sentence: the server's own where it gave one, else the exact reason. */
export function useCoverSentence() {
  const exact = useTranslations("Uploads.problems"), general = useTranslations("Events.cover.problems");
  return useCallback((result: Extract<CoverUploadResult, { ok: false }>) => {
    if (result.message) return result.message;
    const own = uploadProblemKey(result.reason);
    return own ? exact(own, { mb: coverMaxMb }) : general(result.problem, { mb: coverMaxMb });
  }, [exact, general]);
}
