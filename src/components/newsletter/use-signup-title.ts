"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";

/** A sign-up form left with the title it was given when it was made says whose newsletter it is; a title the ministry wrote stays. */
export function useSignupTitle() {
  const t = useTranslations("HostedForm"), preset = useTranslations("CrmForms.newsletterForm");
  const given = preset("title");
  return useCallback((title: string, ministryName: string | null, newsletter: boolean) =>
    newsletter && ministryName && title === given ? t("newsletterTitle", { ministry: ministryName }) : title, [t, given]);
}
