import { createHmac, hkdfSync } from "node:crypto";

export const otpPolicy = { digits: 6, expiresIn: 600, attempts: 5, cooldownSeconds: 60, codesPerHour: 5, codesPerDay: 20 } as const;
/** How long the code that confirms a new sign-in address works. */
export const emailChangeCodeMinutes = 10;

export type SignInLimits = { sendPerMinute: number; sendPerHour: number | null; checkPerMinute: number; requestsPerMinute: number; mailsPerDay: number | null;
  /** `HARVEST_SIGNIN_MAIL=off`: no sign-in code is mailed at all, at once, whatever the numbers say. */ mailOff?: boolean };

/**
 * Sign-in limits for one internet address, which a whole congregation may share, and the total of sign-in code mails in 24 hours. Each comes from
 * its setting (docs/setup/switches.md); left out or unreadable, the value here applies, and there is no hourly or daily total. The per-email
 * limits above are what protects one person; these only stop a flood.
 */
export function signInLimits(env: Record<string, string | undefined> = process.env): SignInLimits {
  const read = (value: string | undefined) => (/^[1-9]\d{0,6}$/.test(value?.trim() ?? "") ? Number(value) : null);
  // The day's total may be nought, which sends nothing; only an unset or unreadable number means no total.
  const total = (value: string | undefined) => (value?.trim() === "0" ? 0 : read(value));
  return {
    ...(env.HARVEST_SIGNIN_MAIL?.trim().toLowerCase() === "off" && { mailOff: true }),
    sendPerMinute: read(env.HARVEST_SIGNIN_SEND_PER_MINUTE) ?? 3, sendPerHour: read(env.HARVEST_SIGNIN_SEND_PER_HOUR),
    checkPerMinute: read(env.HARVEST_SIGNIN_CHECK_PER_MINUTE) ?? 10, requestsPerMinute: read(env.HARVEST_SIGNIN_REQUESTS_PER_MINUTE) ?? 30,
    mailsPerDay: total(env.HARVEST_SIGNIN_MAILS_PER_DAY),
  };
}

export function authOtpKey(secret: string) {
  return hkdfSync("sha256", secret, "Harvest", "sign-in-email-otp:v1", 32);
}

export function authOtpHash(key: ReturnType<typeof authOtpKey>, email: string, otp: string) {
  return createHmac("sha256", key).update(JSON.stringify([email, otp])).digest("hex");
}
