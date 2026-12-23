import { ministerPhoto } from "@/server/minister-directory";
import { ministryMinisterRoute, photoResponse } from "@/server/minister-route";

export const GET = ministryMinisterRoute(async ({ db, viewer, ministerId }) => photoResponse(await ministerPhoto(db, viewer, ministerId)));
