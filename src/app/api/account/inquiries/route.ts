import { myInquiries } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

export const GET = inquiryRoute("either", ({ db, userId }) => myInquiries(db, userId));
