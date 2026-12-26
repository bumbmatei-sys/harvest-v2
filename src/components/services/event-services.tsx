/** Harvest-owned composition of the event page's card and row: the services linked to this event, for whoever plans services. No new kit code. */
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronRight, ListMusic } from "lucide-react";

export async function EventServices({ tenantId, services, zone }: { tenantId: string; services: { id: string; title: string; startsAt: string }[]; zone: string }) {
  if (!services.length) return null;
  const t = await getTranslations("Services"), format = await getFormatter();
  // The same clock as the event page above it.
  const when = (value: string) => format.dateTime(new Date(value), { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: zone });
  return <section aria-labelledby="event-services" className="space-y-2" data-event-services="">
    <h2 id="event-services" className="px-1 text-sm font-semibold text-muted-foreground">{t("linkedServices")}</h2>
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-soft">{services.map((service) => <li key={service.id}>
      <Link href={`/workspaces/${tenantId}/services/${service.id}`} prefetch={false} className="flex min-h-16 items-center gap-3 px-4 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <ListMusic aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{service.title}</span><span className="block text-xs text-muted-foreground">{when(service.startsAt)}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link></li>)}</ul>
  </section>;
}
