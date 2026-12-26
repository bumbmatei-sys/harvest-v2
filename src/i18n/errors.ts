import { createTranslator } from "next-intl";
import catalogue from "../../messages/en.json" with { type: "json" };

// The only part of the catalogue that code shared with the browser reads outside React: service errors (`Errors`) and the email preview's
// own words (`NewsletterEmail`). Reading these two properties, and nothing else, lets webpack drop the rest of messages/en.json from the
// browser bundle (JSON tree shaking); src/i18n/messages.ts keeps the whole catalogue for server code. Browser components translate through
// useTranslations, with the namespaces their part of the app receives (src/i18n/scoped-messages.tsx).
const shared = { Errors: catalogue.Errors, NewsletterEmail: catalogue.NewsletterEmail };
const english = createTranslator({ locale: "en", messages: shared });
export type SharedMessageKey = Parameters<typeof english>[0];
export type ErrorKey = Extract<SharedMessageKey, `Errors.${string}`>;

/** English text of a shared key, the same text `message()` in src/i18n/messages.ts gives for it. */
export function sharedMessage(key: SharedMessageKey, values?: Record<string, string | number>) {
  return english(key, values);
}

/** Text a request shows when the service's error is not one Harvest knows: a catalogue key, or text the caller already translated. */
export type ErrorFallback = ErrorKey | { text: string };

/**
 * The browser's `errorMessage`: a known service error becomes its catalogue text, anything else the fallback, so provider or database text
 * never reaches the screen. Same rules as `errorMessage` in src/i18n/messages.ts (English, the sign-in code errors by their code).
 */
export function requestError(error: { message?: string; code?: string } | string | undefined, fallback: ErrorFallback = "Errors.requestFailed") {
  const detail = typeof error === "string" ? error : error?.message;
  const known = Object.entries(shared.Errors).find(([, value]) => value === detail);
  if (known) return sharedMessage(`Errors.${known[0]}` as ErrorKey);
  if (typeof error === "object" && error) {
    if (error.code === "INVALID_OTP") return sharedMessage("Errors.invalidCode");
    if (error.code === "OTP_EXPIRED") return sharedMessage("Errors.expiredCode");
    if (error.code === "TOO_MANY_ATTEMPTS") return sharedMessage("Errors.codeNoLongerWorks");
  }
  return typeof fallback === "string" ? sharedMessage(fallback) : fallback.text;
}
