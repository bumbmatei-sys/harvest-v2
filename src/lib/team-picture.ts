import { teamLimits } from "./blog-team";
import { withoutJpegNotes } from "./public-picture";

/**
 * A trip photo, re-made on the device before it is sent: about 2000 pixels on the longest side and about half a megabyte, as a JPEG (every browser can write
 * one, an iPhone's too). Drawing it anew leaves the place, time and camera behind. Null when it cannot be opened or made small enough.
 */
export async function encodeTeamPhoto(file: Blob): Promise<Blob | null> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!image) return null;
  try {
    let smallest: Blob | null = null;
    for (const [edge, quality] of [[teamLimits.edge, 0.82], [teamLimits.edge, 0.7], [1600, 0.7], [1200, 0.65]] as const) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) });
      const context = canvas.getContext("2d");
      if (!context) return null;
      // A see-through picture lands on the page's own background; JPEG has no transparency.
      context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "Canvas";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (!blob || blob.type !== "image/jpeg") return null;
      smallest = await withoutJpegNotes(blob);
      if (smallest.size <= teamLimits.target) break;
    }
    return smallest && smallest.size <= teamLimits.bytes ? smallest : null;
  } finally { image.close(); }
}
