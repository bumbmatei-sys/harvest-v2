/** A private picture's bytes: never cached by anyone else, never read as anything but the picture it is. */
export const pictureResponse = (picture: { mime: string; bytes: Buffer }) => new Response(new Uint8Array(picture.bytes), {
  headers: { "Content-Type": picture.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
});
