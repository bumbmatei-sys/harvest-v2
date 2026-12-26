"use client";
import { useTranslations } from "next-intl";

// Its own file: the sign-in-again window uses it on every page, and must not pull the sign-in screen's other texts with it.

/** What to say when asking or checking was refused for now (429), with how long to wait; null for any other error. */
export function useSignInLimit() {
  const t = useTranslations("SignInSteps");
  return (error: { status?: number; code?: string; retryAfter?: number; retryAt?: string }) => {
    if (error.status !== 429) return null;
    if (error.code === "MAIL_OFF") return t("limitOff");
    if (error.code === "MAIL_TOTAL" && error.retryAt) return t("limitMail", { time: new Date(error.retryAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) });
    if (!error.retryAfter) return null;
    const minutes = Math.ceil(error.retryAfter / 60), wait = error.retryAfter < 60 ? t("seconds", { n: error.retryAfter }) : minutes < 60 ? t("minutes", { n: minutes }) : t("hours", { n: Math.ceil(minutes / 60) });
    return t(error.code === "EMAIL_LIMIT" ? "limitEmail" : "limitNetwork", { wait });
  };
}
