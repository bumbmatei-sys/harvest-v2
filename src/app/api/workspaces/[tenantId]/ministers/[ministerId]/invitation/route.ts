import { inviteMinister, ministerInvitations, withdrawInvitation } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const GET = inquiryRoute("ministers", ({ db, userId, params }) => ministerInvitations(db, userId, params.tenantId ?? "", params.ministerId ?? ""));
export const POST = inquiryRoute("ministers", ({ db, userId, params, body }) => inviteMinister(db, userId, params.tenantId ?? "", params.ministerId ?? "", body));
export const DELETE = inquiryRoute("ministers", ({ db, userId, params }) => withdrawInvitation(db, userId, params.tenantId ?? "", params.ministerId ?? ""));
