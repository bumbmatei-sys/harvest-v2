import { ministerStaffResponse, staffMinisterReports } from "@/server/platform/minister-directory";

export async function GET(request: Request) {
  return ministerStaffResponse(request, false, (db, user) => staffMinisterReports(db, user));
}
