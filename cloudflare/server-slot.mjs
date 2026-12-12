// The patched `.open-next/worker.js` loads the OpenNext server handler through this slot instead of importing it, so
// the entry (cloudflare/worker/app-worker.mjs) can point it at the separately uploaded module. See
// scripts/cf-split-server.mjs. The module is imported once and cached by the runtime.
let load;

export function setServerHandlerLoader(loader) {
  load = loader;
}

export function loadServerHandler() {
  if (!load) throw new Error("SERVER_HANDLER_LOADER_MISSING");
  return load();
}
