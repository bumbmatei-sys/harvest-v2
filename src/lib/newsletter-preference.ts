/** How an unsubscribe link's page names the address it went to: the first letter and the domain, never the whole address. */
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at > 0 ? `${[...email][0]}•••${email.slice(at)}` : "";
}

export const preferenceTokenShape = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/;
