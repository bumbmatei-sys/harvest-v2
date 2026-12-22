import { directoryMinister } from "@/server/minister-directory";
import { personalMinisterRoute } from "@/server/minister-route";

export const GET = personalMinisterRoute(({ db, viewer, ministerId }) => directoryMinister(db, viewer, ministerId));
