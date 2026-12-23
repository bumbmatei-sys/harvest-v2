import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";

/** The desktop rail's Library entry: the person's courses when they have one, else their resources. Both addresses keep working on their own. */
export async function GET() {
  if (!freeCatalogEnabled()) return new Response(null, { status: 404 });
  const session = await pageSession("personal");
  redirect((await listMyLearning(getDb(), session.user.id)).length ? "/account/learning" : "/account/resources");
}
