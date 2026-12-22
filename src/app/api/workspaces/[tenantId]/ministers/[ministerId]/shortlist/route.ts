import { shortlistMinister } from "@/server/minister-directory";
import { ministryMinisterRoute } from "@/server/minister-route";

export const PUT = ministryMinisterRoute(({ db, viewer, ministerId, body }) => shortlistMinister(db, { ...viewer, tenantId: viewer.tenantId! }, ministerId, body));
