import { helpLimits } from "./help";
import { withoutJpegNotes } from "./public-picture";
import { stripWebpMetadata } from "./webp";

/**
 * A picture for a Help report, made on the device: at most 1600 px on a side, drawn anew so no place or camera note comes with it. A plain WebP where the
 * browser can write one; where it cannot (it hands back another type, as an iPhone's can), a JPEG. Null when it cannot be made small enough.
 */
export async function encodeHelpPicture(file: Blob): Promise<Blob | null> {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return null;
  try {
    for (const [edge, quality] of [[helpLimits.pictureEdge, 0.8], [helpLimits.pictureEdge, 0.6], [1200, 0.6], [900, 0.5]] as const) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) });
      const context = canvas.getContext("2d");
      if (!context) return null;
      context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "Canvas";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const write = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
      const webp = await write("image/webp");
      if (webp?.type === "image/webp") {
        const plain = stripWebpMetadata(new Uint8Array(await webp.arrayBuffer()));
        if (plain && plain.length <= helpLimits.pictureBytes) return new Blob([plain as BlobPart], { type: "image/webp" });
        continue;
      }
      const written = await write("image/jpeg");
      if (!written || written.type !== "image/jpeg") return null;
      const jpeg = await withoutJpegNotes(written);
      if (jpeg.size <= helpLimits.pictureBytes) return jpeg;
    }
    return null;
  } finally { image.close(); }
}
