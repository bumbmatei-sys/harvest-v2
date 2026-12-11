import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { withUser } from "./tenancy";

const pageInput = z.coerce.number().int().min(1).max(100_000);
const pageSize = 50;
type Item = { id: string; slug: string; title: string; kind: "course" | "product" | "community"; hasCover: boolean; joinedAt: string };
type Download = { productId: string; productSlug: string; productTitle: string; fileId: string; name: string };
type Access = { items: Item[]; downloads: Download[] };

export function readStoreYourAccess(db: Database, user: string, workspace: string, search: URLSearchParams) {
  const tenant = z.uuid().parse(workspace);
  const page = pageInput.parse(search.get("page") ?? 1);
  const downloadsPage = pageInput.parse(search.get("downloadsPage") ?? 1);
  return withUser(db, user, async (tx) => {
    const { rows: [row] } = await tx.execute<{ access: Access }>(
      sql`select public.store_your_access(${tenant}::uuid, ${page}::int, ${downloadsPage}::int) as access`,
    );
    return {
      items: row.access.items.slice(0, pageSize),
      downloads: row.access.downloads.slice(0, pageSize),
      page, downloadsPage, pageSize,
      hasMore: row.access.items.length > pageSize,
      hasMoreDownloads: row.access.downloads.length > pageSize,
    };
  });
}
