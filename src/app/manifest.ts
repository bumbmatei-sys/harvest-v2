import { themeRegistry } from "@/lib/theme-registry";
import type { MetadataRoute } from "next";
import messages from "../../messages/en.json";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: messages.Metadata.title, short_name: messages.Metadata.title, description: messages.Metadata.description,
    start_url: "/", scope: "/", display: "standalone",
    background_color: themeRegistry.original.light["--shell-canvas"], theme_color: themeRegistry.original.light["--brand-color"],
    // The installed app icon is the blue tile (founder, 12 Dec 2026): the rounded tile as "any", and the same tile edge to edge as "maskable" so the system draws its own shape without a white ring.
    icons: [
      ...[192, 512].map((size) => ({ src: `/icons/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose: "any" as const })),
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" as const },
    ],
  };
}
