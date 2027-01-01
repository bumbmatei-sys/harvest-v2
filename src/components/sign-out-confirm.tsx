"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { registerSignOutQuestion } from "@/lib/sign-out";

/**
 * Mounted once in the root layout: the question a sign-out asks while check-ins are still waiting to send, or changes are not published, on this
 * device (the shared ConfirmDialog, alert-dialog1).
 */
export function SignOutConfirmHost() {
  const t = useTranslations("SignOutConfirm");
  const [count, setCount] = useState<number | null>(null);
  const answer = useRef<((value: boolean) => void) | null>(null);
  useEffect(() => {
    registerSignOutQuestion((waiting) => new Promise<boolean>((resolve) => {
      answer.current?.(false);
      answer.current = resolve;
      setCount(waiting);
    }));
    return () => { registerSignOutQuestion(null); answer.current?.(false); answer.current = null; };
  }, []);
  const settle = (value: boolean) => { const resolve = answer.current; answer.current = null; setCount(null); resolve?.(value); };
  return <ConfirmDialog open={count !== null} onOpenChange={(open) => { if (!open) settle(false); }} title={count === 0 ? t("unpublished") : t("title", { count: count ?? 0 })} description={count === 0 ? t("unpublishedBody") : undefined}
    confirmLabel={t("confirm")} cancelLabel={count === 0 ? t("stay") : t("cancel")} onConfirm={() => { settle(true); }} />;
}
