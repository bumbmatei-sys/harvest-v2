import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { seedWorkspaceRecords, workspaceRecordCases } from "../helpers/role-matrix/workspace-records";

vi.mock("@/server/storage", async (original) => {
  const { eventStorage } = await import("../helpers/role-matrix/event-storage");
  return { ...await original<typeof import("@/server/storage")>(), getStorage: eventStorage, getFileStorage: eventStorage, imageStorage: () => eventStorage };
});

runRoleMatrix(workspaceRecordCases, seedWorkspaceRecords);
