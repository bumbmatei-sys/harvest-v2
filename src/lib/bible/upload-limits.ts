/** One place for the saved verses upload's sizes, so what the client sends and what the server accepts cannot drift apart. */
export const UPLOAD_ITEMS = 500;
/** The server refuses a body over this with 413. */
export const UPLOAD_BODY_LIMIT = 700_000;
/** A send stays this small: room below the limit for the wrapper around the items. */
export const UPLOAD_BYTES = UPLOAD_BODY_LIMIT - 100_000;
