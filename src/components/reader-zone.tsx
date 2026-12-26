"use client";
import { createContext, useContext, useEffect } from "react";
import { NextIntlClientProvider, useFormatter, useLocale, type DateTimeFormatOptions } from "next-intl";
import { useHydrated } from "@/hooks/use-hydrated";
import { browserTimeZone } from "@/lib/time-zone";
import { takesPlace, zoneCookie } from "@/lib/reader-zone";

const Zone = createContext<string | undefined>(undefined);

/**
 * Holds the reader's time zone: what the cookie said on the server, then what the browser says. The cookie is written only for a signed-in person
 * (`remember`): a guest's visit to a public page sets no cookie.
 */
export function ReaderZoneProvider({ initial, chosen, remember, children }: { initial: string | undefined; /** The zone the person picked in Language and region. */ chosen?: string; remember: boolean; children: React.ReactNode }) {
  // The server and the first browser render agree on the cookie's zone; after that the browser's own zone is the truth.
  const hydrated = useHydrated(), own = hydrated ? browserTimeZone() : undefined, zone = own ?? initial;
  useEffect(() => {
    if (remember && own && own !== initial) document.cookie = `${zoneCookie}=${encodeURIComponent(own)}; path=/; max-age=31536000; samesite=lax`;
  }, [own, initial, remember]);
  const locale = useLocale();
  // The default zone of every date on the page outside a ministry: the person's choice, else their device's (a ministry's pages set their own).
  return <Zone.Provider value={zone}><NextIntlClientProvider locale={locale} timeZone={chosen ?? zone ?? "UTC"}>{children}</NextIntlClientProvider></Zone.Provider>;
}

/** The reader's IANA zone; UTC until a first visit has told us. */
export const useReaderZone = () => useContext(Zone) ?? "UTC";

type Options = DateTimeFormatOptions;
/** Something that happened, printed on the reader's clock. */
export function useMoment() {
  const format = useFormatter(), timeZone = useReaderZone();
  return (at: Date | string, options: Options) => format.dateTime(new Date(at), { ...options, timeZone } as DateTimeFormatOptions);
}
export function Moment({ at, options, className }: { at: Date | string; options: Options; className?: string }) {
  const moment = useMoment();
  return <time dateTime={new Date(at).toISOString()} className={className}>{moment(at, options)}</time>;
}

/** Something that takes place, printed on the ministry's (or the event's) clock. */
export function useTakesPlace() {
  const format = useFormatter(), reader = useContext(Zone);
  return (at: Date | string, timeZone: string) => format.dateTime(new Date(at), takesPlace(new Date(at), timeZone, reader) as DateTimeFormatOptions);
}

/** A time on the reader's clock with the zone named, where the ministry's zone cannot be read (a member's live page, a public countdown). */
export function useReaderWhen() {
  const moment = useMoment();
  return (at: Date | string) => moment(at, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}
