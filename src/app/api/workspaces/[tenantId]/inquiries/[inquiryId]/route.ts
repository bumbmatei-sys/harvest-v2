import { actOnChurchInquiry } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const POST = inquiryRoute("churches", ({ db, userId, params, body }) => actOnChurchInquiry(db, userId, params.tenantId ?? "", params.inquiryId ?? "", body));
