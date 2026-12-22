import { churchInquiries } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const GET = inquiryRoute("churches", ({ db, userId, params }) => churchInquiries(db, userId, params.tenantId ?? ""));
