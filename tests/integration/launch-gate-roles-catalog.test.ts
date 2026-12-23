import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { catalogCases, seedCatalog } from "../helpers/role-matrix/catalog";

vi.mock("@/server/storage", async (importOriginal) => {
  const { eventStorage } = await import("../helpers/role-matrix/event-storage");
  // Plan covers upload through the image storage, as event covers do.
  return { ...await importOriginal<typeof import("@/server/storage")>(), imageStorage: () => eventStorage, openPrivateFile: async () => new Response("hello").body };
});

runRoleMatrix(catalogCases, seedCatalog);
