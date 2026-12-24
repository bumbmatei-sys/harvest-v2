import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ServiceEditor } from "@/components/services/service-editor";
import { uuidInput } from "@/lib/contact-input";
import { serviceTeam } from "@/lib/service-team";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { getService } from "@/server/services";
import { getVolunteerRoster } from "@/server/volunteer-roster";

export default async function ServicePage({ params }: { params: Promise<{ tenantId: string; serviceId: string }> }) {
  const session = await pageSession(), { tenantId, serviceId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(serviceId).success) return <AccessState />;
  const data = await getService(getDb(), session.user.id, tenantId, serviceId).catch((error: unknown) => {
    if (error instanceof AccessError && error.status === 404) notFound();
    if (error instanceof AccessError) return null;
    throw error;
  });
  if (!data) return <AccessState />;
  // The roster is read by date; a day either side covers the ministry's time zone and an early arrival.
  const day = (offset: number) => new Date(Date.parse(data.service.startsAt) + offset * 86_400_000).toISOString().slice(0, 10);
  const roster = await getVolunteerRoster(getDb(), session.user.id, tenantId, { from: day(-2), to: day(2) });
  return <ServiceEditor key={data.service.id} tenantId={tenantId} service={data.service} roles={data.roles} team={serviceTeam(roster, serviceId, day(0), session.user.id, data.members)} />;
}
