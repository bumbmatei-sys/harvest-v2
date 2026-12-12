import { catalogRoute } from "@/server/free-catalog-route";
import { openCatalogDownload } from "@/server/free-catalog";
import { openPrivateFile } from "@/server/storage";

export const GET = catalogRoute<{ slug: string; fileId: string }>((db, user, { slug, fileId }) =>
  openCatalogDownload(db, user, slug, fileId, openPrivateFile), "read");
