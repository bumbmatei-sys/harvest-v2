import { reportMinister } from "@/server/minister-directory";
import { personalMinisterRoute } from "@/server/minister-route";

export const POST = personalMinisterRoute(({ db, viewer, ministerId, body }) => reportMinister(db, viewer, ministerId, body));
