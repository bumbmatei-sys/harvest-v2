import { ministerStaffResponse, staffInquiryReports } from "@/server/platform/minister-directory";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  return ministerStaffResponse(request, false, (db, user) => staffInquiryReports(db, user, { afterAt: query.get("afterAt"), after: query.get("after") }));
}
