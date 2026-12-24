import { describe, expect, it } from "vitest";
import { cropRect, cropSize, startCrop } from "../../src/lib/image-crop";

describe("cropping a picture to a shape", () => {
  it("keeps the middle of the largest fitting rectangle at the start", () => {
    expect(cropRect(4000, 3000, 1, startCrop)).toEqual({ x: 500, y: 0, w: 3000, h: 3000 });
    expect(cropRect(1000, 2000, 2, startCrop)).toEqual({ x: 0, y: 750, w: 1000, h: 500 });
  });
  it("moves to the edges and zooms, never outside the picture", () => {
    expect(cropRect(4000, 3000, 1, { zoom: 1, x: -1, y: 0 }).x).toBe(0);
    expect(cropRect(4000, 3000, 1, { zoom: 2, x: 5, y: 5 })).toEqual({ x: 2500, y: 1500, w: 1500, h: 1500 });
    expect(cropRect(4000, 3000, 1, { zoom: 0.1, x: 0, y: 0 }).w).toBe(3000);
  });
  it("never scales a picture up", () => {
    expect(cropSize({ w: 3200, h: 1600 }, 1600)).toEqual({ width: 1600, height: 800 });
    expect(cropSize({ w: 100, h: 50 }, 1600)).toEqual({ width: 100, height: 50 });
  });
});
