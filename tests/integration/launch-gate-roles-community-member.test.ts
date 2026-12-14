import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { communityMemberCases, communityUsers, seedCommunityMembers } from "../helpers/role-matrix/community-member";

vi.mock("@/server/storage", async (original) => {
  const { eventStorage } = await import("../helpers/role-matrix/event-storage");
  return { ...await original<typeof import("@/server/storage")>(), getStorage: eventStorage, getFileStorage: eventStorage, imageStorage: () => eventStorage };
});

runRoleMatrix(communityMemberCases, seedCommunityMembers, undefined, communityUsers);
