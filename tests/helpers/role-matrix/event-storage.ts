import type { StorageAdapter } from "@/server/storage/adapter";

export const coverIntent = { kind: "cover", mime: "image/png", name: "matrix-event.png", size: 12, checksum: "a".repeat(64) };

const storage: StorageAdapter = {
  async presignUpload(key) {
    return { url: `https://storage.example.invalid/${key}`, method: "PUT", headers: {}, expiresIn: 300 };
  },
  async inspect() {
    return { mime: coverIntent.mime, size: coverIntent.size, checksum: coverIntent.checksum };
  },
  async presignDownload(key) {
    return `https://storage.example.invalid/${key}`;
  },
};

export const eventStorage = () => storage;
