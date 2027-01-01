import { vi } from "vitest";

vi.mock("@/server/storage", async (original) => {
  const { eventStorage } = await import("../helpers/role-matrix/event-storage");
  // Social media asks for the file storage and reads the stored object back; nothing is ever uploaded here, so there is none to open.
  return { ...await original<typeof import("@/server/storage")>(), getStorage: eventStorage, getFileStorage: eventStorage, imageStorage: () => eventStorage, openPrivateFile: async () => null };
});

// The synthetic Social gate opens with Communities, before the gate module seeds its in-memory inbox.
vi.hoisted(() => { process.env.HARVEST_COMMUNITIES = "enabled"; });

import { runRoleMatrix } from "../helpers/role-matrix/run";
import { seedSocialOps, socialOpsCases, socialOpsCollaborators } from "../helpers/role-matrix/social-ops";

runRoleMatrix(socialOpsCases, seedSocialOps, socialOpsCollaborators);
