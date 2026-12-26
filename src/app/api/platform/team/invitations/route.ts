import { teamInvite } from "@/server/platform/team";
import { teamBody, teamResponse } from "@/server/platform/team-http";

export const POST = (request: Request) => teamResponse(request, async (db, user) => teamInvite(db, user, await teamBody(request)), 201);
