import { teamRemove, teamSetRole } from "@/server/platform/team";
import { teamBody, teamResponse } from "@/server/platform/team-http";

type Context = { params: Promise<{ userId: string }> };
export async function PATCH(request: Request, context: Context) {
  const { userId } = await context.params;
  return teamResponse(request, async (db, user) => teamSetRole(db, user, userId, await teamBody(request)));
}
export async function DELETE(request: Request, context: Context) {
  const { userId } = await context.params;
  return teamResponse(request, (db, user) => teamRemove(db, user, userId));
}
