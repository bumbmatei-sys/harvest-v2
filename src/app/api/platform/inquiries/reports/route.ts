import { ministerStaffResponse, staffInquiryReports } from "@/server/platform/minister-directory";

export async function GET(request: Request) {
  return ministerStaffResponse(request, false, (db, user) => staffInquiryReports(db, user));
}
