"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";

/** One line for every failed plan save, however many follow one another. */
export const planSaveNotice = "plan-save";

/** One write of the person's plans: the answer, or null with a notice. */
export function usePlanRequest() {
  const t = useTranslations("ReadingPlans");
  const [busy, setBusy] = useState(false);
  async function send<T = unknown>(url: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<T | null> {
    setBusy(true);
    try {
      const response = await fetch(url, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json() as T;
    } catch { notify.error(t("failed"), { id: planSaveNotice }); return null; }
    finally { setBusy(false); }
  }
  return { busy, send };
}
