import { describe, expect, it } from "vitest";
import { resolveFileSource, viewerKind, viewerMime } from "../../src/lib/in-app-files";
import { offlineCapable } from "../../src/lib/my-resources";

// FA-9 in-app only files: which viewer draws a file, the type its bytes are given, and the one seam that decides whether a file opens in Harvest.
describe("viewerKind", () => {
  it("chooses the viewer by type", () => {
    expect(viewerKind({ mime: "application/pdf", name: "guide" })).toBe("pdf");
    expect(viewerKind({ mime: "image/png", name: "map" })).toBe("image");
    expect(viewerKind({ mime: "image/jpeg", name: "map" })).toBe("image");
    expect(viewerKind({ mime: "audio/mpeg", name: "talk" })).toBe("audio");
    expect(viewerKind({ mime: "video/mp4", name: "talk" })).toBe("video");
    expect(viewerKind({ mime: "text/plain; charset=utf-8", name: "notes" })).toBe("text");
    expect(viewerKind({ mime: "text/csv", name: "list" })).toBe("text");
  });
  it("shows the in-app only card for anything it cannot draw", () => {
    expect(viewerKind({ mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", name: "plan.docx" })).toBe("other");
    expect(viewerKind({ mime: "image/heic", name: "photo.heic" })).toBe("other");
    expect(viewerKind({ mime: "image/svg+xml", name: "logo.svg" })).toBe("other");
    expect(viewerKind({ mime: "text/html", name: "page.html" })).toBe("other");
    expect(viewerKind({ mime: null, name: "archive.zip" })).toBe("other");
  });
  it("judges a file without a type (product files) or with a plain byte type by its name", () => {
    expect(viewerKind({ mime: null, name: "Study Guide.PDF" })).toBe("pdf");
    expect(viewerKind({ mime: "application/octet-stream", name: "cover.webp" })).toBe("image");
    expect(viewerKind({ mime: null, name: "sermon.m4a" })).toBe("audio");
    expect(viewerKind({ mime: null, name: "welcome.mov" })).toBe("video");
    expect(viewerKind({ mime: null, name: "readme.md" })).toBe("text");
  });
});

describe("viewerMime", () => {
  it("keeps a known type and names one from the file name otherwise", () => {
    expect(viewerMime({ mime: "image/png", name: "x.bin" })).toBe("image/png");
    expect(viewerMime({ mime: null, name: "guide.pdf" })).toBe("application/pdf");
    expect(viewerMime({ mime: "application/octet-stream", name: "talk.mp3" })).toBe("audio/mpeg");
    expect(viewerMime({ mime: null, name: "unknown" })).toBe("application/octet-stream");
  });
});

describe("resolveFileSource", () => {
  it("opens course files in Harvest; product files keep their external address until their same-origin route lands", () => {
    expect(resolveFileSource({ source: "lesson" })).toBe("harvest");
    expect(resolveFileSource({ source: "product" })).toBe("external");
  });
  it("is what decides whether a file can be saved offline", () => {
    expect(offlineCapable({ source: "lesson" })).toBe(true);
    expect(offlineCapable({ source: "product" })).toBe(false);
  });
});

describe("no download in the learner and free app", () => {
  it("course files and Library screens never hand a file to the browser to save", async () => {
    const { readFileSync } = await import("node:fs");
    for (const file of ["src/components/catalog/course-resources.tsx", "src/components/library/resource-detail.tsx", "src/components/library/downloads-list.tsx",
      "src/components/library/resources-list.tsx", "src/lib/offline-files.ts", "src/components/files/file-viewer.tsx", "src/components/files/pdf-pages.tsx",
      "src/components/files/image-popup.tsx", "src/components/files/video-player.tsx"]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/\.download\s*=|<a\b[^>]*\sdownload\b|downloadNamed|handOver/);
    }
  });
});
