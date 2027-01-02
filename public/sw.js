/* Only these public files are ever stored. Navigation and API responses are never cached. */
// The built offline files' own hash (scripts/generate-offline.ts): the cache is renewed whenever they change.
importScripts("/offline/version.js");
const CACHE = `harvest-offline-v5-${self.OFFLINE_VERSION}`;
// The offline screen and its reader: public files with no personal data in them.
const STATIC = ["/offline.html", "/offline.css", "/offline/app.js", "/offline/pdf.worker.min.mjs", "/icons/icon-192.png", "/icons/icon-512.png"];
self.addEventListener("install", (event) => {
  // API requests never use this worker: send them straight to the network, so a save sent with keepalive while the page is being left is
  // not held up by a worker fetch event that has no page left to answer (Chrome's static routing; older browsers ignore it).
  if (event.addRoutes) event.waitUntil(Promise.resolve(event.addRoutes([{ condition: { urlPattern: new URLPattern({ pathname: "/api/*" }) }, source: "network" }])).catch(() => undefined));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(STATIC)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("harvest-offline-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
// A connection that neither answers nor fails (weak Wi-Fi) would keep a page loading for ever. With no answer at all after this long, the
// offline screen is shown; an answer that comes later is not used. "Try again" there loads the same address.
const NAVIGATION_WAIT_MS = 20_000;
// An address that may work only once (a sign-in or confirmation link) keeps waiting as before, so "Try again" never spends it twice.
const mayBeSingleUse = (url) => url.pathname.startsWith("/api/") || ["code", "token", "state"].some((name) => url.searchParams.has(name));
// Addresses given up on while their request was still open. The browser holds a second request for the same address behind that one, so the
// next try goes past the browser's cache. Only such a retry differs from an ordinary page request.
const unanswered = new Set();
function answerOrOffline(request, offline) {
  return new Promise((resolve, reject) => {
    let over = false;
    const settle = (answer) => { over = true; clearTimeout(timer); resolve(answer); };
    const fallback = () => offline().then(settle, reject);
    const timer = setTimeout(() => { unanswered.add(request.url); fallback(); }, NAVIGATION_WAIT_MS);
    // The answer's headers are enough: a page that has begun to arrive is left to arrive.
    const line = unanswered.has(request.url) ? fetch(request, { cache: "no-store" }) : fetch(request);
    line.then((response) => { unanswered.delete(request.url); if (!over) settle(response); }, () => { if (!over) fallback(); });
  });
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    const offline = async () => (await caches.open(CACHE)).match("/offline.html");
    event.respondWith(mayBeSingleUse(new URL(request.url)) ? fetch(request).catch(offline) : answerOrOffline(request, offline));
  } else if (STATIC.includes(new URL(request.url).pathname) && !new URL(request.url).search) {
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) || fetch(request)));
  }
});
