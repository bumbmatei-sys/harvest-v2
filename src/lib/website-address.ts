/**
 * What the website address may reach (docs/plans/new-domain.md section 4): public ministry pages under `/@handle`, what those pages show, their
 * visitor actions and the build files. Everything else is refused there. Pure and edge-safe; which host is which is decided in site-address.ts.
 */
const page = "/@[a-z0-9-]+", part = "[a-z0-9-]+";
// The legal texts those pages link to; they answer only while their switch is on.
const legal = /^\/legal\/(?:terms|privacy|guidelines)$/;
const reads = new RegExp(`^${page}(?:/(?:ministry|give|events|courses|photo|banner|qr|message|events/${part}(?:/cover)?|gallery/${part}|live/${part}|pdfs|pdf/${part}(?:/grant)?|signup/${part}|booking(?:/slots)?))?$`);
const writes = new RegExp(`^${page}/(?:message|click|report|signup/${part}/submit|booking/(?:hold|confirm))$`);
// Build files, the one reserved path beside `/@`: scripts, styles, fonts. Their folder names carry the brackets of the routes, plain or percent-encoded.
const buildFile = /^\/_next\/static\/(?:[A-Za-z0-9._~()@,!\[\]-]|\/|%5[BbDd])+$/;

/** The whole allow-list of the website address. A path is taken as the URL parser left it, so an encoded trick matches nothing. */
export function websiteAllows(method: string, pathname: string) {
  if (pathname.includes("..") || pathname.includes("//")) return false;
  if (method === "POST") return writes.test(pathname);
  return (method === "GET" || method === "HEAD") && (reads.test(pathname) || legal.test(pathname) || buildFile.test(pathname));
}
