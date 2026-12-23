import { actOnInvitation, withdrawMyInquiry } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const POST = inquiryRoute("ministers", ({ db, userId, params, body }) => actOnInvitation(db, userId, params.inquiryId ?? "", body));
export const DELETE = inquiryRoute("churches", ({ db, userId, params }) => withdrawMyInquiry(db, userId, params.inquiryId ?? ""));
