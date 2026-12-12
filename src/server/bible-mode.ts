import { freeCatalogEnabled } from "./free-catalog-mode";

/**
 * The Bible screens run on the fixture adapter (sample text, personal data on the device) until the server's Bible routes are merged, so they are
 * off in production, like the rest of the free app.
 */
export function bibleScreensEnabled(env: Record<string, string | undefined> = process.env) {
  return freeCatalogEnabled(env);
}
