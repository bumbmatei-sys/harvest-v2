import { freeCatalogEnabled } from "./free-catalog-mode";

/** The Bible screens are part of the free app, so they are off in production like the rest of it (the text's global publication is also still pending). */
export function bibleScreensEnabled(env: Record<string, string | undefined> = process.env) {
  return freeCatalogEnabled(env);
}
