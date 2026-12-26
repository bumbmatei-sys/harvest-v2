import { teamRevokeInvitation } from "@/server/platform/team";
import { teamResponse } from "@/server/platform/team-http";

export async function DELETE(request: Request, context: { params: Promise<{ invitationId: string }> }) {
  const { invitationId } = await context.params;
  return teamResponse(request, (db, user) => teamRevokeInvitation(db, user, invitationId));
}
