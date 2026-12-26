import { teamList } from "@/server/platform/team";
import { teamResponse } from "@/server/platform/team-http";

export const GET = (request: Request) => teamResponse(request, teamList);
