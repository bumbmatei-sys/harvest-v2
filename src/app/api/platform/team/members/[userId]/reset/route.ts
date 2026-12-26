import { teamReset } from "@/server/platform/team";
import { teamResponse } from "@/server/platform/team-http";

export async function POST(request: Request, context: { params: Promise<{ userId: string }> }) {
  const { userId } = await context.params;
  return teamResponse(request, (db, user) => teamReset(db, user, userId));
}
