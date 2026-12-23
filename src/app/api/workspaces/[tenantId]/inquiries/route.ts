import { churchInquiries, churchInquiryCount } from "@/server/inquiries";
import { inquiryRoute } from "@/server/inquiry-route";

/** The church's requests; `?count=1` answers the menu with the open number alone. */
export function GET(request: Request, context: { params: Promise<Record<string, string>> }) {
  const counting = new URL(request.url).searchParams.get("count") === "1";
  return inquiryRoute("churches", ({ db, userId, params }) => (counting ? churchInquiryCount : churchInquiries)(db, userId, params.tenantId ?? ""))(request, context);
}
