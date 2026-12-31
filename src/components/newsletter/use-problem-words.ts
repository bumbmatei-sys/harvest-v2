"use client";
import { useTranslations } from "next-intl";
import type { DocumentProblem } from "@/lib/email/document-problem";

/** The sentence for why an email cannot be saved, naming the part to open. */
export function useProblemWords() {
  const e = useTranslations("NewsletterCampaigns.editor"), types = useTranslations("NewsletterCampaigns.blocks");
  return (problem: DocumentProblem) => {
    if (problem.at === "tooMany") return e("notSavedTooMany");
    if (problem.at === "tooLong") return e("notSavedTooLong");
    if (problem.at === "design") return e("notSavedPart", { part: e("design") });
    const part = problem.at === "cover" ? e("coverName") : types(problem.type);
    return e(problem.why === "picture" ? "notSavedPicture" : problem.why === "link" ? "notSavedLink" : "notSavedPart", { part });
  };
}
