import { message } from "../../../../i18n/messages";
import { getAuth } from "@/server/auth-instance";
import { workerSettings } from "@/server/worker-settings";
import { errorResponse, verifyOrigin } from "@/server/http";
import { assertQaSignInSafe } from "@/server/qa-sign-in-gate";
export const runtime = "nodejs";
// Explicitly expose only the OTP sign-in and session lifecycle endpoints.
const allowed = new Set(["POST /email-otp/send-verification-otp", "POST /sign-in/email-otp", "POST /sign-out", "POST /revoke-sessions", "GET /get-session"]);
async function handle(request: Request) {
  try { if (!workerSettings.getStore()) assertQaSignInSafe(process.env); } catch { return new Response(null, { status: 503 }); }
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");
  if (!allowed.has(`${request.method} ${path}`)) return Response.json({ error: message("AppApiAuthRoute.notFound") }, { status: 404 });
  try {
    if (request.method === "POST") verifyOrigin(request);
    const response = await getAuth().handler(request);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    if (response.ok && (path === "/get-session" || path === "/sign-in/email-otp")) {
      const body = await response.json() as { token?: string; session?: { token?: string } } | null;
      if (body) {
        delete body.token;
        if (body.session) delete body.session.token;
      }
      headers.delete("Content-Length");
      return Response.json(body, { status: response.status, headers });
    }
    return new Response(response.body, { status: response.status, headers });
  } catch (error) { return errorResponse(error); }
}
export { handle as GET, handle as POST };
