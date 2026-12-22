import { actOnInvitation } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const POST = inquiryRoute("ministers", ({ db, userId, params, body }) => actOnInvitation(db, userId, params.inquiryId ?? "", body));
