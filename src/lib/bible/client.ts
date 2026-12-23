"use client";
import { createContext, createElement, useContext, useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";
import { createServerBibleClient } from "./server-client";
import type { BibleClient } from "./types";

/** The one place the Bible screens get their data from. */
export function createBibleClient(owner: string | null, onTooLong?: () => void): BibleClient {
  return createServerBibleClient({ owner, onTooLong });
}
const BibleClientContext = createContext<BibleClient | null>(null);
/** Provides one client to a Bible screen (tests pass their own). */
export function BibleClientProvider({ owner, client, children }: { /** The signed-in person's id, null for a visitor. */ owner: string | null; client?: BibleClient; children: React.ReactNode }) {
  const t = useTranslations("Bible");
  const [value] = useState(() => client ?? createBibleClient(owner, () => notify.error(t("tooLongToSave"))));
  return createElement(BibleClientContext.Provider, { value }, children);
}
export function useBibleClient(): BibleClient {
  const client = useContext(BibleClientContext);
  if (!client) throw new Error("BIBLE_CLIENT_MISSING");
  return client;
}
