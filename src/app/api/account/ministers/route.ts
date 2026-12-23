import { searchMinisters } from "@/server/minister-directory";
import { personalMinisterRoute } from "@/server/minister-route";

export const GET = personalMinisterRoute(({ db, viewer, request }) => searchMinisters(db, viewer, Object.fromEntries(new URL(request.url).searchParams)));
