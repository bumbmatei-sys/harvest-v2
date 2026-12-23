import { getDb } from "@/db/client";
import { claimChurchListing, confirmChurchListing, readChurchListing, setChurchDirectoryOptIn } from "@/server/church-directory";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { readBoundedJson } from "@/server/request-json";
import { supportEmail } from "@/lib/support";

type Context = { params: Promise<{ tenantId: string }> };
const answer = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "private, no-store" } });

// The ministry owner's own directory listing: its state, claiming or removing it (PUT), and confirming the details are current (POST).
export async function GET(request: Request, { params }: Context) {
  try {
    const listing = await readChurchListing(getDb(), await verifiedUser(request), (await params).tenantId);
    // Where to write is only needed once Harvest removed the listing.
    return answer(listing.state === "suspended" ? { ...listing, help: supportEmail() } : listing);
  } catch (error) { return errorResponse(error); }
}
export async function PUT(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    const { tenantId } = await params;
    const body = await readBoundedJson(request, 2_048) as { optedIn?: unknown };
    if (body?.optedIn !== true) return answer(await setChurchDirectoryOptIn(getDb(), user, tenantId, body));
    const claim: Record<string, unknown> = { ...body };
    delete claim.optedIn;
    return answer({ optedIn: true, listing: await claimChurchListing(getDb(), user, tenantId, claim) });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    verifyOrigin(request);
    const user = await verifiedUser(request);
    return answer(await confirmChurchListing(getDb(), user, (await params).tenantId));
  } catch (error) { return errorResponse(error); }
}
