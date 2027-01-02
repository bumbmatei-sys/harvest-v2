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
// Never given up on, as before: an address that may work only once (a sign-in or confirmation link), so that "Try again" never spends it
// twice; and a public link page, whose visits are counted from the request exactly as the browser sends it.
const keepsWaiting = (url) => url.pathname.startsWith("/api/") || url.pathname.startsWith("/l/") || url.pathname.startsWith("/@")
  || ["code", "token", "state"].some((name) => url.searchParams.has(name));
// Addresses given up on once. Their next try waits as long as it takes, with the offline screen still showing until the answer comes, and
// goes past the browser's cache: the browser would otherwise hold it behind the unanswered first request.
const unanswered = new Set();
const withoutPart = (address) => address.split("#")[0];
// The offline screen says which address is tried again: the browser may have stopped and restarted this worker in between.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "try-again") return;
  unanswered.add(withoutPart(String(event.data.url)));
  // The screen reloads only after this: the page request would otherwise be able to arrive before the word about it.
  event.ports?.[0]?.postMessage("noted");
});
function answerOrOffline(request, offline) {
  const address = withoutPart(request.url), again = unanswered.has(address);
  return new Promise((resolve, reject) => {
    let over = false;
    // Only an answer that is used ends the memory of the address: a late one must not start the limit again.
    const settle = (answer) => { over = true; clearTimeout(timer); resolve(answer); };
    const timer = again ? undefined : setTimeout(() => {
      // Without a saved offline screen there is nothing better to show than the browser still loading.
      offline().then((page) => { if (page && !over) { unanswered.add(address); settle(page); } }, () => undefined);
    }, NAVIGATION_WAIT_MS);
    // The answer's headers are enough: a page that has begun to arrive is left to arrive.
    (again ? fetch(request, { cache: "no-store" }) : fetch(request)).then(
      (response) => { if (!over) { unanswered.delete(address); settle(response); } },
      () => { if (!over) offline().then(settle, reject); });
  });
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    const offline = async () => (await caches.open(CACHE)).match("/offline.html");
    event.respondWith(keepsWaiting(new URL(request.url)) ? fetch(request).catch(offline) : answerOrOffline(request, offline));
  } else if (STATIC.includes(new URL(request.url).pathname) && !new URL(request.url).search) {
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) || fetch(request)));
  }
});
