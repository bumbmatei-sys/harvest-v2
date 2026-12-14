import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { eventCases, seedEvents } from "../helpers/role-matrix/events";

vi.mock("@/server/storage", async () => {
  const { eventStorage } = await import("../helpers/role-matrix/event-storage");
  return { getStorage: eventStorage, imageStorage: () => eventStorage };
});

runRoleMatrix(eventCases, seedEvents);
