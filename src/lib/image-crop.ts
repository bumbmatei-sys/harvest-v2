/** The part of a picture to keep when it is moved and zoomed inside a shape. `x` and `y` run from -1 (left or top edge) to 1 (right or bottom edge). */
export type Crop = { zoom: number; x: number; y: number };
export const startCrop: Crop = { zoom: 1, x: 0, y: 0 };
export const maxZoom = 4;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export function cropRect(width: number, height: number, aspect: number, crop: Crop) {
  // The largest rectangle of the shape that fits, then made smaller by the zoom.
  const fit = width / height > aspect ? { w: height * aspect, h: height } : { w: width, h: width / aspect };
  const zoom = clamp(crop.zoom, 1, maxZoom), w = fit.w / zoom, h = fit.h / zoom;
  return { x: (width - w) / 2 * (1 + clamp(crop.x, -1, 1)), y: (height - h) / 2 * (1 + clamp(crop.y, -1, 1)), w, h };
}
/** The size of the file made from a crop: never larger than the longest edge asked for, never scaled up. */
export function cropSize(rect: { w: number; h: number }, longest: number) {
  const scale = Math.min(1, longest / Math.max(rect.w, rect.h));
  return { width: Math.max(1, Math.round(rect.w * scale)), height: Math.max(1, Math.round(rect.h * scale)) };
}
/** Draws the chosen part into a new JPEG (the browser's own canvas, nothing leaves the device). Throws where the picture cannot be read. */
export async function croppedFile(source: Blob, name: string, aspect: number, crop: Crop, longest = 1600): Promise<File> {
  const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  try {
    const rect = cropRect(bitmap.width, bitmap.height, aspect, crop), size = cropSize(rect, longest);
    const canvas = Object.assign(document.createElement("canvas"), size), context = canvas.getContext("2d");
    if (!context) throw new Error();
    // A JPEG has no transparency: what shows through is the theme's page colour.
    context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "Canvas";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!blob) throw new Error();
    return new File([blob], `${name.replace(/\.[^.]*$/, "") || "picture"}.jpg`, { type: "image/jpeg" });
  } finally { bitmap.close(); }
}
