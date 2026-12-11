import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { eventCases, seedEvents } from "../helpers/role-matrix/events";

vi.mock("@/server/storage", async () => ({ getStorage: (await import("../helpers/role-matrix/event-storage")).eventStorage }));

runRoleMatrix(eventCases, seedEvents);
