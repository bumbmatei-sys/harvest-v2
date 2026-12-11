import { afterAll, expect, vi } from "vitest";
import { users } from "@/db/schema";
import { accessAreas, accessLevels, type AccessArea, type AccessGrants, type AccessLevel } from "@/lib/access-areas";
import { changeMemberAccess } from "@/server/access";
import { putMember } from "@/server/workspaces";
import { testDatabase } from "../../database";
import { seedPeople } from "../../integration/social-layer-fixture";

const mail = vi.hoisted(() => ({ sendSignInCode: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/email", () => ({ sendSignInCode: mail.sendSignInCode }));
vi.mock("@/db/client", async (original) => ({ ...await original<typeof import("@/db/client")>(), getDb: () => f.db }));

export const origin = "https://role-matrix.example.test";
export const email = (user: string) => `${user}@example.invalid`;
export type Actor = { label: string; user?: string; area?: AccessArea; level?: AccessLevel; extraGrants?: AccessGrants; cookie?: string };
export type ExtraCollaborator = Actor & { user: string; area: AccessArea; level: AccessLevel };
let f: Awaited<ReturnType<typeof testDatabase>>;

async function signIn(user: string, index: number) {
  const { POST: authPost } = await import("@/app/api/auth/[...all]/route");
  const headers = { origin, "content-type": "application/json", "x-forwarded-for": `192.0.2.${index + 1}` };
  const post = (path: string, body: unknown) => authPost(new Request(`${origin}/api/auth/${path}`, {
    method: "POST", headers, body: JSON.stringify(body),
  }));
  expect((await post("email-otp/send-verification-otp", { email: email(user), type: "sign-in" })).status).toBe(200);
  const otp = mail.sendSignInCode.mock.lastCall?.[1];
  expect(otp).toMatch(/^\d{6}$/);
  const response = await post("sign-in/email-otp", { email: email(user), otp });
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("__Secure-better-auth.session_token="));
  if (!cookie) throw new Error("Missing session cookie");
  return cookie.split(";")[0];
}

/** A signed-in account outside the ministry, such as a community member, that the area seed relates to its records. */
export type ExtraUser = { label: string; user: string };

export async function setupRoleMatrix(extraCollaborators: ExtraCollaborator[] = [], extraUsers: ExtraUser[] = []) {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-role-matrix-sign-in-secret-only");
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubGlobal("fetch", () => { throw new Error("Network access in the synthetic roles matrix"); });
  f = await testDatabase({ migrationOwner: true });
  const people = await seedPeople(f, "matrix", "example.invalid");
  const actors: Actor[] = [
    { label: "owner", user: people.owner }, { label: "admin", user: people.admin },
    { label: "member", user: people.member }, { label: "viewer", user: people.viewer },
    { label: "collaborator with no grant", user: "matrix-collaborator" },
    ...accessAreas.flatMap((area) => accessLevels.map((level) => ({
      label: `collaborator ${area} ${level}`, user: `matrix-${area}-${level}`, area, level,
    }))),
    ...extraCollaborators.map((actor) => ({ ...actor })),
    ...extraUsers.map((actor) => ({ ...actor })),
    { label: "non-member", user: "matrix-nonmember" }, { label: "signed out" },
    { label: "other ministry", user: people.outsider },
  ];
  const collaborators = actors.filter(({ label }) => label.startsWith("collaborator"));
  await f.db.insert(users).values(
    [...collaborators.map(({ user }) => user!), ...extraUsers.map(({ user }) => user), "matrix-nonmember"]
      .map((id) => ({ id, name: id, email: email(id) })),
  );
  for (const { user, area, level, extraGrants } of collaborators) {
    await putMember(f.db, people.owner, people.tenant, email(user!), "viewer");
    await changeMemberAccess(f.db, people.owner, people.tenant, { userId: user, role: "collaborator", grants: area ? { ...extraGrants, [area]: level } : {} });
  }
  for (const [index, actor] of actors.entries()) if (actor.user) actor.cookie = await signIn(actor.user, index);
  return { ...f, people, actors };
}

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await f?.close();
});
