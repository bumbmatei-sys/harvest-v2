import { beforeAll, expect, it } from "vitest";
import { origin, setupRoleMatrix } from "../helpers/role-matrix/fixture";

let fixture: Awaited<ReturnType<typeof setupRoleMatrix>>;
beforeAll(async () => { fixture = await setupRoleMatrix(); }, 120_000);

// These public routes are outside the /api inventory. Exercise both anonymous
// and authenticated requests with the same cookies as the workspace matrix.
it("resolves creator addresses without disclosing unpublished handles", async () => {
  const { GET } = await import("@/app/creator-address/[tenantId]/route");
  const tenantId = fixture.people.tenant;
  for (const { cookie } of fixture.actors) {
    const response = await GET(new Request(`${origin}/creators/${tenantId}?ref=test`, {
      headers: cookie ? { cookie } : {},
    }), { params: Promise.resolve({ tenantId }) });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`/creators/${tenantId}/catalog?ref=test`);
  }
});

it.each(["POST", "PUT"] as const)("%s requires a session and a listed public event", async method => {
  const route = await import("@/app/l/[handle]/events/[slug]/rsvp/route");
  const params = Promise.resolve({ handle: "synthetic-ministry", slug: "missing-event" });
  for (const { cookie, label } of fixture.actors) {
    const response = await route[method](new Request(`${origin}/@synthetic-ministry/events/missing-event/rsvp`, {
      method, headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ state: "going" }),
    }), { params });
    expect(response.status, label).toBe(cookie ? 404 : 401);
  }
});
