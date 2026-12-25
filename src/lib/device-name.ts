/** A browser's user-agent string in plain words: which kind of device and which browser. Never an address, never a version. */
export function deviceName(userAgent: string | null | undefined) {
  const agent = userAgent ?? "";
  const system = /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad" : /Android/.test(agent) ? "Android" : /CrOS/.test(agent) ? "Chromebook"
    : /Mac OS X|Macintosh/.test(agent) ? "Mac" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : null;
  const browser = /Edg(e|A|iOS)?\//.test(agent) ? "Edge" : /OPR\/|OPiOS/.test(agent) ? "Opera" : /SamsungBrowser/.test(agent) ? "Samsung Internet"
    : /Firefox\/|FxiOS/.test(agent) ? "Firefox" : /Chrome\/|CriOS/.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : null;
  return { system, browser, handheld: system === "iPhone" || system === "iPad" || system === "Android" };
}
