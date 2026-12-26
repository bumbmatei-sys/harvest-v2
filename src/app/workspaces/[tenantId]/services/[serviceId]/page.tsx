import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ServiceEditor } from "@/components/services/service-editor";
import { uuidInput } from "@/lib/contact-input";
import { serviceTeam } from "@/lib/service-team";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { getService, serviceEventLink } from "@/server/services";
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
  // By the service, not by its date: once shared, its shifts stay on the shared day while a new date is still a draft.
  const roster = await getVolunteerRoster(getDb(), session.user.id, tenantId, { serviceId });
  const event = await serviceEventLink(getDb(), session.user.id, tenantId, serviceId);
  return <ServiceEditor event={event} key={data.service.id} tenantId={tenantId} service={data.service} roles={data.roles} files={data.files} team={serviceTeam(roster, serviceId, data.day, session.user.id, data.members)} />;
}
