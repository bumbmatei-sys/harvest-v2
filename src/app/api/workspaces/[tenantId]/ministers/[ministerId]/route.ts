import { directoryMinister } from "@/server/minister-directory";
import { ministryMinisterRoute } from "@/server/minister-route";

export const GET = ministryMinisterRoute(({ db, viewer, ministerId }) => directoryMinister(db, viewer, ministerId));
