/**
 * A fallback <title> the document always has. On a client-side navigation React removes the old page's title before the next page's metadata has
 * streamed in, and for that moment the document had none. It is kept after <body>: document.title reads the first title in the document, so a page's own
 * title always wins. A <title> rendered by React cannot do this (React moves it into <head>, where it can sit in front of the page's title).
 */
export function titleFallbackBootstrap(name: string) {
  const value = JSON.stringify(name).replace(/</g, "\\u003c");
  return `(function(){var t=document.createElement("title");t.textContent=${value};function keepLast(){document.documentElement.appendChild(t)}keepLast();document.addEventListener("DOMContentLoaded",keepLast)})()`;
}
