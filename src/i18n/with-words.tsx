"use client";
import type { ComponentType } from "react";
import type { AbstractIntlMessages } from "next-intl";
import { MessagesScope } from "./messages-scope";

/** A part that is loaded when opened, with the words that were loaded beside it (see DEFERRED in scripts/i18n/client-messages.ts). */
export function withWords<P extends object>(Part: ComponentType<P>, words: AbstractIntlMessages) {
  return function Worded(props: P) { return <MessagesScope messages={words}><Part {...props} /></MessagesScope>; };
}
