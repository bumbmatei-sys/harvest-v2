import { bioRoute } from "@/server/link-in-bio-route";
import { searchBioArticles } from "@/server/link-in-bio";

export const runtime = "nodejs";
type Params = { tenantId: string };
export const GET = bioRoute<Params>(({ db, user, params, request }) => searchBioArticles(db, user, params.tenantId, new URL(request.url).searchParams.get("q") ?? ""), false);
