import { ministerPhoto } from "@/server/minister-directory";
import { personalMinisterRoute, photoResponse } from "@/server/minister-route";

export const GET = personalMinisterRoute(async ({ db, viewer, ministerId }) => photoResponse(await ministerPhoto(db, viewer, ministerId)));
