import { getDb } from "@/db/client";
import { errorResponse, verifiedUser, verifyOrigin } from "@/server/http";
import { createIntakeDraft, publishIntakeForm } from "@/server/connect-intake";
import { intakeBody,intakeHeaders } from "@/server/connect-intake-http";
export const runtime="nodejs";
export async function POST(request:Request,context:{params:Promise<{tenantId:string;campaignId:string}>}) {
 try { verifyOrigin(request);const user=await verifiedUser(request),p=await context.params;
  const body=await intakeBody(request),create=body&&typeof body==="object"&&"draft" in body?createIntakeDraft:publishIntakeForm;
  return Response.json(await create(getDb(),user,p.tenantId,p.campaignId,body),{status:201,headers:intakeHeaders});
 } catch(error){return errorResponse(error);}
}
