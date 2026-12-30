import { z } from "zod";
import { newsletterRoute } from "@/server/newsletter-route";
import { revokeDomain } from "@/server/newsletter-campaigns/sender-setup";

type Params = { tenantId: string; domainId: string };

const bodySchema = z.object({ reason: z.string().trim().max(500).optional() }).strict().optional();

export const POST = newsletterRoute<Params>(({ db, user, params, body }) => {
  const parsed = bodySchema.parse(body);
  return revokeDomain(db, user, params.tenantId, params.domainId, parsed?.reason);
}, true);
