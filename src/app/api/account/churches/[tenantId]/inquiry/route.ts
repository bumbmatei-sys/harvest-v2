import { sendChurchInquiry } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const POST = inquiryRoute("churches", ({ db, userId, params, body }) => sendChurchInquiry(db, userId, params.tenantId ?? "", body));
