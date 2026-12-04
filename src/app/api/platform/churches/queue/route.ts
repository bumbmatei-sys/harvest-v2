import { churchStaffResponse, staffChurchDirectoryQueue } from "@/server/platform/church-directory";
export const runtime = "nodejs";
// Church directory listings waiting for Harvest verification (?state=pending) or already verified (?state=verified). Staff admins only.
export async function GET(request: Request) {
  const state = new URL(request.url).searchParams.get("state");
  return churchStaffResponse(request, false, (db, user) => staffChurchDirectoryQueue(db, user, state));
}
