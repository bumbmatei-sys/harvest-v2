import { message } from "../i18n/messages";
import { onlyForItsPage } from "../lib/page-person";
import { randomUUID } from "node:crypto";
import { getCurrentAuthEndpointContext } from "@better-auth/core/context";
import { findInvalidTrustedProxies, getIPFromHeader } from "@better-auth/core/utils/ip";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { emailOTP } from "better-auth/plugins";
import { legalPagesEnabled } from "../lib/legal-mode";
import { likeSending, linkMaySignUp, maySignUp } from "./signup-gate";
import { agreeToLegal } from "./legal";
import { z } from "zod";
import { sql, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { auditLogs, authSchema, users } from "../db/schema";
import { resolveLocale } from "../i18n/locale";
import { withUser } from "./tenancy";
import { sendEmailChangeCode, sendEmailChangedNotice, sendSignInCode } from "./email";
import { authOtpHooks } from "@/server/auth-otp-hooks";
import { authOtpHash, authOtpKey, otpPolicy } from "./auth-otp-hash";

export { otpPolicy };
export function makeAuth(db: Database, config: {
  secret: string; baseURL: string; ipAddressHeaders?: string[]; trustedProxies?: string[];
  cookiePrefix?: string; trustedOrigins?: string[]; cookieDomain?: string; mail?: Parameters<typeof sendSignInCode>[3];
  /** Staging only: real sign-in codes for allowlisted addresses (worker-settings.ts). */
  stagingRealSignInMail?: Parameters<typeof sendSignInCode>[4];
}) {
  const ipAddress = { ipAddressHeaders: config.ipAddressHeaders ?? ["x-forwarded-for"], trustedProxies: config.trustedProxies ?? [] };
  if (!ipAddress.ipAddressHeaders.length || findInvalidTrustedProxies(ipAddress.trustedProxies).length) {
    throw new Error(message("Errors.invalidTrustedClientIPConfiguration"));
  }
  const otpKey = authOtpKey(config.secret);
  const otpBehavior = authOtpHooks(db);
  const auth = betterAuth({
    appName: "Harvest", secret: config.secret, baseURL: config.baseURL, trustedOrigins: config.trustedOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema, transaction: true }),
    emailAndPassword: { enabled: false },
    advanced: { ipAddress, ...(config.cookieDomain && { crossSubDomainCookies: { enabled: true, domain: config.cookieDomain } }), ...(config.cookiePrefix && { cookiePrefix: config.cookiePrefix }) },
    // A server-validated rolling seven-day inactivity window, refreshed at most daily.
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 30,
      customRules: { "/email-otp/send-verification-otp": { window: 60, max: 3 }, "/sign-in/email-otp": { window: 60, max: 10 } } },
    hooks: { before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email-otp") {
        const email = z.email().safeParse(ctx.body?.email);
        if (email.success) await otpBehavior.prepareVerification(email.data.toLowerCase());
        return;
      }
      if (ctx.path !== "/email-otp/send-verification-otp") return;
      // Better Auth normally logs and swallows delivery failures. This request-scoped
      // context awaits delivery so the UI can show a retryable error instead of success.
      if (ctx.body?.type !== "sign-in") throw new APIError("BAD_REQUEST", { message: message("Errors.onlySignInCodesAreSupported") });
      const parsed = z.email().safeParse(ctx.body?.email);
      if (!parsed.success) throw new APIError("BAD_REQUEST", { message: message("Errors.enterAValidEmailAddress") });
      const email = parsed.data.toLowerCase();
      const reservation = randomUUID();
      // The row conflict serializes cooldown and rolling issuance checks across instances.
      const result = await db.execute(sql`
        insert into otp_cooldowns (email, sent_at, issued_at, reservation_id)
        values (${email}, now(), array[now()], ${reservation})
        on conflict (email) do update set sent_at = now(), reservation_id = ${reservation},
          issued_at = array(select t from unnest(otp_cooldowns.issued_at) t
            where t > now() - interval '24 hours') || array[now()]
        where otp_cooldowns.sent_at <= now() - interval '60 seconds'
          and (select count(*) from unnest(otp_cooldowns.issued_at) t
            where t > now() - interval '1 hour') < ${otpPolicy.codesPerHour}
          and (select count(*) from unnest(otp_cooldowns.issued_at) t
            where t > now() - interval '24 hours') < ${otpPolicy.codesPerDay}
        returning sent_at`);
      if (!result.rowCount) throw new APIError("TOO_MANY_REQUESTS", { message: message("Errors.pleaseWaitBeforeRequestingAnotherCode60Seconds") });
      otpBehavior.reserve(email, new Date(result.rows[0].sent_at as Date), reservation);
      ctx.context.runInBackgroundOrAwait = async (promise) => {
        try { await promise; }
        catch (error) {
          await db.transaction(async (tx) => {
            // A late failure must not release or delete a newer send's reservation/code.
            const released = await tx.execute(sql`
              update otp_cooldowns set issued_at = array_remove(issued_at, sent_at),
                sent_at = '-infinity', reservation_id = null
              where email = ${email} and reservation_id = ${reservation} returning email`);
            if (released.rowCount) await tx.execute(sql`
              delete from verifications where identifier = ${`sign-in-otp-${email}`}`);
          });
          throw error;
        }
      };
    }), after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/revoke-sessions" && (ctx.context.returned as { status?: unknown } | undefined)?.status === true) {
        deleteSessionCookie(ctx);
      }
    }) },
    plugins: [emailOTP({
      generateOTP: otpBehavior.generate,
      otpLength: otpPolicy.digits, expiresIn: otpPolicy.expiresIn, allowedAttempts: otpPolicy.attempts,
      // Keyed hash also protects low-entropy codes from offline brute forcing after a DB leak.
      storeOTP: { hash: async (otp) => {
        const email = z.email().parse(getCurrentAuthEndpointContext().body?.email).toLowerCase();
        return otpBehavior.storedHash(email, authOtpHash(otpKey, email, otp));
      } },
      async sendVerificationOTP({ email, otp, type }) {
        if (type !== "sign-in") throw new APIError("BAD_REQUEST", { message: message("Errors.onlySignInCodesAreSupported") });
        await otpBehavior.deliver({ email, type }, async () => {
          // Sign-up by invitation: an address without an account or invitation gets no mail, and the same answer as any other.
          if (!(await maySignUp(db, email.toLowerCase())) && !(await linkMaySignUp(db, getCurrentAuthEndpointContext().headers))) return likeSending();
          const [user] = await db.select({ locale: users.locale }).from(users).where(eq(users.email, email)).limit(1);
          const context = getCurrentAuthEndpointContext();
          const locale = resolveLocale(user?.locale, context.getCookie?.("locale"), context.headers?.get("accept-language"));
          if (config.stagingRealSignInMail) await sendSignInCode(email, otp, locale, config.mail, config.stagingRealSignInMail);
          else if (config.mail) await sendSignInCode(email, otp, locale, config.mail);
          else await sendSignInCode(email, otp, locale);
        });
      },
    })],
    // A new account agreed to the texts the sign-in page links to ("By continuing…"), while those pages are on.
    databaseHooks: { user: { create: { before: async (user) => {
      // The account itself is refused too, whatever route or guessed code led here.
      if (!(await maySignUp(db, user.email.toLowerCase())) && !(await linkMaySignUp(db, getCurrentAuthEndpointContext().headers))) throw new APIError("FORBIDDEN", { message: message("Errors.harvestIsByInvitationForNow") });
    }, after: async (user) => {
      if (legalPagesEnabled()) await agreeToLegal(db, user.id);
    } } }, session: { create: { after: async (session) => {
      await withUser(db, session.userId, (tx) => tx.insert(auditLogs).values({ actorId: session.userId, action: "auth.sign_in", targetId: session.id, metadata: otpBehavior.auditMetadata() }));
    } } } },
    // Avoid logging provider responses, email addresses, codes, URLs, or database errors.
    logger: { disabled: false, log: (level) => { if (level === "error" || level === "warn") console.error(`auth_${level}`); } },
  });
  // Every API route reads the session here, so one rule covers them all (lib/page-person).
  const getSession = (async (input: Parameters<typeof auth.api.getSession>[0]) =>
    onlyForItsPage(await auth.api.getSession(input) as { user: { id: string } } | null, new Headers(input?.headers))) as typeof auth.api.getSession;
  return {
    ...auth,
    api: { ...auth.api, getSession },
    // What the Settings email change needs from this auth instance: the keyed hash for its confirmation code and the configured mail route.
    emailChange: {
      hash: (email: string, code: string) => authOtpHash(otpKey, email, code),
      send: (email: string, code: string, locale: Parameters<typeof sendEmailChangeCode>[2]) => sendEmailChangeCode(email, code, locale, config.mail, config.stagingRealSignInMail),
      notify: (email: string, locale: Parameters<typeof sendEmailChangeCode>[2]) => sendEmailChangedNotice(email, locale, config.mail, config.stagingRealSignInMail),
    },
    handler: async (request: Request) => {
      // Check before Better Auth's limiter, including in development/test where it
      // otherwise substitutes localhost. Never create a global "no-trusted-ip" bucket.
      const clientIP = ipAddress.ipAddressHeaders.some((header) => {
        const value = request.headers.get(header);
        return value && getIPFromHeader(value, ipAddress);
      });
      if (!clientIP) return Response.json({ error: message("Errors.trustedClientIPUnavailable") }, { status: 503 });
      return otpBehavior.run(() => auth.handler(request));
    },
  };
}
