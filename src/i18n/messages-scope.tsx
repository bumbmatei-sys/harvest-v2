"use client";
import { useMemo } from "react";
import { NextIntlClientProvider, useLocale, useMessages, type AbstractIntlMessages } from "next-intl";
import { mergeMessages } from "./pick-messages";

/** Adds a section's namespaces to the ones the root layout already gave the browser (src/i18n/scoped-messages.tsx). */
export function MessagesScope({ messages, children }: { messages: AbstractIntlMessages; children: React.ReactNode }) {
  const parent = useMessages(), locale = useLocale();
  const merged = useMemo(() => mergeMessages(parent, messages), [parent, messages]);
  return <NextIntlClientProvider locale={locale} messages={merged}>{children}</NextIntlClientProvider>;
}
