import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ServiceEditor } from "@/components/services/service-editor";
import { uuidInput } from "@/lib/contact-input";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { getService } from "@/server/services";

export default async function ServicePage({ params }: { params: Promise<{ tenantId: string; serviceId: string }> }) {
  const session = await pageSession(), { tenantId, serviceId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(serviceId).success) return <AccessState />;
  const data = await getService(getDb(), session.user.id, tenantId, serviceId).catch((error: unknown) => {
    if (error instanceof AccessError && error.status === 404) notFound();
    if (error instanceof AccessError) return null;
    throw error;
  });
  if (!data) return <AccessState />;
  return <ServiceEditor key={data.service.id} tenantId={tenantId} service={data.service} roles={data.roles} />;
}
