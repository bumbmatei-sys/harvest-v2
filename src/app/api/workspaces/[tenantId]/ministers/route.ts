import { searchMinisters } from "@/server/minister-directory";
import { ministryMinisterRoute } from "@/server/minister-route";

export const GET = ministryMinisterRoute(({ db, viewer, request }) => searchMinisters(db, viewer, Object.fromEntries(new URL(request.url).searchParams)));
