import { ministerStaffResponse, staffResolveInquiry } from "@/server/platform/minister-directory";

export async function PUT(request: Request, { params }: { params: Promise<{ inquiryId: string }> }) {
  const { inquiryId } = await params;
  return ministerStaffResponse(request, true, (db, user) => staffResolveInquiry(db, user, inquiryId));
}
