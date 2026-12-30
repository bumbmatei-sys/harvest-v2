// Shared Web Crypto AWS Signature Version 4 signer (Cloudflare Workers-compatible).
const encode = new TextEncoder();

export type SigV4Method = "GET" | "POST" | "PUT" | "DELETE";

export type SigV4Credentials = {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  service: string;
};

export type SigV4SignInput = {
  method: SigV4Method;
  host: string;
  path: string;
  query?: Record<string, string | undefined>;
  body?: string;
  contentType?: string;
  credentials: SigV4Credentials;
  now?: Date;
};

export type SigV4SignedRequest = {
  url: string;
  method: SigV4Method;
  headers: Record<string, string>;
  body?: string;
  amzDate: string;
  contentSha256: string;
  authorization: string;
};

function toHex(data: ArrayBuffer): string {
  return Array.from(new Uint8Array(data), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(key: ArrayBuffer | Uint8Array<ArrayBuffer>, text: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", imported, encode.encode(text));
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function canonicalUri(path: string): string {
  if (!path || path === "/") return "/";
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return normalized
    .split("/")
    .map((segment) => encodeRfc3986(decodeURIComponent(segment)))
    .join("/");
}

function canonicalQueryString(query?: Record<string, string | undefined>): string {
  if (!query) return "";
  const pairs: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      pairs.push([encodeRfc3986(key), encodeRfc3986(value)]);
    }
  }
  pairs.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  return pairs.map(([k, v]) => `${k}=${v}`).join("&");
}

export async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encode.encode(value)));
}

/**
 * Signs an AWS request with Signature Version 4 using Web Crypto APIs.
 * Works identically in Node 22+ and Cloudflare Workers without node:crypto.
 */
export async function signAwsSigV4(input: SigV4SignInput): Promise<SigV4SignedRequest> {
  const { method, host, path, query, body, contentType, credentials } = input;
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(body ?? "");
  const uri = canonicalUri(path);
  const queryString = canonicalQueryString(query);

  const headerPairs: Array<[string, string]> = [
    ["host", host.toLowerCase()],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  if (contentType) {
    headerPairs.push(["content-type", contentType.trim().toLowerCase()]);
  }
  headerPairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const signedHeaders = headerPairs.map(([k]) => k).join(";");
  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join("");
  const canonicalRequest = [method, uri, queryString, canonicalHeaders, signedHeaders, payloadHash].join("\n");

  const scope = `${dateStamp}/${credentials.region}/${credentials.service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = await hmacSha256(encode.encode(`AWS4${credentials.secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, credentials.region);
  const kService = await hmacSha256(kRegion, credentials.service);
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    "X-Amz-Date": amzDate,
    "X-Amz-Content-Sha256": payloadHash,
    Authorization: authorization,
  };
  if (contentType) {
    headers["Content-Type"] = contentType;
  }

  return {
    url: `https://${host}${uri}${queryString ? `?${queryString}` : ""}`,
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
    amzDate,
    contentSha256: payloadHash,
    authorization,
  };
}
