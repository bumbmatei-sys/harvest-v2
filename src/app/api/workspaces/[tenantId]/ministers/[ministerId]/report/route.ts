import { reportMinister } from "@/server/minister-directory";
import { ministryMinisterRoute } from "@/server/minister-route";

export const POST = ministryMinisterRoute(({ db, viewer, ministerId, body }) => reportMinister(db, viewer, ministerId, body));
