/**
 * Where people write for help. Set once per deployment as SUPPORT_EMAIL (cloudflare/*.json); screens read it from here and leave the link out when it
 * is unset.
 */
export function supportEmail(env: Record<string, string | undefined> = process.env) {
  const value = env.SUPPORT_EMAIL?.trim() ?? "";
  return /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(value) ? value : null;
}
