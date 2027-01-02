import { respondToCrmFormMedia, type CrmFormMediaContext } from "@/server/crm-form-http";

export const runtime = "nodejs";

export function GET(request: Request, context: CrmFormMediaContext) {
  return respondToCrmFormMedia(request, context);
}
