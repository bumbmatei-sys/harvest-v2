import { ministerStaffResponse, staffDecideMinister } from "@/server/platform/minister-directory";
import { readBoundedJson } from "@/server/request-json";

export async function PUT(request: Request, { params }: { params: Promise<{ ministerId: string }> }) {
  return ministerStaffResponse(request, true, async (db, user) => staffDecideMinister(db, user, (await params).ministerId, await readBoundedJson(request, 1_024)));
}
