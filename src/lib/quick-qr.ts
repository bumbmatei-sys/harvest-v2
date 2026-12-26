/** The destination a standalone QR code may carry: a public HTTPS link with a real host, no sign-in details, at most 200 characters. Returns the cleaned address or null. */
export function qrDestination(input: string): string | null {
  const text = input.trim();
  if (!text || text.length > 200) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".") || /\s/.test(text)) return null;
  return url.toString();
}
