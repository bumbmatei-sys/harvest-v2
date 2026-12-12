import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { catalogCases, seedCatalog } from "../helpers/role-matrix/catalog";

vi.mock("@/server/storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/storage")>(),
  openPrivateFile: async () => new Response("hello").body,
}));

runRoleMatrix(catalogCases, seedCatalog);
