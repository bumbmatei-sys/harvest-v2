"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { registerSignOutQuestion } from "@/lib/sign-out";

/**
 * Mounted once in the root layout: the question every sign-out asks while check-ins are still waiting to send on this device
 * (the shared ConfirmDialog, alert-dialog1). Nothing is shown when none are waiting.
 */
export function SignOutConfirmHost() {
  const t = useTranslations("SignOutConfirm");
  const [count, setCount] = useState(0);
  const answer = useRef<((value: boolean) => void) | null>(null);
  useEffect(() => {
    registerSignOutQuestion((waiting) => new Promise<boolean>((resolve) => {
      answer.current?.(false);
      answer.current = resolve;
      setCount(waiting);
    }));
    return () => { registerSignOutQuestion(null); answer.current?.(false); answer.current = null; };
  }, []);
  const settle = (value: boolean) => { const resolve = answer.current; answer.current = null; setCount(0); resolve?.(value); };
  return <ConfirmDialog open={count > 0} onOpenChange={(open) => { if (!open) settle(false); }} title={t("title", { count })}
    confirmLabel={t("confirm")} cancelLabel={t("cancel")} onConfirm={() => { settle(true); }} />;
}
